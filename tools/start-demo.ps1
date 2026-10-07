$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$client = Join-Path $root 'client'
$server = Join-Path $root 'server'

Write-Host '=== DecoyDesk Demo Launcher ===' -ForegroundColor Cyan
Write-Host 'Building the production client...'

Push-Location $client
try {
  & npm run build
  if ($LASTEXITCODE -ne 0) {
    throw 'Client build failed.'
  }
} finally {
  Pop-Location
}

Write-Host 'Starting DecoyDesk backend...' -ForegroundColor Cyan
$backend = Start-Process -FilePath 'node.exe' -ArgumentList 'src\server.js' -WorkingDirectory $server -PassThru -WindowStyle Hidden

try {
  $healthy = $false

  for ($attempt = 1; $attempt -le 30; $attempt++) {
    try {
      $response = Invoke-WebRequest -Uri 'http://127.0.0.1:5000/api/health' -UseBasicParsing -TimeoutSec 2
      if ($response.StatusCode -eq 200) {
        $healthy = $true
        break
      }
    } catch {
      Start-Sleep -Milliseconds 250
    }
  }

  if (-not $healthy) {
    throw 'Backend did not become healthy on port 5000.'
  }

  Write-Host 'Backend is ready. Launching Electron...' -ForegroundColor Green

  $previousUseDist = $env:DECOYDESK_USE_DIST
  $env:DECOYDESK_USE_DIST = 'true'

  try {
    $electronPath = Join-Path $client 'node_modules\.bin\electron.cmd'
    $electronEntry = Join-Path $root 'electron\main.cjs'
    $electron = Start-Process -FilePath $electronPath -ArgumentList $electronEntry -WorkingDirectory $root -Wait -PassThru

    if ($electron.ExitCode -ne 0) {
      throw ('Electron exited with code ' + $electron.ExitCode)
    }
  } finally {
    if ($null -eq $previousUseDist) {
      Remove-Item Env:DECOYDESK_USE_DIST -ErrorAction SilentlyContinue
    } else {
      $env:DECOYDESK_USE_DIST = $previousUseDist
    }
  }
} finally {
  if ($backend -and -not $backend.HasExited) {
    Stop-Process -Id $backend.Id -Force
  }
}

Write-Host 'DecoyDesk demo session ended.' -ForegroundColor Cyan
