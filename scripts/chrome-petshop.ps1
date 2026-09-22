param(
  [string]$Url = 'http://localhost:3000',
  [int]$Port = 9222,
  [string]$ProfileDir = 'C:\Dev2\.chrome-petshop'
)

$ErrorActionPreference = 'Stop'

$chromeCandidates = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)
$chrome = $chromeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $chrome) {
  throw 'Khong tim thay Google Chrome. Cai Chrome hoac truyen duong dan executable phu hop.'
}

New-Item -ItemType Directory -Force -Path $ProfileDir | Out-Null

try {
  $existing = Invoke-RestMethod "http://127.0.0.1:$Port/json/version" -TimeoutSec 2
  throw "Cong $Port dang duoc su dung boi $($existing.Browser). Hay dong Chrome profile test cu hoac chon cong khac."
} catch [System.Net.WebException] {
  # No CDP listener: continue with the dedicated Chrome profile.
}

$arguments = @(
  "--remote-debugging-address=127.0.0.1",
  "--remote-debugging-port=$Port",
  "--user-data-dir=$ProfileDir",
  '--no-first-run',
  '--no-default-browser-check',
  $Url
)

Start-Process -FilePath $chrome -ArgumentList $arguments | Out-Null

for ($attempt = 0; $attempt -lt 30; $attempt++) {
  try {
    $version = Invoke-RestMethod "http://127.0.0.1:$Port/json/version" -TimeoutSec 2
    Write-Output "Chrome CDP san sang: http://127.0.0.1:$Port"
    Write-Output "Browser: $($version.Browser)"
    Write-Output "Profile: $ProfileDir"
    exit 0
  } catch {
    Start-Sleep -Milliseconds 500
  }
}

throw "Chrome khong mo CDP tren cong $Port trong thoi gian cho phep."
