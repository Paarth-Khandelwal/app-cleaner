// One small program with two jobs, chosen by its file name, so no PowerShell window is ever shown:
//   AppCleanerSetup.exe  carries the app's files and opens the setup window (Install-AppCleaner.ps1)
//   App Cleaner.exe      its installed copy, runs the app (Start-AppCleaner.ps1 beside it)
using System;
using System.IO;
using System.Management.Automation;
using System.Management.Automation.Runspaces;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

static class Program
{
    [STAThread]
    static int Main()
    {
        string me = Application.ExecutablePath;
        bool installed = Path.GetFileName(me).Equals("App Cleaner.exe", StringComparison.OrdinalIgnoreCase);
        try
        {
            if (installed) Run(Path.Combine(Path.GetDirectoryName(me), "Start-AppCleaner.ps1"), null); else Setup(me);
            return 0;
        }
        catch (Exception x)
        {
            MessageBox.Show((installed ? "App Cleaner has stopped.\n\n" : "App Cleaner was not installed.\n\n") + x.Message, "App Cleaner", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    static void Setup(string me)
    {
        string folder = Path.Combine(Path.GetTempPath(), "AppCleanerSetup-" + Guid.NewGuid().ToString("N"));
        try
        {
            Directory.CreateDirectory(folder);
            var assembly = Assembly.GetExecutingAssembly();
            foreach (string name in assembly.GetManifestResourceNames())
                using (Stream from = assembly.GetManifestResourceStream(name))
                using (Stream to = File.Create(Path.Combine(folder, name))) from.CopyTo(to);
            Run(Path.Combine(folder, "Install-AppCleaner.ps1"), me);
        }
        finally { try { Directory.Delete(folder, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }
    }

    // Runs a script inside this program, not in powershell.exe.
    static void Run(string script, string launcher)
    {
        var state = InitialSessionState.CreateDefault();
        state.ExecutionPolicy = Microsoft.PowerShell.ExecutionPolicy.Bypass;
        using (Runspace space = RunspaceFactory.CreateRunspace(state))
        {
            space.ApartmentState = ApartmentState.STA;
            space.ThreadOptions = PSThreadOptions.UseCurrentThread;
            space.Open();
            using (PowerShell shell = PowerShell.Create())
            {
                shell.Runspace = space;
                shell.AddCommand(script);
                if (launcher != null) shell.AddParameter("Launcher", launcher);
                shell.Invoke();
            }
        }
    }
}
