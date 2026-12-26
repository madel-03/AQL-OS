using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

internal static class LockenDesktop
{
    private static readonly string Site = Environment.GetEnvironmentVariable("LOCKEN_SITE_URL");

    [STAThread]
    private static int Main()
    {
        string desktop = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Locken-Desktop.exe");
        if (File.Exists(desktop) && !String.Equals(desktop, Application.ExecutablePath, StringComparison.OrdinalIgnoreCase)) {
            Process.Start(desktop);
            return 0;
        }
        Uri site;
        if (!Uri.TryCreate(Site, UriKind.Absolute, out site) || site.Scheme != Uri.UriSchemeHttps || Site.Contains("\"")) {
            MessageBox.Show("افتح Locken Desktop أو عيّن عنوان موقع لوكين الآمن في LOCKEN_SITE_URL.", "لوكين | Locken.");
            return 1;
        }
        string error = "يلزم تثبيت Google Chrome أو Microsoft Edge لفتح لوكين.";
        foreach (string browser in new[] { @"Google\Chrome\Application\chrome.exe", @"Microsoft\Edge\Application\msedge.exe" })
        {
            foreach (Environment.SpecialFolder root in new[] { Environment.SpecialFolder.ProgramFiles,
                Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.LocalApplicationData })
            {
                string directory = Environment.GetFolderPath(root);
                if (String.IsNullOrEmpty(directory)) continue;
                string exe = Path.Combine(directory, browser);
                if (!File.Exists(exe)) continue;
                try
                {
                    Process.Start(new ProcessStartInfo(exe, "--app=" + Site) { UseShellExecute = false });
                    return 0;
                }
                catch (Win32Exception failure) { error = failure.Message; }
            }
        }
        MessageBox.Show(error, "لوكين | Locken.", MessageBoxButtons.OK, MessageBoxIcon.Error);
        return 1;
    }
}
