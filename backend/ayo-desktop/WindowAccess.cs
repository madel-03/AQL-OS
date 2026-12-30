// One reviewed window and one snapshot per helper process.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Automation;

partial class WindowAccess {
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 4000000 };
    static readonly HashSet<string> Apps = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
#if LOCKEN_FIXTURE
        "LockenTestForm"
#else
        "notepad", "wordpad", "calculator", "calculatorapp", "calc", "mspaint", "paint",
        "winword", "excel", "powerpnt", "onenote", "spotify", "vlc", "photos", "microsoft.photos"
#endif
    };
    const int MaxNodes = 340;
    delegate bool EnumProc(IntPtr h, IntPtr arg);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc fn, IntPtr param);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Box box);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern IntPtr GetWindowDpiAwarenessContext(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr value);
    [StructLayout(LayoutKind.Sequential)] struct Box { public int left, top, right, bottom; }

    class Window {
        public long handle { get; set; }
        public int pid { get; set; }
        public string started { get; set; }
        public string app { get; set; }
        public string title { get; set; }
    }
    class Request {
        public Window target { get; set; }
        public int id { get; set; }
        public string action { get; set; }
        public int x { get; set; }
        public int y { get; set; }
        public string key { get; set; }
        public string text { get; set; }
    }
    class Node {
        public AutomationElement element;
        public int[] runtime;
        public string name, kind, action, value, automationId;
        public int[] rect;
        public int id;
        public object View() {
            bool focused = (kind == "Edit" || kind == "Document") && element.Current.HasKeyboardFocus;
            return new { id, name, kind, action, value, rect, focused };
        }
    }
    static string Cut(string s, int max) {
        s = (s ?? "").Trim();
        return s.Length <= max ? s : s.Substring(0, max) + "…";
    }
    static Window Describe(IntPtr h) {
        int pid;
        if (!IsWindowVisible(h) || IsIconic(h) || !IsWindowEnabled(h) ||
            GetWindowThreadProcessId(h, out pid) == 0) return null;
        using (var p = Process.GetProcessById(pid)) {
            if (!Apps.Contains(p.ProcessName)) {
#if LOCKEN_FIXTURE
                return null;
#else
                // Other installed GUI programs support reviewed text entry only.
                var file = p.MainModule.FileName;
                if (System.Text.RegularExpressions.Regex.IsMatch(p.ProcessName,
                    "locken|terminal|powershell|pwsh|cmd$|script|shell|password|keepass|installer|setup|uninstall|^code$|^devenv$",
                    System.Text.RegularExpressions.RegexOptions.IgnoreCase)) return null;
                bool installed = false;
                foreach (var folder in new [] {"ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"}) {
                    var root = Environment.GetEnvironmentVariable(folder);
                    if (!String.IsNullOrEmpty(root) && file.StartsWith(root + "\\", StringComparison.OrdinalIgnoreCase))
                        installed = true;
                }
                string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                if (!installed && !file.StartsWith(local + @"\Programs\", StringComparison.OrdinalIgnoreCase)
                    && !file.StartsWith(local + @"\Telegram Desktop\", StringComparison.OrdinalIgnoreCase)) return null;
#endif
            }
            var title = new StringBuilder(512);
            if (GetWindowText(h, title, 512) == 0) return null;
            return new Window { handle = h.ToInt64(), pid = pid, app = p.ProcessName,
                title = title.ToString(), started = p.StartTime.ToUniversalTime().Ticks.ToString() };
        }
    }
    static bool Same(Window a, Window b) {
        return a != null && b != null && a.handle == b.handle && a.pid == b.pid &&
            a.started == b.started && a.title == b.title && a.app == b.app;
    }
    static void Send(object result) {
        Console.WriteLine(Json.Serialize(result));
        Console.Out.Flush();
    }
    static string Picture(IntPtr h) {
        // Older windows paint at their logical resolution. Keep UIA and approval
        // bounds in physical pixels, but size the bitmap in the target's context.
        IntPtr context = GetWindowDpiAwarenessContext(h);
        if (context == IntPtr.Zero) return "";
        IntPtr previous = SetThreadDpiAwarenessContext(context);
        if (previous == IntPtr.Zero) return "";
        try {
            Box logical;
            if (!GetWindowRect(h, out logical)) return "";
            return Capture(h, logical.right - logical.left, logical.bottom - logical.top);
        } finally {
            if (SetThreadDpiAwarenessContext(previous) == IntPtr.Zero) throw new InvalidOperationException();
        }
    }
    static string Capture(IntPtr h, int w, int height) {
        if (w < 32 || height < 32 || w > 8192 || height > 8192 || (long)w * height > 21000000) return "";
        using (var image = new Bitmap(w, height, PixelFormat.Format24bppRgb)) {
            using (var g = Graphics.FromImage(image)) {
                IntPtr dc = g.GetHdc();
                try { if (!PrintWindow(h, dc, 2)) return ""; }
                finally { g.ReleaseHdc(dc); }
            }
            double scale = Math.Min(1.0, 1200.0 / Math.Max(w, height));
            using (var thumb = new Bitmap(image, (int)(scale*w), (int)(scale*height)))
            using (var buffer = new MemoryStream()) {
                thumb.Save(buffer, ImageFormat.Jpeg);
                return Convert.ToBase64String(buffer.ToArray());
            }
        }
    }
    static bool Supports(AutomationElement e, AutomationPattern pattern) {
        object unused;
        return e.TryGetCurrentPattern(pattern, out unused);
    }
    static Node ReadNode(AutomationElement e, Box bounds, int pid, int id) {
        var info = e.Current;
        if (info.IsPassword) throw new UnauthorizedAccessException();
        if (info.IsOffscreen || info.ProcessId != pid) return null;
        var r = info.BoundingRectangle;
        if (r.IsEmpty || r.Width < 2 || r.Height < 2 ||
            r.Right < bounds.left || r.Bottom < bounds.top || r.Left > bounds.right || r.Top > bounds.bottom)
            return null;
        var type = info.ControlType;
        string name = info.Name ?? "", action = "", value = "";
        object obj;
        if ((type == ControlType.Edit || type == ControlType.Document) && e.TryGetCurrentPattern(ValuePattern.Pattern, out obj)) {
            var field = ((ValuePattern)obj).Current;
            value = Cut(field.Value, 140);
            if (!field.IsReadOnly && String.IsNullOrEmpty(field.Value)) action = "fill";
        } else if (type == ControlType.Document && e.TryGetCurrentPattern(TextPattern.Pattern, out obj)) {
            value = ((TextPattern)obj).DocumentRange.GetText(420);
        } else if ((type == ControlType.TabItem || type == ControlType.ListItem ||
                    type == ControlType.RadioButton) && e.TryGetCurrentPattern(SelectionItemPattern.Pattern, out obj)) {
            value = ((SelectionItemPattern)obj).Current.IsSelected ? "selected" : "";
            if (value == "") action = "select";
        } else if (type == ControlType.CheckBox && e.TryGetCurrentPattern(TogglePattern.Pattern, out obj)) {
            value = ((TogglePattern)obj).Current.ToggleState.ToString();
            action = "toggle";
        } else if (type == ControlType.Button && Supports(e, InvokePattern.Pattern)) {
            action = "press";
        } else if (type != ControlType.Text) return null;
        if (!info.IsEnabled || name.Length > 120 || (String.IsNullOrWhiteSpace(name) && action != "fill"))
            action = "";
        if (action == "" && value == "" && String.IsNullOrWhiteSpace(name) && type != ControlType.Document && type != ControlType.Edit) return null;
        return new Node { id = id, name = Cut(name, 120), value = value, action = action,
            automationId = info.AutomationId, element = e, runtime = e.GetRuntimeId(),
            kind = type.ProgrammaticName.Substring("ControlType.".Length),
            rect = new [] { (int)r.X - bounds.left, (int)r.Y - bounds.top, (int)r.Width, (int)r.Height } };
    }
    static List<Node> Observe(IntPtr h, int pid, Box bounds) {
        var root = AutomationElement.FromHandle(h);
        if (root.Current.ProcessId != pid || root.Current.IsPassword) throw new UnauthorizedAccessException();
        var nodes = new List<Node>();
        var queue = new Queue<AutomationElement>();
        var walker = TreeWalker.ControlViewWalker;
        queue.Enqueue(root);
        int seen = 0;
        while (queue.Count > 0 && seen < MaxNodes) {
            var parent = queue.Dequeue();
            for (var child = walker.GetFirstChild(parent); child != null && seen < MaxNodes;
                 child = walker.GetNextSibling(child)) {
                seen++;
                try {
                    var node = ReadNode(child, bounds, pid, nodes.Count + 1);
                    if (node != null) nodes.Add(node);
                    if (child.Current.ProcessId == pid && !child.Current.IsOffscreen)
                        queue.Enqueue(child);
                } catch (ElementNotAvailableException) { }
            }
        }
        return nodes;
    }
    static bool CurrentTarget(Window expected, IntPtr h, Box bounds) {
        Box actual;
        bool focused = GetForegroundWindow() == h;
#if LOCKEN_FIXTURE
        // The test build accepts only the disposable form, never a user app.
        if (expected.app == "LockenTestForm" && Environment.GetEnvironmentVariable("LOCKEN_FIXTURE_FOCUS") == "mock")
            focused = true;
#endif
        return focused && Same(expected, Describe(h)) &&
            GetWindowRect(h, out actual) && actual.Equals(bounds);
    }
    static void Perform(Request command, Node node, Window target, IntPtr h, Box bounds) {
        if (!Apps.Contains(target.app) && command.action != "fill") throw new InvalidOperationException();
        if (String.IsNullOrEmpty(node.action) || node.action != command.action ||
            !CurrentTarget(target, h, bounds)) throw new InvalidOperationException();
        var current = ReadNode(node.element, bounds, target.pid, node.id);
        if (current == null || current.action != node.action || current.name != node.name ||
            current.kind != node.kind || current.automationId != node.automationId ||
            current.value != node.value || !Automation.Compare(node.runtime, current.runtime) ||
            !System.Linq.Enumerable.SequenceEqual(node.rect, current.rect)) throw new InvalidOperationException();
        var top = AutomationElement.FromHandle(h);
        var ancestor = node.element;
        for (int depth = 0; depth < 40 && ancestor != null && !Automation.Compare(ancestor, top); depth++)
            ancestor = TreeWalker.ControlViewWalker.GetParent(ancestor);
        if (ancestor == null || !Automation.Compare(ancestor, top) || !CurrentTarget(target, h, bounds))
            throw new InvalidOperationException();
        var e = node.element;
        bool verified = false;
        switch (command.action) {
            case "fill":
                if (String.IsNullOrWhiteSpace(command.text) || command.text.Length > 1000 ||
                    command.text.IndexOfAny(new [] { '\n', '\r', '\0', '\t' }) >= 0) throw new InvalidOperationException();
                var field = (ValuePattern)e.GetCurrentPattern(ValuePattern.Pattern);
                if (!String.IsNullOrEmpty(field.Current.Value) || field.Current.IsReadOnly) throw new InvalidOperationException();
                field.SetValue(command.text);
                verified = field.Current.Value == command.text;
                break;
            case "select":
                var choice = (SelectionItemPattern)e.GetCurrentPattern(SelectionItemPattern.Pattern);
                choice.Select();
                verified = choice.Current.IsSelected;
                break;
            case "toggle":
                var check = (TogglePattern)e.GetCurrentPattern(TogglePattern.Pattern);
                check.Toggle();
                verified = check.Current.ToggleState.ToString() != node.value;
                break;
            case "press":
                ((InvokePattern)e.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
                break;
            default: throw new InvalidOperationException();
        }
        Send(new { type = "result", verified = verified });
    }
    [MTAThread]
    static int Main(string[] args) {
        Console.OutputEncoding = new UTF8Encoding(false);
        Console.InputEncoding = new UTF8Encoding(false);
        try {
            SetProcessDpiAwarenessContext(new IntPtr(-4));
            if (args.Length >= 1 && args[0] == "--windows") {
                var windows = new List<Window>();
                long front = 0;
                int owner = args.Length > 1 ? Int32.Parse(args[1]) : 0;
                EnumWindows(delegate(IntPtr h, IntPtr unused) {
                    try {
                        if (front == 0 && Candidate(h, owner)) front = h.ToInt64();
                        var item = Describe(h); if (item != null) windows.Add(item);
                    }
                    catch (Exception) { }
                    return true;
                }, IntPtr.Zero);
                Send(new { type = "windows", windows, front });
                return 0;
            }
            var target = Json.Deserialize<Request>(Console.ReadLine()).target;
            var handle = new IntPtr(target.handle);
            Box bounds;
            if (!Same(target, Describe(handle)) || !GetWindowRect(handle, out bounds))
                throw new InvalidOperationException();
            var nodes = Observe(handle, target.pid, bounds);
            if (!Apps.Contains(target.app))
                foreach (var node in nodes) if (node.action != "fill") node.action = "";
            int w = bounds.right - bounds.left, height = bounds.bottom - bounds.top;
            var image = Picture(handle);
            Box after;
            if (!Same(target, Describe(handle)) || !GetWindowRect(handle, out after) ||
                !bounds.Equals(after)) throw new InvalidOperationException();
            Send(new { type = "snapshot", nodes = nodes.ConvertAll(n => n.View()), image, width = w, height });
            var clock = Stopwatch.StartNew();
            var input = Console.ReadLine();
            if (input == null) return 0;
            var command = Json.Deserialize<Request>(input);
            if (clock.Elapsed.TotalMinutes >= 5) throw new InvalidOperationException();
            if (command.action == "click" || command.action == "key" || command.action == "type") {
                Visual(command, target, handle, bounds, image, nodes);
                return 0;
            }
            if (command.id < 1 || command.id > nodes.Count)
                throw new InvalidOperationException();
            Perform(command, nodes[command.id - 1], target, handle, bounds);
            return 0;
        } catch (UnauthorizedAccessException) { Send(new { type = "error", code = "private" }); }
          catch (Exception) { Send(new { type = "error", code = "changed" }); }
        return 1;
    }
}
