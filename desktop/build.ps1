#requires -Version 5.1
<#
  Builds the portable Windows version of PS334 Tools.

  Usage:
    powershell -ExecutionPolicy Bypass -File .\build.ps1
    powershell -ExecutionPolicy Bypass -File .\build.ps1 -OutDir C:\path\to\output

  Requirements: Node.js 18+ and internet access for the first build
  (Electron + rcedit are downloaded once into %TEMP%).

  The script deliberately uses a manual packaging step instead of
  electron-packager: it copies the extracted Electron runtime, drops the app
  into resources\app and sets the icon/version with rcedit. This is fast,
  transparent and works even when npm blocks Electron's postinstall script.
#>
param(
  [string]$OutDir = (Join-Path (Split-Path $PSScriptRoot -Parent) 'dist'),
  [string]$AppVersion = '',
  [string]$ElectronVersion = '33.4.11',
  [switch]$SkipZip
)

$ErrorActionPreference = 'Stop'
$desktopDir = $PSScriptRoot
$siteDir = Split-Path $desktopDir -Parent
$toolsDir = Join-Path $env:TEMP 'ps334-build-tools'
$stageDir = Join-Path $env:TEMP 'ps334-app-stage'
$productName = 'PS334 Tools'

if (-not $AppVersion) {
  $AppVersion = (Get-Content (Join-Path $desktopDir 'package.json') -Raw | ConvertFrom-Json).version
}
if (-not $AppVersion) { throw 'AppVersion konnte nicht aus package.json gelesen werden.' }

Write-Host '== PS334 Tools build ==' -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw 'Node.js is required: https://nodejs.org/'
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  throw 'npm is required: https://nodejs.org/'
}

function Extract-ElectronBinary {
  param([string]$ElectronDir)

  $exe = Join-Path $ElectronDir 'dist\electron.exe'
  if (Test-Path $exe) { return $exe }

  Write-Host 'Electron binary was not extracted by npm; extracting from cache...' -ForegroundColor Yellow
  $installer = Join-Path $ElectronDir 'install.js'
  if (Test-Path $installer) { & node $installer 2>$null }
  if (Test-Path $exe) { return $exe }

  $cacheRoot = Join-Path $env:LOCALAPPDATA 'electron\Cache'
  $zip = Get-ChildItem $cacheRoot -Recurse -Filter "electron-v$ElectronVersion-win32-x64.zip" -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $zip) {
    # Trigger the download without relying on npm's postinstall approval.
    Push-Location (Split-Path $ElectronDir -Parent)
    try { & node (Join-Path $ElectronDir 'install.js') } finally { Pop-Location }
    $zip = Get-ChildItem $cacheRoot -Recurse -Filter "electron-v$ElectronVersion-win32-x64.zip" -ErrorAction SilentlyContinue |
      Sort-Object LastWriteTime -Descending | Select-Object -First 1
  }
  if (-not $zip) {
    throw "Electron $ElectronVersion could not be downloaded. Check your internet connection/proxy."
  }

  Write-Host "Extracting $($zip.FullName)" -ForegroundColor Yellow
  New-Item -ItemType Directory -Force -Path (Join-Path $ElectronDir 'dist') | Out-Null
  # tar.exe ships with Windows 10+ and extracts the official Electron ZIP reliably.
  tar -xf $zip.FullName -C (Join-Path $ElectronDir 'dist')
  Set-Content -NoNewline -Path (Join-Path $ElectronDir 'path.txt') -Value 'electron.exe'
  if (-not (Test-Path $exe)) { throw 'Electron extraction failed.' }
  return $exe
}

function Ensure-Toolchain {
  $electronDir = Join-Path $toolsDir 'node_modules\electron'
  $rcedit = Join-Path $toolsDir 'node_modules\rcedit\bin\rcedit-x64.exe'
  if ((Test-Path (Join-Path $electronDir 'dist\electron.exe')) -and (Test-Path $rcedit)) { return }

  Write-Host "Installing build toolchain in $toolsDir (first run only)..." -ForegroundColor Yellow
  New-Item -ItemType Directory -Force -Path $toolsDir | Out-Null
  $pkg = Join-Path $toolsDir 'package.json'
  @"
{
  "name": "ps334-build-tools",
  "version": "1.0.0",
  "private": true,
  "devDependencies": {
    "electron": "$ElectronVersion",
    "rcedit": "^4.0.1"
  }
}
"@ | Set-Content -Path $pkg -Encoding UTF8

  Push-Location $toolsDir
  try {
    & npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'npm install failed' }
  } finally {
    Pop-Location
  }

  $electronDir = Join-Path $toolsDir 'node_modules\electron'
  Extract-ElectronBinary -ElectronDir $electronDir | Out-Null
}

