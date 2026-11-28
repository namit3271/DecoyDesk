$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$stageRoot = Join-Path $root ('.release-staging-' + $timestamp)
$packageRoot = Join-Path $stageRoot 'DecoyDesk-Source-Submission'
$zipPath = Join-Path $root ('DecoyDesk-Source-Submission-' + $timestamp + '.zip')

New-Item -ItemType Directory -Path $packageRoot -Force | Out-Null

$excludedDirectories = @(
  '.git',
  'node_modules',
  'dist',
  '.audit-temp',
  'logs',
  '.e2e-user-data',
  'e2e-artifacts'
)
$excludedFiles = @(
  '.env',
  '.env.local',
  '.env.development',
  '.env.production',
  '.env.test',
  '.env.development.local',
  '.env.production.local',
  '.env.test.local',
  '*.db',
  '*.db-shm',
  '*.db-wal',
  '*.sqlite',
  '*.sqlite-shm',
  '*.sqlite-wal'
)

$sourceDirectories = @('client', 'server', 'electron', 'database', 'docs', 'tools')
foreach ($directory in $sourceDirectories) {
  $sourcePath = Join-Path $root $directory
  if (-not (Test-Path $sourcePath -PathType Container)) {
    throw "Required source directory is missing: $directory"
  }

  $destinationPath = Join-Path $packageRoot $directory
  New-Item -ItemType Directory -Path $destinationPath -Force | Out-Null
  $arguments = @(
    $sourcePath,
    $destinationPath,
    '/E',
    '/NFL',
    '/NDL',
    '/NJH',
    '/NJS',
    '/NP',
    '/R:1',
    '/W:1',
    '/XD'
  ) + $excludedDirectories + @('/XF') + $excludedFiles

  & robocopy @arguments | Out-Null
  if ($LASTEXITCODE -gt 7) {
    throw "Failed to stage $directory (robocopy exit code $LASTEXITCODE)"
  }
}

$rootFiles = @(
  'README.md',
  '.gitignore',
  '.prettierrc.json',
  '.prettierignore'
)
foreach ($file in $rootFiles) {
  $sourcePath = Join-Path $root $file
  if (Test-Path $sourcePath -PathType Leaf) {
    Copy-Item -LiteralPath $sourcePath -Destination $packageRoot
  }
}

# Compress-Archive skips hidden files on Windows PowerShell; ZipFile includes
# the required .gitignore and .env.example templates while preserving exclusions.
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
  $packageRoot,
  $zipPath,
  [System.IO.Compression.CompressionLevel]::Optimal,
  $false
)
$archive = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
  # ZipFile uses platform path separators in entry names; normalize for
  # portable validation and stable README references.
  $entries = @($archive.Entries | ForEach-Object { $_.FullName.Replace('\', '/') })
  $forbidden = $entries | Where-Object {
    $_ -match '(^|/)(node_modules|\.git|\.audit-temp|\.e2e-user-data|e2e-artifacts|dist|logs)/' -or
    (($_ -match '(^|/)\.env(\.[^/]+)?$') -and ($_ -notmatch '(^|/)\.env\.example$')) -or
    $_ -match '\.(db|db-shm|db-wal|sqlite|sqlite-shm|sqlite-wal)$'
  }
  if ($forbidden.Count -gt 0) {
    throw ('Submission archive contains excluded files: ' + ($forbidden -join ', '))
  }
  if (-not ($entries -contains 'server/.env.example')) {
    throw 'Submission archive is missing server/.env.example'
  }
  if (-not ($entries -contains 'database/schema.sql')) {
    throw 'Submission archive is missing database/schema.sql'
  }
} finally {
  $archive.Dispose()
}

Write-Host "SUBMISSION_PACKAGE=PASS"
Write-Host "PACKAGE_PATH=$zipPath"
Write-Host "STAGING_PATH=$stageRoot"
Write-Host "ARCHIVE_ENTRIES=$($entries.Count)"
Write-Host 'Excluded: secrets, SQLite databases, node_modules, dist builds, logs, E2E profiles and scratch databases.'
