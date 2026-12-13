# Run locally from the clean reviewed repository checkout.
$ErrorActionPreference = 'Stop'
$key = Read-Host 'Healthchecks.io project READ-ONLY API key' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($key)
try {
    $env:CUTOVER_SANDBOX_READ_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    node scripts/ci/cutoverWatchdogSandboxCli.js
    $runnerExit = $LASTEXITCODE
} finally {
    Remove-Item Env:CUTOVER_SANDBOX_READ_KEY -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $key.Dispose()
}
if ($runnerExit -ne 0) { throw 'Watchdog sandbox runner did not complete successfully. Review the sanitized report.' }
