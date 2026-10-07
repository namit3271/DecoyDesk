param(
  [string]$CommitMessage = "",
  [switch]$SkipCommit
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$ProjectRoot = "D:\DecoyDesk"
$ClientDir = Join-Path $ProjectRoot "client"
$ServerDir = Join-Path $ProjectRoot "server"

function Write-Step($Number, $Message) {
  Write-Host ""
  Write-Host "[$Number/7] $Message" -ForegroundColor Cyan
}

function Run-Checked($Label, $FilePath, $Arguments) {
  Write-Host "-> $Label" -ForegroundColor Gray
  & $FilePath @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "$Label failed with exit code $LASTEXITCODE"
  }
}

function Wait-ForHttp($Url, $Process, $Name) {
  $deadline = (Get-Date).AddSeconds(20)

  while ((Get-Date) -lt $deadline) {
    try {
      $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
      if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 400) {
        Write-Host "-> $Name HTTP check passed: $($response.StatusCode)." -ForegroundColor Green
        return
      }
    } catch {
    }

    if ($Process.HasExited) {
      throw "$Name process exited before $Url became available."
    }

    Start-Sleep -Milliseconds 500
  }

  throw "$Name did not become ready within 20 seconds."
}

function Stop-Tree($ProcessId) {
  if ($null -ne $ProcessId) {
    try { taskkill /PID $ProcessId /T /F | Out-Null } catch {}
  }
}

$clientProcess = $null
$serverProcess = $null

try {
  Set-Location $ProjectRoot

  Write-Step "1" "Git safety checks"
  Run-Checked "Git status" "git" @("status", "--short")
  Run-Checked "Git whitespace check" "git" @("diff", "--check")

  Write-Step "2" "Frontend lint"
  Run-Checked "Client lint" "npm" @("--prefix", $ClientDir, "run", "lint")

  Write-Step "3" "Frontend production build"
  Run-Checked "Client build" "npm" @("--prefix", $ClientDir, "run", "build")

  Write-Step "4" "Frontend dev-server smoke test"
  $clientProcess = Start-Process -FilePath "npm.cmd" -WorkingDirectory $ClientDir -ArgumentList @("run", "dev", "--", "--host", "127.0.0.1") -WindowStyle Hidden -PassThru
  Wait-ForHttp "http://127.0.0.1:5173" $clientProcess "React/Vite"
  Stop-Tree $clientProcess.Id
  $clientProcess = $null

  Write-Step "5" "Backend server + API smoke test"
  $serverProcess = Start-Process -FilePath "npm.cmd" -WorkingDirectory $ServerDir -ArgumentList @("start") -WindowStyle Hidden -PassThru
  Wait-ForHttp "http://127.0.0.1:5000/api/health" $serverProcess "Express backend"

  $health = Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/health" -Method Get -TimeoutSec 5
  if ($health.status -ne "ok") {
    throw "Health endpoint did not return status=ok."
  }

  Write-Host "-> /api/health JSON check passed." -ForegroundColor Green
  Stop-Tree $serverProcess.Id
  $serverProcess = $null

  Write-Step "6" "Final Git validation"
  Run-Checked "Git diff check" "git" @("diff", "--check")
  Run-Checked "Git status" "git" @("status", "--short")
  Run-Checked "Git diff summary" "git" @("diff", "--stat")

  if ($SkipCommit) {
    Write-Host ""
    Write-Host "VALIDATION PASSED. Commit intentionally skipped." -ForegroundColor Green
    exit 0
  }

  if ([string]::IsNullOrWhiteSpace($CommitMessage)) {
    throw "CommitMessage is required unless -SkipCommit is used."
  }

  Write-Step "7" "Git checkpoint commit"
  Run-Checked "Git add" "git" @("add", "--all")
  & git diff --cached --quiet
  if ($LASTEXITCODE -eq 0) {
    Write-Host "No staged changes. Nothing to commit." -ForegroundColor Yellow
    exit 0
  }

  Run-Checked "Git commit" "git" @("commit", "-m", $CommitMessage)
  Run-Checked "Final clean-status check" "git" @("status", "--short")

  Write-Host ""
  Write-Host "CHECKPOINT PASSED AND COMMITTED SUCCESSFULLY." -ForegroundColor Green
}
finally {
  if ($null -ne $clientProcess) { Stop-Tree $clientProcess.Id }
  if ($null -ne $serverProcess) { Stop-Tree $serverProcess.Id }
}
