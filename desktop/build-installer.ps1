#requires -Version 5.1
<#
  Baut einen kleinen Web-Installer "installer.exe" fuer PS334 Tools.

  Ergebnis: In dist/ liegt NUR installer.exe (< 25 MB, GitHub-tauglich).
  Der Installer enthaelt nur die App-Dateien + Bootstrap. Beim Installieren
  wird die offizielle Electron-Runtime heruntergeladen und geprueft.

  Usage:
    powershell -ExecutionPolicy Bypass -File .\build-installer.ps1
    powershell -ExecutionPolicy Bypass -File .\build-installer.ps1 -AppVersion 1.1.0

  Voraussetzungen: Node.js 18+ fuer das einmalige rcedit-Tool; Internet beim
  ersten Build (Electron-Hash) und bei der Installation (Electron-Runtime).
#>
param(
  [string]$AppVersion = '',
  [string]$OutDir = (Join-Path (Split-Path $PSScriptRoot -Parent) 'dist'),
  [string]$ElectronVersion = '33.4.11'
)

$ErrorActionPreference = 'Stop'
$desktopDir = $PSScriptRoot
$siteDir = Split-Path $desktopDir -Parent

# Single source of truth: desktop/package.json. Pass -AppVersion only to
# override it deliberately.
if (-not $AppVersion) {
  $AppVersion = (Get-Content (Join-Path $desktopDir 'package.json') -Raw | ConvertFrom-Json).version
}
if (-not $AppVersion) { throw 'AppVersion konnte nicht aus package.json gelesen werden.' }
$toolsDir = Join-Path $env:TEMP 'ps334-build-tools'
$payloadDir = Join-Path $env:TEMP 'ps334-installer-payload'
$innoDir = Join-Path $env:TEMP 'ps334-inno'
$innoVersion = '7.1.1'

function Find-Iscc {
  $candidates = @(
    (Join-Path $innoDir 'ISCC.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 7\ISCC.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe'),
    (Join-Path ${env:ProgramFiles} 'Inno Setup 7\ISCC.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 7\ISCC.exe')
  )
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path $candidate)) { return $candidate }
  }
  return $null
}

function Ensure-Inno {
  $iscc = Find-Iscc
  if ($iscc) { return $iscc }

  Write-Host 'Installiere Inno Setup (einmalig)...' -ForegroundColor Yellow
  $setupDir = Join-Path $env:TEMP 'ps334-inno-setup'
  New-Item -ItemType Directory -Force -Path $setupDir | Out-Null
  $setupExe = Join-Path $setupDir "innosetup-$innoVersion.exe"
  if (-not (Test-Path $setupExe)) {
    $url = "https://github.com/jrsoftware/issrc/releases/download/is-7_1_1/innosetup-$innoVersion-x64.exe"
    Write-Host "Download: $url"
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -Uri $url -OutFile $setupExe -UseBasicParsing -TimeoutSec 300
  }

  $installArgs = @(
    '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', '/CURRENTUSER', "/DIR=$innoDir"
  )
  $process = Start-Process -FilePath $setupExe -ArgumentList $installArgs -Wait -PassThru -WindowStyle Hidden
  if ($process.ExitCode -ne 0) {
    throw "Inno Setup Installation fehlgeschlagen (Exitcode $($process.ExitCode))."
  }

  $iscc = Find-Iscc
  if (-not $iscc) { throw 'ISCC.exe wurde nach der Installation nicht gefunden.' }
  return $iscc
}

function Ensure-Rcedit {
  $rcedit = Join-Path $toolsDir 'node_modules\rcedit\bin\rcedit-x64.exe'
  if (Test-Path $rcedit) { return $rcedit }

  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw 'npm/Node.js wird fuer rcedit gebraucht: https://nodejs.org/'
  }

  Write-Host "Installiere rcedit in $toolsDir ..." -ForegroundColor Yellow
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
  } finally { Pop-Location }

  if (-not (Test-Path $rcedit)) { throw "rcedit nicht gefunden: $rcedit" }
  return $rcedit
}

