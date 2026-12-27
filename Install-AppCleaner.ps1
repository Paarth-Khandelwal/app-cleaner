# App Cleaner Setup. Open Setup.cmd, or right-click this file and choose Run with PowerShell.
# To remove the app, uninstall it in Windows Settings > Apps > Installed apps, which runs this file with -Uninstall.
param([switch]$Uninstall, [switch]$NoWindow, [string]$Launcher)  # NoWindow: asks and opens nothing. Launcher: AppCleanerSetup.exe, when that runs this file
$ErrorActionPreference = 'Stop'
$folder = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs\App Cleaner'
$files = 'app-cleaner.html', 'Start-AppCleaner.ps1', 'app-cleaner.ico', 'Install-AppCleaner.ps1'
$links = foreach ($place in 'DesktopDirectory', 'Programs') { Join-Path ([Environment]::GetFolderPath($place)) 'App Cleaner.lnk' }
$program = Join-Path $folder 'App Cleaner.exe'  # the copy of AppCleanerSetup.exe that runs the app without a PowerShell window
$powershell = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'
$entry = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\App Cleaner'  # the line in Settings > Installed apps

function Install-App {
  foreach ($f in $files) { if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $f))) { throw "$f is missing. Right-click the ZIP file, choose Extract All, then open Setup from the new folder." } }
  [void][IO.Directory]::CreateDirectory($folder)
  if ($Launcher) {  # first, because Windows does not replace a program that is running. Copied by content, without the mark of a downloaded file
    try { [IO.File]::WriteAllBytes($program, [IO.File]::ReadAllBytes($Launcher)) } catch [IO.IOException], [UnauthorizedAccessException] { throw 'Close App Cleaner first, wait a few seconds, then try again.' }
  }
  foreach ($f in $files) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $f) -Destination $folder -Force }
  $shell = New-Object -ComObject WScript.Shell
  foreach ($path in $links) {
    $link = $shell.CreateShortcut($path)
    if (Test-Path -LiteralPath $program) { $link.TargetPath = $program; $link.Arguments = '' }
    else { $link.TargetPath = $powershell; $link.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$folder\Start-AppCleaner.ps1`"" }  # installed from the ZIP
    $link.WorkingDirectory = $folder; $link.IconLocation = "$folder\app-cleaner.ico"; $link.WindowStyle = $(if (Test-Path -LiteralPath $program) { 1 } else { 7 })  # 7: minimized
    $link.Description = 'Uninstall apps completely, including the files they leave behind'
    $link.Save()
  }
  $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($entry)
  $values = @{
    DisplayName = 'App Cleaner'; DisplayVersion = '0.2.7'; Publisher = 'Paarth Khandelwal'
    DisplayIcon = "$folder\app-cleaner.ico"; InstallLocation = $folder
    UninstallString = "`"$powershell`" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$folder\Install-AppCleaner.ps1`" -Uninstall"
    EstimatedSize = [int]((Get-ChildItem -LiteralPath $folder | Measure-Object Length -Sum).Sum / 1KB); NoModify = 1; NoRepair = 1
  }
  foreach ($name in $values.Keys) { $key.SetValue($name, $values[$name]) }
  $key.Close()
}

function Uninstall-App {
  if (Test-Path -LiteralPath "$folder.removing") { Remove-Item -LiteralPath "$folder.removing" -Recurse -Force }  # from a removal that was cut short
  if (Test-Path -LiteralPath $folder) {
    # Windows refuses to rename a folder in use, so nothing is removed while the app is open.
    try { [IO.Directory]::Move($folder, "$folder.removing") } catch { throw 'Close App Cleaner first, wait a few seconds, then try again.' }
    Remove-Item -LiteralPath "$folder.removing" -Recurse -Force
  }
  foreach ($path in $links) { if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force } }
  [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree($entry, $false)
}

if ($NoWindow) { if ($Uninstall) { Uninstall-App; 'App Cleaner is removed.' } else { Install-App; 'App Cleaner is installed.' }; return }

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()

if ($Uninstall) {
  $front = New-Object Windows.Forms.Form -Property @{ TopMost = $true }  # keeps the questions above Settings
  $ask = { param($message, $buttons, $kind) [Windows.Forms.MessageBox]::Show($front, $message, 'Uninstall App Cleaner', $buttons, $kind) }
  if ((& $ask 'Remove App Cleaner from this PC? Your other apps and files stay as they are.' 'YesNo' 'Question') -ne 'Yes') { return }
  while ($true) {
    try { Uninstall-App; [void](& $ask 'App Cleaner is removed.' 'OK' 'Information'); return }
    catch { if ((& $ask "App Cleaner was not removed.`n`n$($_.Exception.Message)" 'RetryCancel' 'Warning') -ne 'Retry') { return } }
  }
}

$form = New-Object Windows.Forms.Form -Property @{
  Text = 'App Cleaner Setup'; ClientSize = '520,340'; StartPosition = 'CenterScreen'; BackColor = 'White'
  FormBorderStyle = 'FixedDialog'; MaximizeBox = $false; Font = New-Object Drawing.Font('Segoe UI', 10)
}
$title = New-Object Windows.Forms.Label -Property @{ Location = '28,24'; Size = '464,36'; Font = New-Object Drawing.Font('Segoe UI Semibold', 16) }
$text = New-Object Windows.Forms.Label -Property @{ Location = '30,70'; Size = '462,130' }
$tick = New-Object Windows.Forms.CheckBox -Property @{ Location = '32,206'; Size = '460,48'; Visible = $false }
$bar = New-Object Windows.Forms.Panel -Property @{ Dock = 'Bottom'; Height = 60; BackColor = '#F0F0F0' }
$back = New-Object Windows.Forms.Button -Property @{ Text = '&Back'; Location = '208,14'; Size = '92,32'; Visible = $false; UseVisualStyleBackColor = $true }
$next = New-Object Windows.Forms.Button -Property @{ Text = '&Next'; Location = '308,14'; Size = '92,32'; UseVisualStyleBackColor = $true }
$cancel = New-Object Windows.Forms.Button -Property @{ Text = 'Cancel'; Location = '408,14'; Size = '92,32'; UseVisualStyleBackColor = $true }
$bar.Controls.AddRange(@($back, $next, $cancel))
$form.Controls.AddRange(@($title, $text, $tick, $bar))
$form.AcceptButton = $next; $form.CancelButton = $cancel
$icon = Join-Path $PSScriptRoot 'app-cleaner.ico'
if (Test-Path -LiteralPath $icon) { $form.Icon = New-Object Drawing.Icon($icon) }

$script:page = 0
function Show-Page([int]$n) {
  $script:page = $n
  $back.Visible = $n -eq 1; $tick.Visible = $n -gt 0; $cancel.Visible = $n -lt 2
  switch ($n) {
    0 { $title.Text = 'Welcome to App Cleaner'; $next.Text = '&Next'; $next.Enabled = $true
        $text.Text = "App Cleaner uninstalls Windows apps completely, including the files they leave behind.`n`nIt works without internet and is installed only for your Windows account. You can remove it in Windows Settings.`n`nClick Next to continue." }
    1 { $title.Text = 'Allow access to your files'; $next.Text = '&Install'; $tick.Checked = $false; $next.Enabled = $false
        $text.Text = "To find what apps leave behind, App Cleaner looks through your app folders, games and shortcuts.`n`nNothing leaves your PC. It removes files only after you see the list and confirm."
        $tick.Text = '&Allow App Cleaner to look through my files, and to remove the ones I choose' }
    2 { $title.Text = 'App Cleaner is installed'; $next.Text = '&Finish'; $next.Enabled = $true
        $text.Text = "Open it any time from your Desktop or Start menu.`n`nYou can delete the files you downloaded."
        $tick.Text = '&Open App Cleaner now'; $tick.Checked = $true; $form.CancelButton = $next; $next.Left = $cancel.Left }
  }
}
$tick.Add_CheckedChanged({ if ($script:page -eq 1) { $next.Enabled = $tick.Checked } })
$back.Add_Click({ Show-Page 0 })
$next.Add_Click({
  if ($script:page -eq 0) { Show-Page 1; [void]$tick.Focus() }
  elseif ($script:page -eq 1) {
    try { Install-App; Show-Page 2 }
    catch { [void][Windows.Forms.MessageBox]::Show($form, "App Cleaner was not installed.`n`n$($_.Exception.Message)", 'App Cleaner Setup', 'OK', 'Error') }
  }
  else {
    if ($tick.Checked) { Start-Process -FilePath $links[1] }
    $form.Close()
  }
})
$cancel.Add_Click({ $form.Close() })
$form.Add_Shown({ $form.TopMost = $true; $form.Activate(); $form.TopMost = $false })  # else it can open behind other windows
Show-Page 0
[void]$form.ShowDialog()
