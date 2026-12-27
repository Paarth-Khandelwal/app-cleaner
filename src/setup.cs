// AppCleanerSetup.exe: carries the app's files, so nothing has to be extracted by hand, and opens the setup window (Install-AppCleaner.ps1).
using System;
using System.IO;
using System.Management.Automation;
using System.Management.Automation.Runspaces;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

static class Setup
{
    [STAThread]
    static int Main()
    {
        string folder = Path.Combine(Path.GetTempPath(), "AppCleanerSetup-" + Guid.NewGuid().ToString("N"));
        try
        {
            Directory.CreateDirectory(folder);
            var me = Assembly.GetExecutingAssembly();
            foreach (string name in me.GetManifestResourceNames())
                using (Stream from = me.GetManifestResourceStream(name))
                using (Stream to = File.Create(Path.Combine(folder, name))) from.CopyTo(to);
            // The script runs inside this program, not in powershell.exe, so the taskbar shows App Cleaner's icon.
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
                    shell.AddCommand(Path.Combine(folder, "Install-AppCleaner.ps1")).Invoke();
                }
            }
            return 0;
        }
        catch (Exception x)
        {
            MessageBox.Show("App Cleaner was not installed.\n\n" + x.Message, "App Cleaner Setup", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
        finally { try { Directory.Delete(folder, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }
    }
}
