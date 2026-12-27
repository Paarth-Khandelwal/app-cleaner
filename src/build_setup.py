# Makes AppCleanerSetup.exe with the C# compiler that is part of Windows. Run it from the main folder, after build.py.
import os, re, subprocess, tempfile
version = re.search(r"DisplayVersion = '([\d.]+)'", open('Install-AppCleaner.ps1', encoding='utf8').read())[1]
files = 'app-cleaner.html', 'Start-AppCleaner.ps1', 'app-cleaner.ico', 'Install-AppCleaner.ps1'
with tempfile.TemporaryDirectory() as t:
    info, manifest = os.path.join(t, 'info.cs'), os.path.join(t, 'setup.manifest')
    with open(info, 'w', encoding='utf-8-sig') as f:
        # Without this line .NET uses its old rules, and long paths (\\?\) are never found.
        f.write('using System.Reflection;[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8")]' + ''.join(f'[assembly: Assembly{k}("{v}")]' for k, v in {
            'Title': 'App Cleaner', 'Product': 'App Cleaner', 'Company': 'Paarth Khandelwal', 'Copyright': 'MIT License', 'Version': version, 'FileVersion': version}.items()))
    with open(manifest, 'w', encoding='utf8') as f:  # asInvoker: no administrator needed
        f.write('<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0"><trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo>'
                '<application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings><dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true</dpiAware></windowsSettings></application></assembly>')
    subprocess.run([os.path.join(os.environ['WINDIR'], r'Microsoft.NET\Framework64\v4.0.30319\csc.exe'), '/nologo', '/codepage:65001', '/optimize+', '/target:winexe', '/out:AppCleanerSetup.exe',
                    '/reference:' + os.path.join(os.environ['WINDIR'], r'Microsoft.NET\assembly\GAC_MSIL\System.Management.Automation\v4.0_3.0.0.0__31bf3856ad364e35\System.Management.Automation.dll'),
                    '/win32icon:app-cleaner.ico', '/win32manifest:' + manifest, *[f'/resource:{f},{f}' for f in files], r'src\setup.cs', info], check=True)
print('AppCleanerSetup.exe', version)