Ensure-Toolchain

$electronDir = Join-Path $toolsDir 'node_modules\electron'
$rcedit = Join-Path $toolsDir 'node_modules\rcedit\bin\rcedit-x64.exe'
$electronExe = Extract-ElectronBinary -ElectronDir $electronDir

Write-Host "Staging app in $stageDir ..." -ForegroundColor Yellow
if (Test-Path $stageDir) { Remove-Item $stageDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $stageDir | Out-Null

# Desktop shell files
foreach ($file in 'main.js', 'server.js', 'preload.js', 'updater.js', 'update-utils.js', 'reports.html', 'package.json') {
  Copy-Item (Join-Path $desktopDir $file) (Join-Path $stageDir $file) -Force
}
Copy-Item (Join-Path $desktopDir 'assets') (Join-Path $stageDir 'assets') -Recurse -Force

# Website files (served locally by the app)
$siteFiles = 'index.html', '404.html', 'about.html', 'feedback.html', 'imprint.html', 'privacy.html',
  'tools.html', 'manifest.json', 'robots.txt', 'sitemap.xml', 'README.md'
$siteDirs = 'css', 'data', 'img', 'js', 'lang', 'tools'
$stageSite = Join-Path $stageDir 'site'
New-Item -ItemType Directory -Force -Path $stageSite | Out-Null
foreach ($file in $siteFiles) {
  $src = Join-Path $siteDir $file
  if (Test-Path $src) { Copy-Item $src (Join-Path $stageSite $file) -Force }
}
foreach ($dir in $siteDirs) {
  $src = Join-Path $siteDir $dir
  if (Test-Path $src) { Copy-Item $src (Join-Path $stageSite $dir) -Recurse -Force }
}

# Update app version in the staged package.json
$stagedPackage = Join-Path $stageDir 'package.json'
$json = Get-Content $stagedPackage -Raw | ConvertFrom-Json
$json.version = $AppVersion
$json | ConvertTo-Json -Depth 10 | Set-Content -Path $stagedPackage -Encoding UTF8

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$outDirFull = (Resolve-Path $OutDir).Path
$packageDir = Join-Path $outDirFull "$productName-win32-x64"

Write-Host "Packaging $productName $AppVersion ..." -ForegroundColor Yellow
if (Test-Path $packageDir) { Remove-Item $packageDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $packageDir | Out-Null

# Copy the Electron runtime and replace the default app with ours.
Copy-Item (Join-Path $electronDir 'dist\*') $packageDir -Recurse -Force
$renamedExe = Join-Path $packageDir "$productName.exe"
Move-Item (Join-Path $packageDir 'electron.exe') $renamedExe -Force

$resources = Join-Path $packageDir 'resources'
Remove-Item (Join-Path $resources 'default_app.asar') -Force -ErrorAction SilentlyContinue
$appDir = Join-Path $resources 'app'
if (Test-Path $appDir) { Remove-Item $appDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $appDir | Out-Null
Copy-Item (Join-Path $stageDir '*') $appDir -Recurse -Force

# Icon + Windows version metadata
$fileVersion = "$AppVersion.0"
& $rcedit $renamedExe `
  --set-icon (Join-Path $desktopDir 'assets\icon.ico') `
  --set-file-version $fileVersion `
  --set-product-version $fileVersion `
  --set-version-string 'ProductName' $productName `
  --set-version-string 'FileDescription' 'PS334 Tools - local browser tools for Windows' `
  --set-version-string 'CompanyName' 'Pfandsammler 334' `
  --set-version-string 'LegalCopyright' 'Copyright (c) 2026 Pfandsammler 334' `
  --set-version-string 'OriginalFilename' "$productName.exe" `
  --set-version-string 'InternalName' $productName
if ($LASTEXITCODE -ne 0) { throw 'rcedit failed' }

if (-not (Test-Path $renamedExe)) { throw "Expected executable not found: $renamedExe" }

if (-not $SkipZip) {
  $zipPath = Join-Path $outDirFull "PS334-Tools-$AppVersion-win32-x64.zip"
  if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
  Write-Host "Creating $zipPath ..." -ForegroundColor Yellow
  Compress-Archive -Path (Join-Path $packageDir '*') -DestinationPath $zipPath -CompressionLevel Optimal
}

Write-Host ''
Write-Host 'Build complete.' -ForegroundColor Green
Write-Host "App: $renamedExe"
if (-not $SkipZip) { Write-Host "ZIP: $(Join-Path $outDirFull "PS334-Tools-$AppVersion-win32-x64.zip")" }
