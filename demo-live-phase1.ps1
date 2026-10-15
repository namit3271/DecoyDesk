[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$server = Join-Path $root 'server'
$port = 5100 + (Get-Random -Minimum 0 -Maximum 500)
$hostName = '127.0.0.1'
$api = 'http://' + $hostName + ':' + $port + '/api/auth/login'
$healthUrl = 'http://' + $hostName + ':' + $port + '/api/health'
$runId = [guid]::NewGuid().ToString('N')
$tempDb = Join-Path $env:TEMP "DecoyDesk-LivePhase1-$runId.db"
$serverLog = Join-Path $env:TEMP "DecoyDesk-LivePhase1-$runId-server.log"
$queryFile = Join-Path $server ".demo-live-query-$runId.cjs"
$demoLog = Join-Path $root ("security-live-phase1-" + (Get-Date -Format 'yyyyMMdd-HHmmss') + ".txt")
$probeUser = "demo_probe_$($runId.Substring(0,8))"
$serverProcess = $null
$transcriptStarted = $false
$passed = $false
try {
    Start-Transcript -Path $demoLog -Force | Out-Null
    $transcriptStarted = $true
    Write-Host ''
    Write-Host '============================================================' -ForegroundColor Cyan
    Write-Host ' DECOYDESK LIVE PHASE 1: AUTHENTICATION ABUSE DEMO' -ForegroundColor Cyan
    Write-Host '============================================================' -ForegroundColor Cyan
    Write-Host 'Starts the real Express app on an isolated temporary database.'
    Write-Host "Demo API: $api"
    Write-Host "Synthetic username: $probeUser"
    Write-Host 'No real account credentials are used.'
    Write-Host ''

    $escapedServer = $server.Replace("'", "''")
    $escapedDb = $tempDb.Replace("'", "''")
    $escapedLog = $serverLog.Replace("'", "''")
    $childCommand = ('$env:PORT=' + $port + '; $env:HOST=''' + $hostName + '''; $env:DECOYDESK_DB_PATH=''' + $escapedDb + '''; Set-Location ''' + $escapedServer + '''; node src/server.js *> ''' + $escapedLog + '''')
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($childCommand))
    $serverProcess = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand',$encoded) -PassThru -WindowStyle Hidden

    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        try {
            $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2
            if ($health.status -eq 'ok' -and $health.database -eq 'ok') { $ready = $true; break }
        } catch {}
    }
    if (-not $ready) { throw "Isolated demo server did not become healthy. Check log: $serverLog" }

    Write-Host 'SERVER: ONLINE (isolated DB)' -ForegroundColor Green
    Write-Host ("Source IP seen by this local server: {0}" -f $hostName) -ForegroundColor Gray
    Write-Host ''
    Write-Host 'Sending 11 incorrect-password requests for a disposable, nonexistent username...' -ForegroundColor Yellow
    $statuses = @()
    for ($attempt = 1; $attempt -le 11; $attempt++) {
        $body = @{ username = $probeUser; password = 'IntentionallyWrong-Demo-Only!' } | ConvertTo-Json -Compress
        try {
            $response = Invoke-WebRequest -Uri $api -Method Post -ContentType 'application/json' -Body $body -UseBasicParsing -TimeoutSec 5
            $status = [int]$response.StatusCode
            $message = $response.Content
        } catch {
            if ($_.Exception.Response) {
                $status = [int]$_.Exception.Response.StatusCode
                $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
                $message = $reader.ReadToEnd()
                $reader.Dispose()
            } else { throw }
        }
        $statuses += $status
        $color = if ($status -eq 429) { 'Yellow' } elseif ($status -eq 401) { 'Gray' } else { 'Red' }
        Write-Host ("Attempt {0,2}: HTTP {1}" -f $attempt, $status) -ForegroundColor $color
    }

    Write-Host ''
    Write-Host 'AUDIT EVIDENCE (queried from isolated SQLite database):' -ForegroundColor Cyan
    $query = @'
const Database = require("better-sqlite3");
const db = new Database(process.env.DEMO_DB);
const rows = db.prepare("SELECT action, target_type, target_id, details_json, created_at FROM audit_logs ORDER BY id DESC LIMIT 20").all();
for (const r of rows) {
  if (r.action !== "LOGIN_FAILED") continue;
  let d = {};
  try { d = JSON.parse(r.details_json || "{}"); } catch {}
  console.log(JSON.stringify({
    action: r.action,
    targetType: r.target_type,
    username: d.username || r.target_id,
    sourceIp: d.ipAddress || r.target_id,
    userAgent: d.userAgent || null,
    createdAt: r.created_at
  }));
}
db.close();
'@
    Set-Content -LiteralPath $queryFile -Value $query -Encoding UTF8
    $env:DEMO_DB = $tempDb
    try {
        & node $queryFile
        if ($LASTEXITCODE -ne 0) { throw 'Unable to query isolated audit records.' }
    } finally {
        Remove-Item Env:DEMO_DB -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $queryFile -Force -ErrorAction SilentlyContinue
    }

    $failedAuth = @($statuses | Where-Object { $_ -eq 401 }).Count
    $throttled = @($statuses | Where-Object { $_ -eq 429 }).Count
    if ($failedAuth -ge 10 -and $throttled -ge 1) {
        $passed = $true
        Write-Host ''
        Write-Host 'LIVE RESULT: PASS - actual API returned authentication failures, then rate-limited the disposable account.' -ForegroundColor Green
    } else {
        Write-Host ''
        Write-Host 'LIVE RESULT: FAIL - expected HTTP 401 responses followed by HTTP 429 were not observed.' -ForegroundColor Red
    }
    Write-Host "Evidence log: $demoLog" -ForegroundColor Cyan
    Write-Host 'Loopback testing shows 127.0.0.1; this does not simulate a remote internet IP.'
}
catch {
    Write-Host ("DEMO ERROR: " + $_.Exception.Message) -ForegroundColor Red
}
finally {
    if ($serverProcess -and -not $serverProcess.HasExited) { taskkill.exe /PID $serverProcess.Id /T /F | Out-Null }
    Start-Sleep -Milliseconds 300
    if ($transcriptStarted) { Stop-Transcript | Out-Null }
    foreach ($suffix in @('', '-wal', '-shm')) {
        $file = "$tempDb$suffix"
        if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue }
    }
    if (Test-Path -LiteralPath $serverLog) { Remove-Item -LiteralPath $serverLog -Force -ErrorAction SilentlyContinue }
    if (Test-Path -LiteralPath $queryFile) { Remove-Item -LiteralPath $queryFile -Force -ErrorAction SilentlyContinue }
}
if (-not $passed) { exit 1 }
exit 0
