#requires -Version 5.1
<#
  Wird vom Installer nach dem Kopieren der App-Dateien ausgefuehrt.
  Laedt die offizielle Electron-Runtime, entpackt sie nach {app}, benennt
  electron.exe in "PS334 Tools.exe" um und setzt Icon + Versionsinfos.
  Ohne Internet ist die Installation nicht moeglich (der Installer selbst
  bleibt dadurch aber klein genug fuer GitHub).
#>
param(
  [Parameter(Mandatory = $true)][string]$AppDir,
  [Parameter(Mandatory = $true)][string]$HelperDir,
  [string]$AppVersion = '1.0.0',
  [string]$ElectronVersion = '33.4.11',
  [string]$ElectronHash = '',
  [string]$ProductName = 'PS334 Tools'
)

$ErrorActionPreference = 'Stop'
$logFile = Join-Path $env:TEMP 'ps334-bootstrap.log'

function Log {
  param([string]$Message)
  $line = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  Write-Host $line
  Add-Content -Path $logFile -Value $line -ErrorAction SilentlyContinue
}

try {
  Log 'Installing PS334 Tools runtime...'

  if (-not (Test-Path (Join-Path $AppDir 'resources\app\main.js'))) {
    throw 'App files are missing in the install directory.'
  }

  $zipUrl = "https://github.com/electron/electron/releases/download/v$ElectronVersion/electron-v$ElectronVersion-win32-x64.zip"
  $zip = Join-Path $env:TEMP "ps334-electron-$ElectronVersion.zip"
  $expected = $ElectronHash.ToLowerInvariant()

  $zipValid = $false
  if (Test-Path $zip) {
    if (-not $expected) {
      $zipValid = $true
    } else {
      $zipValid = ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant() -eq $expected)
    }
    if (-not $zipValid) { Remove-Item $zip -Force -ErrorAction SilentlyContinue }
  }

  if (-not $zipValid) {
    Log "Downloading Electron $ElectronVersion (about 110 MB)..."
    Log $zipUrl
    $curl = Join-Path $env:WINDIR 'System32\curl.exe'
    if (Test-Path $curl) {
      & $curl -f -L --retry 3 --connect-timeout 30 -o $zip $zipUrl
      if ($LASTEXITCODE -ne 0) { throw "Download failed (curl exit $LASTEXITCODE)." }
    } else {
      $ProgressPreference = 'SilentlyContinue'
      Invoke-WebRequest -Uri $zipUrl -OutFile $zip -UseBasicParsing -TimeoutSec 900
    }
  } else {
    Log 'Using already cached Electron archive.'
  }

  if (-not (Test-Path $zip)) { throw 'Electron archive was not downloaded.' }

  if ($expected) {
    $actual = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actual -ne $expected) {
      Remove-Item $zip -Force -ErrorAction SilentlyContinue
      throw "Electron archive checksum mismatch. Expected $expected, got $actual."
    }
  }
  Log 'Checksum OK.'

  $runtime = Join-Path $env:TEMP "ps334-electron-runtime-$ElectronVersion"
  if (Test-Path $runtime) { Remove-Item $runtime -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $runtime | Out-Null

  Log 'Extracting Electron...'
  & tar -xf $zip -C $runtime
  if ($LASTEXITCODE -ne 0) { throw ' extracting Electron failed.' }
  $sourceExe = Join-Path $runtime 'electron.exe'
  if (-not (Test-Path $sourceExe)) { throw 'electron.exe not found in the downloaded runtime.' }

  # Die mitgelieferte App liegt bereits unter resources\app. Alles andere aus
  # dem Electron-Paket direkt nach {app} legen; resources unveraendert lassen.
  Get-ChildItem -LiteralPath $runtime -Force |
    Where-Object { $_.Name -ne 'resources' } |
    ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $AppDir -Recurse -Force }

  $targetExe = Join-Path $AppDir "$ProductName.exe"
  Move-Item -LiteralPath (Join-Path $AppDir 'electron.exe') -Destination $targetExe -Force
  if (-not (Test-Path $targetExe)) { throw 'Could not create the application executable.' }

  $rcedit = Join-Path $HelperDir 'rcedit-x64.exe'
  $icon = Join-Path $AppDir 'resources\app\assets\icon.ico'
  if (Test-Path $rcedit) {
    Log 'Setting icon and version information...'
    $fileVersion = "$AppVersion.0"
    & $rcedit $targetExe `
      --set-icon $icon `
      --set-file-version $fileVersion `
      --set-product-version $fileVersion `
      --set-version-string 'ProductName' $ProductName `
      --set-version-string 'FileDescription' 'PS334 Tools - local browser tools for Windows' `
      --set-version-string 'CompanyName' 'Pfandsammler 334' `
      --set-version-string 'LegalCopyright' 'Copyright (c) 2026 Pfandsammler 334' `
      --set-version-string 'OriginalFilename' "$ProductName.exe" `
      --set-version-string 'InternalName' $ProductName
    if ($LASTEXITCODE -ne 0) { throw 'rcedit failed while setting executable metadata.' }
  }

  Remove-Item $runtime -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item $zip -Force -ErrorAction SilentlyContinue
  Log 'Runtime installed successfully.'
  exit 0
}
catch {
  Log "ERROR: $($_.Exception.Message)"
  exit 1
}
