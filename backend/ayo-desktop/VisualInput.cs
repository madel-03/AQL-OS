using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Automation;

partial class WindowAccess {
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point pt);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point pt);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, int flags);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern int GetWindowTextLengthW(IntPtr h);
    [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr h, int index);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int size);
    [DllImport("user32.dll")] static extern uint SendInput(uint count, Input[] events, int size);
    [StructLayout(LayoutKind.Sequential)] struct Mouse { public int x,y,data,flags,time; public UIntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct Keyboard { public ushort code,scan; public int flags,time; public UIntPtr extra; }
    [StructLayout(LayoutKind.Explicit)] struct Payload {
        [FieldOffset(0)] public Mouse mouse;
        [FieldOffset(0)] public Keyboard keyboard;
    }
    [StructLayout(LayoutKind.Sequential)] struct Input { public int type; public Payload payload; }

    // Preserve desktop Z-order. Never silently substitute an unrelated supported window.
    static bool Candidate(IntPtr h, int owner) {
        int pid, cloaked;
        return IsWindowVisible(h) && !IsIconic(h) && GetWindowTextLengthW(h)>0 &&
            GetWindowThreadProcessId(h,out pid)!=0 && pid!=owner &&
            (GetWindowLongW(h,-20)&0x80)==0 &&
            (DwmGetWindowAttribute(h,14,out cloaked,4)!=0 || cloaked==0);
    }
    static void Require(bool condition) {
        if (!condition) throw new InvalidOperationException();
    }
    static void Dispatch(Input[] events, Window target, IntPtr h, Box bounds) {
        foreach (int key in new int[]{1,2,4,16,17,18,91,92})
            Require(GetAsyncKeyState(key)>=0);
        Require(CurrentTarget(target,h,bounds) && GetForegroundWindow()==h);
        Require(SendInput((uint)events.Length,events,Marshal.SizeOf(typeof(Input)))==events.Length);
    }
    static Input Key(ushort code, ushort scan, int flags) {
        return new Input {type=1,payload=new Payload {keyboard=new Keyboard {code=code,scan=scan,flags=flags}}};
    }
    static bool SamePatch(string before, string after, int x, int y) {
        using(var a=new MemoryStream(Convert.FromBase64String(before)))
        using(var b=new MemoryStream(Convert.FromBase64String(after)))
        using(var first=new Bitmap(a))
        using(var last=new Bitmap(b)) {
            if (first.Size!=last.Size) return false;
            int cx=x*first.Width/1000, cy=y*first.Height/1000;
            int changed=0;
            for(int i=Math.Max(0,cx-20);i<Math.Min(cx+21,first.Width);i++)
                for(int j=Math.Max(0,cy-16);j<Math.Min(cy+17,first.Height);j++) {
                    Color p=first.GetPixel(i,j), q=last.GetPixel(i,j);
                    if(Math.Abs(p.R-q.R)+Math.Abs(p.G-q.G)+Math.Abs(p.B-q.B)>65 && ++changed>45)
                        return false;
                }
            return true;
        }
    }
    static void Visual(Request cmd, Window target, IntPtr h, Box bounds, string image, List<Node> nodes) {
        Require(image.Length>0 && CurrentTarget(target,h,bounds));
        // A fresh walk rejects newly appearing password controls as well.
        Observe(h,target.pid,bounds);
        bool verified=false;
        if(cmd.action=="click") {
            Require(cmd.x>0 && cmd.y>0 && cmd.x<1000 && cmd.y<1000);
            var point=new Point(bounds.left+(bounds.right-bounds.left)*cmd.x/1000,
                                bounds.top+(bounds.bottom-bounds.top)*cmd.y/1000);
            Require(GetAncestor(WindowFromPoint(point),2)==h && SamePatch(image,Picture(h),cmd.x,cmd.y));
            Require(CurrentTarget(target,h,bounds) && SetCursorPos(point.X,point.Y));
            System.Threading.Thread.Sleep(125);
            Point cursor;
            Require(GetCursorPos(out cursor) && cursor==point && GetAncestor(WindowFromPoint(point),2)==h);
            Dispatch(new []{new Input {payload=new Payload {mouse=new Mouse {flags=2}}},
                            new Input {payload=new Payload {mouse=new Mouse {flags=4}}}},target,h,bounds);
        } else if(cmd.action=="key") {
            var keys=new Dictionary<string,ushort>{{"Tab",9},{"Down",40},{"Up",38},{"Left",37},{"Right",39},
                                                   {"PageUp",33},{"PageDown",34},{"Home",36},{"End",35}};
            ushort vk=keys[cmd.key];
            int flags=vk==9?0:1;
            Dispatch(new []{Key(vk,0,flags),Key(vk,0,flags|2)},target,h,bounds);
        } else {
            Require(cmd.id>=1 && cmd.id<=nodes.Count && !String.IsNullOrWhiteSpace(cmd.text) && cmd.text.Length<=500);
            Node old=nodes[cmd.id-1];
            Require(old.kind=="Edit" || old.kind=="Document");
            var field=old.element;
            var current=ReadNode(field,bounds,target.pid,cmd.id);
            Require(current!=null && current.value=="" && old.value=="" && current.name==old.name &&
                    Automation.Compare(current.runtime,old.runtime) && field.Current.IsEnabled);
            object pattern;
            if(field.TryGetCurrentPattern(ValuePattern.Pattern,out pattern)) {
                var info=((ValuePattern)pattern).Current;
                Require(!info.IsReadOnly && String.IsNullOrEmpty(info.Value));
            } else {
                Require(field.TryGetCurrentPattern(TextPattern.Pattern,out pattern) &&
                    String.IsNullOrWhiteSpace(((TextPattern)pattern).DocumentRange.GetText(500)));
            }
            var events=new List<Input>();
            foreach(char c in cmd.text) {
                Require(!Char.IsControl(c) && Char.GetUnicodeCategory(c)!=System.Globalization.UnicodeCategory.Format);
                events.Add(Key(0,c,4)); events.Add(Key(0,c,6));
            }
            Require(Automation.Compare(AutomationElement.FocusedElement,field) && field.Current.HasKeyboardFocus);
            Dispatch(events.ToArray(),target,h,bounds);
            System.Threading.Thread.Sleep(180);
            verified=pattern is ValuePattern ? ((ValuePattern)pattern).Current.Value==cmd.text :
                ((TextPattern)pattern).DocumentRange.GetText(510).TrimEnd('\r','\n')==cmd.text;
        }
        Send(new {type="result",verified});
    }
}
