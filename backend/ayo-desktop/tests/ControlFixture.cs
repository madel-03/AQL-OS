// A disposable native window for the integration check, with no file or network operations.
using System;
using System.Diagnostics;
using System.Windows.Forms;

class Fixture {
    [STAThread]
    static void Main() {
        var window = new Form { Text = "Locken control test", Width = 390, Height = 210 };
        var field = new TextBox { AccessibleName = "Title", Left = 25, Top = 24, Width = 260 };
        var flag = new CheckBox { Text = "Preview", Left = 25, Top = 70, Width = 120 };
        var button = new Button { Text = "Update", Left = 25, Top = 116 };
        button.Click += delegate { button.Text = "Updated"; };
        window.Controls.AddRange(new Control[] {field, flag, button});
        var timeout = new Timer { Interval = 75000 };
        timeout.Tick += delegate { window.Close(); };
        window.Shown += delegate {
            var p = Process.GetCurrentProcess();
            Console.WriteLine(window.Handle.ToInt64() + " " + p.StartTime.ToUniversalTime().Ticks);
            Console.Out.Flush();
            timeout.Start();
            window.Activate();
        };
        Application.Run(window);
    }
}
