# Starts App Cleaner without the Claude app. Right-click this file and choose Run with PowerShell.
# It shows app-cleaner.html in a window and does the page's work in Windows. Only this PC can reach it,
# and only with the secret address made fresh at every start.
param([switch]$NoWindow)  # for tests: prints the address and opens nothing
$ErrorActionPreference = 'Stop'
# There may be no window to read, so a problem is shown in a box of its own.
trap {
  if ($NoWindow) { "$_" } else { [void](New-Object -ComObject WScript.Shell).Popup("App Cleaner has stopped.`n`n$_", 0, 'App Cleaner', 48) }
  exit 1
}
$page = Join-Path $PSScriptRoot 'app-cleaner.html'
if (-not (Test-Path -LiteralPath $page)) { throw 'app-cleaner.html is missing. Right-click the ZIP file, choose Extract All, then start again from the new folder.' }

# Gives the page the same functions that the Claude app gives it.
$bridge = @'
<script>
const ask = async (what, arg) => { const r = await fetch("do", { method: "POST", body: JSON.stringify({ what, arg }) }), a = await r.json(); if (a.error) throw new Error(a.error); return a; };
localStorage.look ??= "@LOOK@"; // the address changes at every start, so the browser alone would forget it
const lost = e => { throw e instanceof TypeError ? new Error("App Cleaner has stopped. Close this window and start it again.") : e; };
const call = (what, arg) => ask(what, arg).catch(lost);
window.claude = { use: async () => ({
  os: { platform: async () => "win32" },
  permissions: { state: async () => "granted" },
  app: { dock: { setIcon: async href => document.head.append(Object.assign(document.createElement("link"), { rel: "icon", href })) } },
  fs: { exists: async path => (await call("exists", path)).yes },
  shell: { trashItem: path => call("trash", path), showItemInFolder: path => call("show", path) },
  childProcess: { exec: command => call("open", command), spawn: (program, args) => {
    const on = {}, listen = (name, f) => { on[name] = f; };
    call("run", args.at(-1)).then(a => { on.out?.(a.out); on.err?.(a.err); on.close?.(0); }, e => on.error?.(e));
    return { stdout: { on: (_, f) => listen("out", f) }, stderr: { on: (_, f) => listen("err", f) }, on: listen };
  } }
}) };
navigator.locks?.request("open", () => new Promise(() => {})); // asks the browser not to put this window to sleep
setInterval(() => ask("ping").catch(() => {}), 5000);
addEventListener("pagehide", () => navigator.sendBeacon("do", JSON.stringify({ what: "bye", arg: localStorage.look })));
</script>
'@
$looks = 'dark', 'light', 'glass'; $lookFile = Join-Path $PSScriptRoot 'look.txt'
$look = try { [IO.File]::ReadAllText($lookFile).Trim() } catch { }
if ($look -notin $looks) { $look = 'dark' }
$bridge = $bridge.Replace('@LOOK@', $look)
$module = '<script type="module">'
$html = [IO.File]::ReadAllText($page, [Text.Encoding]::UTF8).Replace($module, $bridge + $module)

