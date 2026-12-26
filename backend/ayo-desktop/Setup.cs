// Per-user setup. Each install has its own directory and shortcuts.
// A previous installation is never deleted or replaced.
using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;
using System.Threading.Tasks;

static class Setup {
    const string Title = "لوكين | Locken.";
    static string Folder(Environment.SpecialFolder folder) {
        return Environment.GetFolderPath(folder);
    }
    static void Link(string home, string name, string file) {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link = shell.CreateShortcut(Path.Combine(Folder(Environment.SpecialFolder.DesktopDirectory), name + ".lnk"));
        link.TargetPath = Path.Combine(home, file);
        link.WorkingDirectory = Path.GetDirectoryName(link.TargetPath);
        link.Arguments = name.StartsWith("Locken Desktop") ? "--window" : "";
        link.Save();
    }
    static void Unpack(string home, bool verify) {
        using (var data = Assembly.GetExecutingAssembly().GetManifestResourceStream("Locken.zip"))
        using (var zip = new ZipArchive(data, ZipArchiveMode.Read)) {
            if (zip.GetEntry("tray/Locken-Desktop/Locken-Desktop.exe") == null ||
                zip.GetEntry("tray/Locken-Desktop/_internal/web/locken.js") == null ||
                zip.GetEntry("tray/Locken-Desktop/_internal/web/index.html") == null ||
                zip.GetEntry("local/Locken/Locken.exe") == null) throw new InvalidDataException();
            foreach (var entry in zip.Entries) {
                if (verify) {
                    using (var stream = entry.Open()) stream.CopyTo(Stream.Null);
                    continue;
                }
                var dest = Path.GetFullPath(Path.Combine(home, entry.FullName));
                if (!dest.StartsWith(home + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException();
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                entry.ExtractToFile(dest, false);
            }
        }
    }
    [STAThread]
    static int Main(string[] args) {
        if (args.Length == 1 && args[0] == "--verify") {
            try { Unpack(null, true); return 0; } catch { return 1; }
        }
        Application.EnableVisualStyles();
        var version = Guid.NewGuid().ToString("N").Substring(0,8);
        var home = Path.Combine(Folder(Environment.SpecialFolder.LocalApplicationData), "Programs", "Locken", version);
        if (MessageBox.Show("تثبيت لوكين للويندوز والمحادثة المحلية وإضافة اختصارين لسطح المكتب؟\n\n" +
                home + "\n\nالمساحة المطلوبة نحو 1.3 GB. لا يتم تشغيل المايك أو البرامج أثناء التثبيت.",
                Title, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return 0;
        int status = 1;
        using (var form = new Form { Text = Title, Width = 400, Height = 130, ControlBox = false,
                StartPosition = FormStartPosition.CenterScreen, FormBorderStyle = FormBorderStyle.FixedDialog }) {
            form.Controls.Add(new Label {Text="جارٍ تثبيت لوكين…", Dock=DockStyle.Fill,
                TextAlign=System.Drawing.ContentAlignment.MiddleCenter});
            form.Controls.Add(new ProgressBar { Style=ProgressBarStyle.Marquee, Dock=DockStyle.Bottom });
            form.Shown += async (sender, e) => {
                try {
                    await Task.Run(() => Unpack(home, false));
                    Link(home, "Locken Desktop " + version, @"tray\Locken-Desktop\Locken-Desktop.exe");
                    Link(home, "Locken Local " + version, @"local\Locken\Locken.exe");
                    status = 0;
                    MessageBox.Show(form, "تم التثبيت. افتح Locken Desktop للواجهة الكاملة أو Locken Local للمحادثة المحلية.\n" +
                        "نماذج المحادثة المحلية ومحرك الصوت المحلي يحتاجان إعدادًا منفصلًا.", Title);
                } catch (Exception error) {
                    MessageBox.Show(form, error.Message + "\n" + home, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
                } finally { form.Close(); }
            };
            Application.Run(form);
        }
        return status;
    }
}