function Get-ElectronHash {
  param([string]$Version)
  $zipName = "electron-v$Version-win32-x64.zip"
  $cacheRoot = Join-Path $env:LOCALAPPDATA 'electron\Cache'
  $cached = Get-ChildItem $cacheRoot -Recurse -Filter $zipName -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($cached) {
    Write-Host "Nutze Electron-Cache: $($cached.FullName)" -ForegroundColor DarkGray
    return (Get-FileHash -LiteralPath $cached.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  }

  $url = "https://github.com/electron/electron/releases/download/v$Version/$zipName"
  $tmp = Join-Path $env:TEMP "ps334-electron-hash-$Version.zip"
  if (-not (Test-Path $tmp)) {
    Write-Host "Lade Electron-ZIP einmalig zum Hashen herunter..." -ForegroundColor Yellow
    Write-Host $url -ForegroundColor DarkGray
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -Uri $url -OutFile $tmp -UseBasicParsing -TimeoutSec 900
  }
  return (Get-FileHash -LiteralPath $tmp -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Stage-Payload {
  param([string]$Dir, [string]$Rcedit)
  Write-Host "Staging App-Payload in $Dir ..." -ForegroundColor Yellow
  if (Test-Path $Dir) { Remove-Item $Dir -Recurse -Force }
  $appDir = Join-Path $Dir 'app'
  $helperDir = Join-Path $Dir 'helper'
  New-Item -ItemType Directory -Force -Path $appDir, $helperDir | Out-Null

  # Desktop shell
  foreach ($file in 'main.js', 'server.js', 'preload.js', 'updater.js', 'update-utils.js', 'reports.html', 'package.json', 'bootstrap-install.ps1') {
    $src = Join-Path $desktopDir $file
    if (-not (Test-Path $src)) { throw "Fehlt: $src" }
    Copy-Item $src (Join-Path $appDir $file) -Force
  }
  Copy-Item (Join-Path $desktopDir 'assets') (Join-Path $appDir 'assets') -Recurse -Force

  # Website files served by the app
  $siteFiles = 'index.html', '404.html', 'about.html', 'feedback.html', 'imprint.html', 'privacy.html',
    'tools.html', 'manifest.json', 'robots.txt', 'sitemap.xml', 'README.md'
  $siteDirs = 'css', 'data', 'img', 'js', 'lang', 'tools'
  $stageSite = Join-Path $appDir 'site'
  New-Item -ItemType Directory -Force -Path $stageSite | Out-Null
  foreach ($file in $siteFiles) {
    $src = Join-Path $siteDir $file
    if (Test-Path $src) { Copy-Item $src (Join-Path $stageSite $file) -Force }
  }
  foreach ($dir in $siteDirs) {
    $src = Join-Path $siteDir $dir
    if (Test-Path $src) { Copy-Item $src (Join-Path $stageSite $dir) -Recurse -Force }
  }

  $stagedPackage = Join-Path $appDir 'package.json'
  $json = Get-Content $stagedPackage -Raw | ConvertFrom-Json
  $json.version = $AppVersion
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($stagedPackage, ($json | ConvertTo-Json -Depth 10), $utf8NoBom)

  Copy-Item $Rcedit (Join-Path $helperDir 'rcedit-x64.exe') -Force
}

Write-Host '== PS334 Tools Web-Installer ==' -ForegroundColor Cyan

$rcedit = Ensure-Rcedit
$electronHash = Get-ElectronHash -Version $ElectronVersion
Write-Host "Electron $ElectronVersion SHA256: $electronHash" -ForegroundColor DarkGray

Stage-Payload -Dir $payloadDir -Rcedit $rcedit

$iscc = Ensure-Inno
$outDirFull = [System.IO.Path]::GetFullPath($OutDir)
New-Item -ItemType Directory -Force -Path $outDirFull | Out-Null

$appVersion4 = "$AppVersion.0"
if ($AppVersion -match '^\d+\.\d+\.\d+\.\d+$') { $appVersion4 = $AppVersion }

Write-Host "Kompiliere Installer nach $outDirFull ..." -ForegroundColor Yellow
$script = Join-Path $desktopDir 'installer.iss'
$args = @(
  "/DAppVersion=$AppVersion",
  "/DAppVersion4=$appVersion4",
  "/DElectronVersion=$ElectronVersion",
  "/DElectronHash=$electronHash",
  "/DOutputName=installer",
  "/DPayloadDir=$payloadDir",
  "/O$outDirFull",
  "/Qp",
  $script
)
& $iscc @args
if ($LASTEXITCODE -ne 0) { throw "ISCC fehlgeschlagen (Exitcode $LASTEXITCODE)." }

$setupExe = Join-Path $outDirFull 'installer.exe'
if (-not (Test-Path $setupExe)) { throw "installer.exe wurde nicht erzeugt: $setupExe" }

# dist/ sauber halten: nur installer.exe uebrig lassen.
Get-ChildItem -Path $outDirFull -Force |
  Where-Object { $_.Name -ne 'installer.exe' } |
  ForEach-Object {
    Write-Host "Entferne: $($_.Name)" -ForegroundColor DarkGray
    Remove-Item $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
  }

$sizeMb = [math]::Round((Get-Item $setupExe).Length / 1MB, 1)
Write-Host ''
Write-Host 'Installer fertig.' -ForegroundColor Green
Write-Host "Datei: $setupExe ($sizeMb MB)"
if ((Get-Item $setupExe).Length -gt 25MB) {
  Write-Warning 'installer.exe ist groesser als 25 MB - fuer GitHub ungeeignet!'
} else {
  Write-Host 'Groesse unter 25 MB - GitHub-Upload OK.' -ForegroundColor Green
}
