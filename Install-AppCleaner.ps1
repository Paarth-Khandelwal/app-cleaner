# Adds App Cleaner to the Desktop and Start menu of this account. Right-click this file and choose Run with PowerShell.
# To remove it: delete both shortcuts and the folder %LOCALAPPDATA%\Programs\App Cleaner.
param([switch]$NoWindow)  # for tests: does not open the app or wait
$ErrorActionPreference = 'Stop'
try {
  $files = 'app-cleaner.html', 'Start-AppCleaner.ps1', 'app-cleaner.ico'
  foreach ($f in $files) { if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $f))) { throw "$f is missing. Right-click the ZIP file, choose Extract All, then start this file from the new folder." } }
  $folder = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs\App Cleaner'
  [void][IO.Directory]::CreateDirectory($folder)
  foreach ($f in $files) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $f) -Destination $folder -Force }
  $shell = New-Object -ComObject WScript.Shell
  $links = foreach ($place in 'DesktopDirectory', 'Programs') {
    $link = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath($place)) 'App Cleaner.lnk'))
    $link.TargetPath = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'
    $link.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$folder\Start-AppCleaner.ps1`""
    $link.WorkingDirectory = $folder; $link.IconLocation = "$folder\app-cleaner.ico"; $link.WindowStyle = 7  # minimized
    $link.Description = 'Uninstall apps completely, including the files they leave behind'
    $link.Save(); $link.FullName
  }
  Write-Host 'App Cleaner is installed. Open it from your Desktop or Start menu. You can delete the downloaded files.'
  if (-not $NoWindow) { Start-Process -FilePath $links[0] }
} catch { Write-Host "App Cleaner was not installed: $($_.Exception.Message)" }
if (-not $NoWindow) { Read-Host 'Press Enter to close' }