# Moves one item to the Recycle Bin, in a process of its own.
$trash = @'
$ErrorActionPreference = 'Stop'
$p = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('@PATH@'))
try {
  if ($p -notmatch '^[A-Za-z]:\\[^\\]' -or [IO.DriveInfo]::new($p.Substring(0, 1)).DriveType -ne 'Fixed') { throw 'this drive has no Recycle Bin' }
  Add-Type -AssemblyName Microsoft.VisualBasic
  if ([IO.Directory]::Exists($p)) {
    # Windows refuses to rename a folder with an open file in it, so this finds out before anything is moved.
    if ($p.StartsWith($env:USERPROFILE + '\', 'OrdinalIgnoreCase')) { try { [IO.Directory]::Move($p, $p + '.moving') } catch { throw 'in use, or Windows did not allow it' }
      for ($i = 1; $true; $i++) { try { [IO.Directory]::Move($p + '.moving', $p); break } catch { if ($i -eq 20) { throw 'something is using it. It is now called ' + $p + '.moving' }; Start-Sleep -Milliseconds 250 } } }
    [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
  } else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin') }
} catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; [Console]::Error.Write($e.Message) }
'@

# The letters PowerShell writes with. Without a window of its own, App Cleaner would guess wrong.
$letters = [Text.Encoding]::GetEncoding([int][Microsoft.Win32.Registry]::GetValue('HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Control\Nls\CodePage', 'OEMCP', 437))
function Start-Script([string]$text) {
  $i = [Diagnostics.ProcessStartInfo]::new((Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'))
  $i.Arguments = '-NoProfile -NonInteractive -Command "' + $text + '"'
  $i.UseShellExecute = $false; $i.CreateNoWindow = $true; $i.RedirectStandardOutput = $true; $i.RedirectStandardError = $true; $i.StandardOutputEncoding = $letters; $i.StandardErrorEncoding = $letters
  $p = [Diagnostics.Process]::Start($i)
  @{ process = $p; out = $p.StandardOutput.ReadToEndAsync(); err = $p.StandardError.ReadToEndAsync() }
}
function Send-Reply($context, [string]$text, [string]$type = 'application/json', [int]$code = 200) {
  try {
    $bytes = [Text.Encoding]::UTF8.GetBytes($text); $r = $context.Response
    $r.StatusCode = $code; $r.ContentType = "$type; charset=utf-8"; $r.Headers['Cache-Control'] = 'no-store'; $r.Headers['Referrer-Policy'] = 'no-referrer'
    $r.OutputStream.Write($bytes, 0, $bytes.Length); $r.Close()
  } catch { }  # the window was closed meanwhile
}
function Send-Json($context, $value) { Send-Reply $context (ConvertTo-Json -Compress -InputObject $value) }

$secret = [byte[]]::new(32); [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($secret)
$secret = [BitConverter]::ToString($secret).Replace('-', '')
$free = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0); $free.Start(); $port = $free.LocalEndpoint.Port; $free.Stop()
$server = [Net.HttpListener]::new(); $server.Prefixes.Add("http://localhost:$port/"); $server.Start()
$address = "http://localhost:$port/$secret/"
if ($NoWindow) { $address } else {
  if ($Host.Name -eq 'ConsoleHost') { $Host.UI.RawUI.WindowTitle = 'App Cleaner' }  # App Cleaner.exe has no window
  Write-Host 'App Cleaner is running. Keep this window open. It closes by itself after you close App Cleaner.'
  $edge = [Microsoft.Win32.Registry]::GetValue('HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe', '', $null)
  if ($edge -and (Test-Path -LiteralPath $edge)) { Start-Process $edge "--app=$address" } else { Start-Process $address }
}

# Rounds of 0.1 seconds without a word from the page. Counted, not timed, so a sleeping laptop does not end it.
$quiet = 0; $limit = 1800; $jobs = [Collections.Generic.List[object]]::new()
$next = $server.GetContextAsync()
while ($quiet -lt $limit -or $jobs.Count) {
  if (-not $next.Wait(100)) { $quiet++ }
  foreach ($j in $jobs.ToArray()) {
    if ($j.run.process.HasExited -and $j.run.out.IsCompleted -and $j.run.err.IsCompleted) {
      [void]$jobs.Remove($j)
      $err = $j.run.err.Result.Trim()
      Send-Json $j.context $(if ($j.trash) { @{ error = $err } } else { @{ out = $j.run.out.Result; err = $err } })
    }
  }
  if (-not $next.IsCompleted) { continue }
  $c = $next.Result; $next = $server.GetContextAsync(); $q = $c.Request
  if (-not $q.IsLocal -or -not $q.Url.AbsolutePath.StartsWith("/$secret/")) { Send-Reply $c 'Not found' 'text/plain' 404; continue }
  $quiet = 0
  if ($q.HttpMethod -ne 'POST') { Send-Reply $c $html 'text/html'; continue }
  try {
    $a = [IO.StreamReader]::new($q.InputStream, [Text.Encoding]::UTF8).ReadToEnd() | ConvertFrom-Json; $arg = [string]$a.arg
    if ($arg.Contains('"')) { throw 'This is not possible' }
    switch ($a.what) {
      'run' { $jobs.Add(@{ context = $c; run = (Start-Script $arg) }) }
      'trash' { $jobs.Add(@{ context = $c; trash = $true; run = (Start-Script $trash.Replace('@PATH@', [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($arg)))) }) }
      'exists' { $long = '\\?\' + $arg; Send-Json $c @{ yes = [IO.File]::Exists($long) -or [IO.Directory]::Exists($long) } }
      'show' { Start-Process explorer.exe "/select,`"$arg`""; Send-Json $c @{} }
      'open' {
        if ($arg -notin 'start shell:RecycleBinFolder', 'start ms-settings:appsfeatures') { throw 'This is not possible' }
        Start-Process $arg.Substring(6); Send-Json $c @{}
      }
      'bye' { $quiet = $limit - 20; if ($arg -in $looks) { try { [IO.File]::WriteAllText($lookFile, $arg) } catch { } }; Send-Json $c @{} }  # a reload answers within these 2 seconds
      default { Send-Json $c @{} }
    }
  } catch { Send-Json $c @{ error = $_.Exception.Message } }
}
$server.Stop()
