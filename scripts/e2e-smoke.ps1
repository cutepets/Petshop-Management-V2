param(
  [string]$BaseUrl = 'http://localhost:3000',
  [switch]$Headed,
  [switch]$StartWeb
)

$ErrorActionPreference = 'Stop'
$env:E2E_BASE_URL = $BaseUrl
if ($StartWeb) { $env:E2E_START_WEB = '1' }

try {
  Invoke-WebRequest -UseBasicParsing "$BaseUrl/login" | Out-Null
  Invoke-WebRequest -UseBasicParsing 'http://localhost:3001/api/health' | Out-Null
} catch {
  throw "Web/API chua san sang. Hay chay pnpm dev:web va pnpm dev:api truoc khi smoke test. $($_.Exception.Message)"
}

$args = @('exec', 'playwright', 'test', 'tests/e2e/smoke.spec.ts', '--timeout=30000', '--workers=1')
if ($Headed) { $args += '--headed' }
& pnpm @args
exit $LASTEXITCODE
