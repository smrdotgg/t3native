# Installs t3native on Windows, which is t3tui for the terminal, and T3 Desk in the Start menu:
#   irm https://t3native.smr.gg/install.ps1 | iex
# Installing it again updates both, and "t3tui uninstall" removes both.
#
# $env:T3TUI_VERSION         a version to install, such as 0.9.0 (default: the newest)
# $env:T3TUI_INSTALL         the folder for t3tui (default: %LOCALAPPDATA%\Programs\t3tui)
# $env:T3TUI_NO_MODIFY_PATH  set to 1 to leave your PATH alone
# $env:T3TUI_NO_APP          set to 1 to leave out T3 Desk
# $env:T3TUI_AUTO            set to 1 by a t3tui that updates by itself: only over an older one
& {
  $ErrorActionPreference = "Stop"
  $ProgressPreference = "SilentlyContinue"
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  # Windows PowerShell has two connections to a host at most, and one more download would wait for them.
  [Net.ServicePointManager]::DefaultConnectionLimit = 8

  if (-not [Environment]::Is64BitOperatingSystem) { throw "t3native needs 64-bit Windows." }

  # Whether this is a terminal that a bar can be drawn in, and with what. This file is plain ASCII,
  # since `irm` reads it as something else than UTF-8.
  $columns = 0
  try { if (-not [Console]::IsOutputRedirected) { $columns = [Console]::WindowWidth } } catch {}
  $fancy = $columns -ge 50 -and $Host.UI.SupportsVirtualTerminal
  $cells = [Math]::Min(32, $columns - 44)
  $esc = [string][char]27
  # The older console has a font with few characters.
  if ($env:WT_SESSION) {
    $full = [string][char]0x2501; $half = [string][char]0x2578; $rest = [string][char]0x2501; $yes = [string][char]0x2713
    $spin = 0x280B, 0x2819, 0x2839, 0x2838, 0x283C, 0x2834, 0x2826, 0x2827, 0x2807, 0x280F | ForEach-Object { [string][char]$_ }
  } else {
    $full = [string][char]0x2588; $half = [string][char]0x258C; $rest = [string][char]0x2591; $yes = [string][char]0x221A
    $spin = "|", "/", "-", "\"
  }
  $off = "$esc[0m"; $bold = "$esc[1m"; $dim = "$esc[90m"; $good = "$esc[32m"; $warn = "$esc[33m"; $pink = "$esc[35m"
  # From blue to the pink of the icon.
  $shades = "$esc[38;5;75m", "$esc[38;5;111m", "$esc[38;5;141m", "$esc[38;5;176m"
  if ($env:NO_COLOR) {
    $off = $bold = $dim = $good = $warn = $pink = ""
    $shades = "", "", "", ""
    if ($env:WT_SESSION) { $rest = [string][char]0x2500 }
  }

  # Draws one moment of the download: how much of it is there.
  function Draw([int]$tick, [long]$have, [long]$total) {
    $mb = { param($bytes) ($bytes / 1MB).ToString("0.0", [Globalization.CultureInfo]::InvariantCulture) }
    if ($total -gt 0) {
      $from = 0
      $to = [Math]::Floor($have * $cells * 2 / $total)
      $said = "{0,3}%  {1} / {2} MB" -f [Math]::Floor($have * 100 / $total), (& $mb $have), (& $mb $total)
    } else {
      # Its size is not known, so a piece goes along instead.
      $from = (($tick % ($cells + 8)) - 8) * 2
      $to = $from + 16
      $said = if ($have -gt 0) { "$(& $mb $have) MB" } else { "" }
    }
    $line = New-Object Text.StringBuilder
    for ($at = 0; $at -lt $cells; $at++) {
      if ($at * 2 -lt $from -or $at * 2 -ge $to) { $part = "$dim$rest" }
      else { $part = $shades[[Math]::Floor($at * 4 / $cells)] + $(if ($at * 2 + 1 -lt $to) { $full } else { $half }) }
      [void]$line.Append($part)
    }
    $Host.UI.Write("`r  $pink$($spin[$tick % $spin.Count])$off Downloading  $line$off  $said$esc[K")
  }

  # Says what is done: the first two in a terminal, and else the last.
  function Step([string]$what, [string]$more, [string]$plain) {
    if ($fancy) { Write-Host "  $good$yes$off $($what.PadRight(11)) $dim$more$off" } elseif ($plain) { Write-Host $plain }
  }

  # Says what was left out, and why.
  function Skip([string]$what, [string]$why) {
    if ($fancy) { Write-Host "  $warn!$off $($what.PadRight(11)) $dim$why$off" } else { Write-Host "$what`: $why" }
  }

  # A path as a person knows it.
  function Short([string]$path) {
    if ($path.StartsWith("$env:USERPROFILE\", "OrdinalIgnoreCase")) { "~" + $path.Substring($env:USERPROFILE.Length) } else { $path }
  }

  # Why a download failed, without what is wrapped around it.
  function Get-Reason($problem) {
    $inner = $problem.Exception
    while ($inner.InnerException) { $inner = $inner.InnerException }
    $inner.Message
  }

  # Not with Get-FileHash, which Windows PowerShell does not find when PowerShell 7 started t3tui.
  function Get-Sum([string]$path) {
    $stream = [IO.File]::OpenRead($path)
    try { [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($stream)) -replace "-" } finally { $stream.Dispose() }
  }

  # Puts the T3 Desk that was unpacked to $from in $to, and in the Start menu: all of it or, where it
  # throws, nothing. Returns its version.
  function Install-Desk([string]$from, [string]$to) {
    $exe = Join-Path $to "t3desk.exe"
    if (-not (Test-Path -LiteralPath $exe) -and (Test-Path -LiteralPath $to) -and (Get-ChildItem -LiteralPath $to -Force)) { throw "$to is something else" }
    $asked = Start-Process "$from\t3desk.exe" -ArgumentList "--version" -Wait -PassThru -WindowStyle Hidden -RedirectStandardOutput "$from.version"
    if ($asked.ExitCode -ne 0) { throw "it does not run on this computer" }
    New-Item -ItemType Directory -Force -Path $to | Out-Null
    # What an update renamed that was still open then.
    Get-ChildItem -LiteralPath $to -Recurse -Force | Where-Object { $_.Name -match "^\.new-|\.old-" } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    # First all of it beside its place, so that a full disk changes nothing.
    $new = Join-Path $to ".new-$([Guid]::NewGuid())"
    $done = @()
    try {
      Copy-Item -LiteralPath $from $new -Recurse
      foreach ($file in Get-ChildItem -LiteralPath $new -Recurse -File) {
        $place = Join-Path $to $file.FullName.Substring($new.Length + 1)
        $old = $null
        if (Test-Path -LiteralPath $place) {
          # The fonts hardly ever change, and an open T3 Desk has them open.
          if ((Get-Sum $place) -eq (Get-Sum $file.FullName)) { continue }
          # Windows will not replace a program that is running, but it will rename it.
          $old = "$place.old-$([Guid]::NewGuid())"
          Move-Item -LiteralPath $place $old
        }
        $done = @(@{ to = $place; old = $old }) + $done
        New-Item -ItemType Directory -Force -Path (Split-Path $place) | Out-Null
        Move-Item -LiteralPath $file.FullName $place
      }
    } catch {
      foreach ($each in $done) {
        Remove-Item -LiteralPath $each.to -Force -ErrorAction SilentlyContinue
        if ($each.old) { Move-Item -LiteralPath $each.old $each.to -Force }
      }
      throw
    } finally {
      Remove-Item -LiteralPath $new -Recurse -Force -ErrorAction SilentlyContinue
    }
    foreach ($each in $done) { if ($each.old) { Remove-Item -LiteralPath $each.old -Force -ErrorAction SilentlyContinue } }
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath("Programs")) "T3 Desk.lnk"))
    $shortcut.TargetPath = $exe
    $shortcut.WorkingDirectory = $env:USERPROFILE
    $shortcut.Description = "Work with your T3 Code server"
    $shortcut.Save()
    "$(Get-Content "$from.version")".Trim()
  }

  $repo = "https://github.com/smrdotgg/t3tui/releases"
  $base = if ($env:T3TUI_VERSION) { "$repo/download/v$($env:T3TUI_VERSION.TrimStart('v'))" } else { "$repo/latest/download" }
  # For trying out a release before it is published.
  if ($env:T3TUI_BASE_URL) { $base = $env:T3TUI_BASE_URL }

  # Windows on ARM runs the x64 build too.
  $name = "t3tui-windows-x64.zip"
  $desk = "t3desk-windows-x64.zip"
  $app = $env:T3TUI_NO_APP -ne "1"
  $place = Join-Path $env:LOCALAPPDATA "Programs\t3desk"
  $dir = if ($env:T3TUI_INSTALL) { $env:T3TUI_INSTALL } else { Join-Path $env:LOCALAPPDATA "Programs\t3tui" }
  $auto = $env:T3TUI_AUTO -eq "1"
  # Before it downloads anything. One that was uninstalled in the meantime stays so.
  if ($auto -and -not (Test-Path (Join-Path $dir "t3tui.exe"))) { throw "There is no t3tui in $dir to update." }
  $lock = $null
  $work = Join-Path ([IO.Path]::GetTempPath()) ("t3tui-" + [Guid]::NewGuid())
  New-Item -ItemType Directory -Path $work | Out-Null
  try {
    if ($fancy) {
      $verb = if (Test-Path (Join-Path $dir "t3tui.exe")) { "Updating" } else { "Installing" }
    } else {
      Write-Host "Downloading t3native for Windows"
    }
    # .NET downloads them all at once, from start to end in threads of its own. This one only looks at
    # how far they are while it waits, and goes on the moment they are there.
    $names = @($name) + @(if ($app) { $desk })
    $clients = @()
    $loads = @()
    $from = ""
    try {
      foreach ($each in @("SHA256SUMS") + $names) {
        $client = New-Object Net.WebClient
        $clients += $client
        $loads += @{ name = $each; task = $client.DownloadFileTaskAsync("$base/$each", "$work\$each") }
      }
      if ($fancy) { $Host.UI.Write("`n  $bold$verb t3native$off`n`n$esc[?25l") }
      $tick = 0
      foreach ($load in $loads) {
        $from = "$base/$($load.name)"
        # One that failed is looked into below.
        while ([Threading.Tasks.Task]::WaitAny([Threading.Tasks.Task[]]@($load.task), 60) -ne 0) {
          if ($fancy) {
            $have = 0
            $total = 0
            for ($i = 0; $i -lt $names.Count; $i++) {
              $path = "$work\$($names[$i])"
              if ([IO.File]::Exists($path)) { $have += (New-Object IO.FileInfo $path).Length }
              $head = $clients[$i + 1].ResponseHeaders
              $size = if ($head) { [long]$head["Content-Length"] } else { 0 }
              # Until all of them have said how long they are, nobody knows.
              $total = if ($size -gt 0 -and $total -ge 0) { $total + $size } else { -1 }
            }
            Draw $tick $have $total
          }
          $tick++
        }
        if (-not $load.task.IsFaulted) { continue }
        # Versions before 0.9.0 do not have it.
        if ($load.name -eq $desk -and -not (Select-String -LiteralPath "$work\SHA256SUMS" -SimpleMatch $desk -Quiet)) { $app = $false; continue }
        throw $load.task.Exception
      }
    } catch {
      throw "Could not download $from`: $(Get-Reason $_)"
    } finally {
      foreach ($client in $clients) { $client.Dispose() }
      if ($fancy) { $Host.UI.Write("`r$esc[K$esc[?25h") }
    }
    $names = @($name) + @(if ($app) { $desk })
    $size = 0
    foreach ($each in $names) { $size += (New-Object IO.FileInfo "$work\$each").Length }
    Step "Downloaded" (($size / 1MB).ToString("0.0", [Globalization.CultureInfo]::InvariantCulture) + " MB for Windows")
    foreach ($each in $names) {
      $line = Get-Content "$work\SHA256SUMS" | Where-Object { ($_.Trim() -split "\s+")[1] -eq $each } | Select-Object -First 1
      if (-not $line) { throw "$each is missing from SHA256SUMS." }
      if ((Get-Sum "$work\$each") -ne ($line -split "\s+")[0]) { throw "$each does not match its checksum. Nothing was installed." }
    }
    Step "Checked" "it matches its checksum"
    # Expand-Archive has a bar of its own, which is not to be turned off from here.
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    foreach ($each in $names) { [IO.Compression.ZipFile]::ExtractToDirectory("$work\$each", "$work\out") }
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $exe = Join-Path $dir "t3tui.exe"
    # Has the folder to itself from here on, among all that install to it at the same time. Everything
    # is downloaded by then, so this never waits for a network. Windows lets go of it after a crash.
    $held = Join-Path $dir ".t3tui.lock"
    for ($tries = 0; -not $lock; $tries++) {
      try { $lock = [IO.File]::Open($held, "OpenOrCreate", "ReadWrite", "None") } catch {
        # One that may not write there at all does not have to wait for it.
        $most = if ($_.Exception.InnerException -is [UnauthorizedAccessException]) { 25 } else { 600 }
        if ($tries -ge $most) { throw "$dir is in use by another installation, or not yours to write to." }
        Start-Sleep -Milliseconds 200
      }
    }
    if ($auto) {
      # Another one may have done all this while this one downloaded.
      $next = [Version](& "$work\out\t3tui.exe" --version)
      $there = try { [Version](& $exe --version) } catch { $null }
      if ($there -and $there -ge $next) { return }
    }
    $before = if ($fancy -and (Test-Path $exe)) { try { & $exe --version } catch {} }
    # T3 Desk first: the version of t3tui says that all of it is done.
    $why = ""
    if ($app) { try { $own = Install-Desk "$work\out\t3desk" $place } catch { $why = Get-Reason $_; $app = $false } }
    # Windows will not replace a program that is running, but it will rename it.
    # The new one is there whole before the old one goes, and the old one comes back if it has to.
    $new = "$exe.new-$([Guid]::NewGuid())"
    $old = "$exe.old-$([Guid]::NewGuid())"
    Copy-Item "$work\out\t3tui.exe" $new
    if (Test-Path $exe) { Move-Item $exe $old }
    try { Move-Item $new $exe } catch {
      if (Test-Path $old) { Move-Item $old $exe }
      Remove-Item $new -Force -ErrorAction SilentlyContinue
      throw
    }
    Remove-Item "$exe.old-*" -Force -ErrorAction SilentlyContinue
    # As versions before 0.5.0 named them.
    Remove-Item (Join-Path $dir "t3tui.old-*.exe") -Force -ErrorAction SilentlyContinue
  } finally {
    # What just ran from there can still be held by a virus scanner. It is only a temporary folder.
    Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
    if ($lock) {
      $lock.Dispose()
      # Where another one waits, that has it by now, and Windows leaves it.
      Remove-Item $held -Force -ErrorAction SilentlyContinue
    }
  }

  $version = & $exe --version
  if ($LASTEXITCODE -ne 0) { throw "Installed to $exe, but it does not run here." }
  # Versions 0.5.0 to 0.9.1 were in the Start menu themselves, as T3TUI, which opened a terminal.
  $ErrorActionPreference = "Continue"
  & $exe app remove 2>$null | Out-Null
  $ErrorActionPreference = "Stop"
  $global:LASTEXITCODE = 0
  if ($before -and $before -ne $version) { Step "Updated" "$before to $version" } else { Step "Installed" "$version" }
  Step "t3tui" "in $(Short $dir)" "Installed t3tui $version to $exe"
  if ($app) { Step "T3 Desk" "in the Start menu" "Installed T3 Desk $own to $place" } elseif ($why) { Skip "No T3 Desk" $why }

  if ($auto) { return }
  if ($env:T3TUI_NO_MODIFY_PATH -ne "1") {
    # Read and written unexpanded, so entries such as %USERPROFILE%\bin stay as they are.
    $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey("Environment")
    $path = [string]$key.GetValue("Path", "", [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    if (($path -split ";") -notcontains $dir) {
      $key.SetValue("Path", (@($path.TrimEnd(";"), $dir) | Where-Object { $_ }) -join ";", [Microsoft.Win32.RegistryValueKind]::ExpandString)
      # Tells Explorer, so new terminals see the change.
      [Environment]::SetEnvironmentVariable("T3TUI_PATH_CHANGED", "1", "User")
      [Environment]::SetEnvironmentVariable("T3TUI_PATH_CHANGED", $null, "User")
      Step "On PATH" "in new terminals"
    }
    $key.Close()
    if (($env:Path -split ";") -notcontains $dir) { $env:Path = "$env:Path;$dir" }
  }

  if ($fancy) {
    Write-Host ""
    Write-Host $(if ($before) { "  What is open goes on as it was until you start it again." } elseif ($app) { "  Open ${bold}T3 Desk$off from the Start menu, or run ${bold}t3tui$off in a terminal." } else { "  Run ${bold}t3tui$off to start." })
    Write-Host ""
  }
}
