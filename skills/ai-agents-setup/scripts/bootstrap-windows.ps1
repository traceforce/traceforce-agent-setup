# Makes sure Node.js 18+ exists on Windows. If missing, downloads the official build into
# %LOCALAPPDATA%\traceforce-agent-setup\node (no admin rights, no PATH changes). Safe to re-run.
# Prints NODE=<path> on the last line.
param([switch]$DryRun)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Say($msg) { Write-Host "==> $msg" }
function Node-Ok($p) {
  try { return [int]((& $p --version) -replace '^v(\d+).*', '$1') -ge 18 } catch { return $false }
}
function Get-File($url, $out) {
  & curl.exe -fsSL -o $out $url
  if ($LASTEXITCODE -ne 0) { throw "download failed: $url" }
}

$root = Join-Path $env:LOCALAPPDATA 'traceforce-agent-setup'
$dir = Join-Path $root 'node'
$cmd = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1

if ($cmd -and (Node-Ok $cmd.Source)) {
  $node = $cmd.Source
  Say "Node.js: $node ($(& $node --version))"
} elseif (Node-Ok "$dir\node.exe") {
  $node = "$dir\node.exe"
  Say "Node.js: $node ($(& $node --version))"
} else {
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'win-arm64' } else { 'win-x64' }
  $node = "$dir\node.exe"
  $tmp = Join-Path $root ".download-$PID"
  try {
    New-Item -ItemType Directory -Force $tmp | Out-Null
    Get-File 'https://nodejs.org/dist/index.tab' "$tmp\index.tab"
    # Column 10 is the LTS name, or "-"; the newest release comes first.
    $v = Get-Content "$tmp\index.tab" | Select-Object -Skip 1 |
      ForEach-Object { $c = $_ -split "`t"; if ($c.Count -gt 9 -and $c[9] -ne '-') { $c[0] } } | Select-Object -First 1
    if (-not $v) { throw 'no LTS release found' }
    $file = "node-$v-$arch.zip"
    Say "Downloading Node.js $v to $dir"
    if (-not $DryRun) {
      Get-File "https://nodejs.org/dist/$v/$file" "$tmp\$file"
      Get-File "https://nodejs.org/dist/$v/SHASUMS256.txt" "$tmp\sums"
      $want = (Get-Content "$tmp\sums" | Where-Object { $_ -like "*  $file" }) -split ' ' | Select-Object -First 1
      if (-not $want -or (Get-FileHash "$tmp\$file" -Algorithm SHA256).Hash -ne $want) { throw 'checksum mismatch' }
      Expand-Archive "$tmp\$file" -DestinationPath "$tmp\x"
      if (-not (Node-Ok "$tmp\x\node-$v-$arch\node.exe")) { throw 'the downloaded node.exe does not run' }
      # Only our own folder is replaced, and only after the new copy works.
      if (Test-Path $dir) { Remove-Item -Recurse -Force $dir }
      Move-Item "$tmp\x\node-$v-$arch" $dir
    }
  } catch {
    Write-Host "Could not download Node.js ($($_.Exception.Message)). Check the network and run this again."
    exit 1
  } finally {
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
  }
}

Write-Host "NODE=$node"
