[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$serverRoot = Join-Path $projectRoot 'server'
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$logPath = Join-Path $projectRoot "security-demo-results-$timestamp.txt"

$phases = @(
    [pscustomobject]@{
        Number = 1
        Title = 'AUTHENTICATION & SESSION SECURITY'
        Description = 'Credential protections, IP risk correlation, security headers, and absolute session expiry'
        TestRuns = @(
            [pscustomobject]@{
                TestFile = 'tests\security.test.js'
                TestNamePattern = '^(?!high-impact admin middleware requires recent MFA)'
                Label = 'Authentication and session controls'
            }
        )
    },
    [pscustomobject]@{
        Number = 2
        Title = 'ADMIN MFA GUARD & DOWNLOAD PROTECTION'
        Description = 'Recent-MFA requirement for sensitive admin actions, download limits, and blocked-download auditing'
        TestRuns = @(
            [pscustomobject]@{
                TestFile = 'tests\security.test.js'
                TestNamePattern = 'high-impact admin middleware requires recent MFA'
                Label = 'Recent admin MFA verification'
            },
            [pscustomobject]@{
                TestFile = 'tests\download-limiter.test.js'
                TestNamePattern = $null
                Label = 'Download rate limiting and audit trail'
            }
        )
    },
    [pscustomobject]@{
        Number = 3
        Title = 'THREAT DETECTION & ALERTING'
        Description = 'Suspicious asset activity, exfiltration correlation, and generated alert evidence'
        TestRuns = @(
            [pscustomobject]@{
                TestFile = 'tests\detection-coverage.test.js'
                TestNamePattern = $null
                Label = 'Detection rules and alert generation'
            }
        )
    }
)

foreach ($phase in $phases) {
    foreach ($testRun in $phase.TestRuns) {
        $testPath = Join-Path $serverRoot $testRun.TestFile
        if (-not (Test-Path -LiteralPath $testPath -PathType Leaf)) {
            throw "Required test file not found: $testPath"
        }
    }
}

if (-not (Test-Path -LiteralPath (Join-Path $serverRoot 'package.json') -PathType Leaf)) {
    throw "Backend package.json not found in $serverRoot"
}

$transcriptStarted = $false
$results = @()

Push-Location $serverRoot
try {
    try {
        Start-Transcript -Path $logPath -Force | Out-Null
        $transcriptStarted = $true
    }
    catch {
        Write-Warning "Could not start transcript logging: $($_.Exception.Message)"
        Write-Warning 'Continuing with terminal output only.'
    }

    Write-Host ''
    Write-Host '============================================================' -ForegroundColor Cyan
    Write-Host '             DECOYDESK SECURITY DEMO' -ForegroundColor Cyan
    Write-Host '============================================================' -ForegroundColor Cyan
    Write-Host 'Runs existing automated security tests, one phase at a time.'
    Write-Host 'Every run uses a temporary SQLite database, not the app database.'
    Write-Host "Backend folder: $serverRoot"
    if ($transcriptStarted) {
        Write-Host "Demo log:       $logPath"
    }
    Write-Host ''

    foreach ($phase in $phases) {
        Write-Host ''
        Write-Host '------------------------------------------------------------' -ForegroundColor DarkGray
        Write-Host ("PHASE {0}: {1}" -f $phase.Number, $phase.Title) -ForegroundColor Yellow
        Write-Host $phase.Description -ForegroundColor Gray
        Write-Host '------------------------------------------------------------' -ForegroundColor DarkGray

        $phaseFailed = $false
        $runNumber = 0

        foreach ($testRun in $phase.TestRuns) {
            $runNumber++
            Write-Host ''
            Write-Host ("CHECK {0}.{1}: {2}" -f $phase.Number, $runNumber, $testRun.Label) -ForegroundColor Cyan
            Write-Host ("Test file: {0}" -f $testRun.TestFile) -ForegroundColor Gray

            $testDbPath = Join-Path $env:TEMP ("DecoyDesk-SecurityDemo-{0}-{1}-{2}.db" -f $timestamp, $phase.Number, $runNumber)
            $hadOriginalDbPath = Test-Path Env:DECOYDESK_DB_PATH
            $originalDbPath = $env:DECOYDESK_DB_PATH
            $exitCode = 1

            try {
                # Isolate the demo from the application's real SQLite database.
                $env:DECOYDESK_DB_PATH = $testDbPath

                $testArguments = @('test', '--', '--runTestsByPath', $testRun.TestFile)
                if (-not [string]::IsNullOrWhiteSpace($testRun.TestNamePattern)) {
                    $testArguments += @('--testNamePattern', $testRun.TestNamePattern)
                }

                & npm.cmd @testArguments
                $exitCode = $LASTEXITCODE
            }
            catch {
                Write-Host "Could not execute this check: $($_.Exception.Message)" -ForegroundColor Red
                $exitCode = 1
            }
            finally {
                if ($hadOriginalDbPath) {
                    $env:DECOYDESK_DB_PATH = $originalDbPath
                }
                else {
                    Remove-Item Env:DECOYDESK_DB_PATH -ErrorAction SilentlyContinue
                }

                # Jest closes its database before npm exits; remove the test DB
                # plus SQLite sidecars so temporary demo records are not retained.
                foreach ($suffix in @('', '-wal', '-shm')) {
                    $candidate = "$testDbPath$suffix"
                    if (Test-Path -LiteralPath $candidate) {
                        Remove-Item -LiteralPath $candidate -Force -ErrorAction SilentlyContinue
                    }
                }
            }

            if ($exitCode -eq 0) {
                Write-Host ("CHECK {0}.{1} RESULT: PASS" -f $phase.Number, $runNumber) -ForegroundColor Green
            }
            else {
                $phaseFailed = $true
                Write-Host ("CHECK {0}.{1} RESULT: FAIL (exit code {2})" -f $phase.Number, $runNumber, $exitCode) -ForegroundColor Red
            }
        }

        if ($phaseFailed) {
            $results += [pscustomobject]@{ Phase = $phase.Number; Title = $phase.Title; Status = 'FAIL' }
            Write-Host ("PHASE {0} RESULT: FAIL" -f $phase.Number) -ForegroundColor Red
        }
        else {
            $results += [pscustomobject]@{ Phase = $phase.Number; Title = $phase.Title; Status = 'PASS' }
            Write-Host ("PHASE {0} RESULT: PASS" -f $phase.Number) -ForegroundColor Green
        }
    }

    $passed = @($results | Where-Object { $_.Status -eq 'PASS' }).Count
    $failed = @($results | Where-Object { $_.Status -eq 'FAIL' }).Count

    Write-Host ''
    Write-Host '============================================================' -ForegroundColor Cyan
    Write-Host '                 FINAL SECURITY DEMO SUMMARY' -ForegroundColor Cyan
    Write-Host '============================================================' -ForegroundColor Cyan
    foreach ($result in $results) {
        $color = if ($result.Status -eq 'PASS') { 'Green' } else { 'Red' }
        Write-Host ("Phase {0}: {1} - {2}" -f $result.Phase, $result.Title, $result.Status) -ForegroundColor $color
    }
    Write-Host ''
    Write-Host ("Phases passed: {0}/3" -f $passed) -ForegroundColor Green
    Write-Host ("Phases failed: {0}/3" -f $failed) -ForegroundColor $(if ($failed -gt 0) { 'Red' } else { 'Gray' })

    if ($failed -eq 0) {
        Write-Host 'Overall result: ALL SELECTED PHASE TESTS PASSED' -ForegroundColor Green
    }
    else {
        Write-Host 'Overall result: CHECK THE FAILED TEST OUTPUT ABOVE' -ForegroundColor Red
    }

    if ($transcriptStarted) {
        Write-Host "Saved terminal log: $logPath" -ForegroundColor Cyan
    }
    Write-Host 'A passing test demonstrates only the behavior covered by that test; it does not guarantee protection from every attack.'
    Write-Host '============================================================' -ForegroundColor Cyan
}
finally {
    if ($transcriptStarted) {
        Stop-Transcript | Out-Null
    }
    Pop-Location
}

if (@($results | Where-Object { $_.Status -eq 'FAIL' }).Count -gt 0) {
    exit 1
}
exit 0
