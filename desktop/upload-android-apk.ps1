#requires -Version 5.1
<#
  Publishes the Windows installer and Android APK in main/downloads, refreshes
  the legacy root installer.exe, and lists Linux Release downloads from main.
  Android source and bundled HTML are not uploaded.

  Usage:
    powershell -ExecutionPolicy Bypass -File .\upload-android-apk.ps1
#>

$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$repo = 'pfandsammler334/pfandtools.app'
$version = (Get-Content (Join-Path $PSScriptRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
if (-not $version) { throw 'Version konnte nicht aus desktop\package.json gelesen werden.' }

$apk = Join-Path $root "android\app\build\outputs\apk\debug\app-debug.apk"
if (-not (Test-Path $apk)) {
  throw "APK fehlt: $apk. Zuerst desktop\build-android.ps1 ausfuehren."
}
$installer = Join-Path $root 'dist\installer.exe'
if (-not (Test-Path $installer)) {
  throw "Windows-Installer fehlt: $installer. Zuerst desktop\build-installer.ps1 ausfuehren."
}

$ghCommand = Get-Command gh -ErrorAction SilentlyContinue
if ($ghCommand) {
  $gh = $ghCommand.Source
} elseif (Test-Path "$env:ProgramFiles\GitHub CLI\gh.exe") {
  $gh = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'
} else {
  throw 'GitHub CLI fehlt. Installation: winget install --id GitHub.cli -e'
}

& $gh auth status --hostname github.com *> $null
if ($LASTEXITCODE -ne 0) { throw 'Bitte zuerst mit gh auth login bei GitHub anmelden.' }

$downloadDir = Join-Path $root 'downloads'
New-Item -ItemType Directory -Force -Path $downloadDir | Out-Null
$apkName = "PS334-Tools-Android-v$version.apk"
$windowsName = "PS334-Tools-$version-Windows-Setup.exe"
$readmeName = 'README.md'
$publishedApk = Join-Path $downloadDir $apkName
$publishedWindows = Join-Path $downloadDir $windowsName
Copy-Item -LiteralPath $apk -Destination $publishedApk -Force
Copy-Item -LiteralPath $installer -Destination $publishedWindows -Force

$sha256 = (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLowerInvariant()
$windowsSha256 = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant()
$linuxRelease = "https://github.com/$repo/releases/download/v$version"
$mainDownloadBase = "https://media.githubusercontent.com/media/$repo/main/downloads"
$linuxNames = @(
  "PS334-Tools-$version-amd64.deb",
  "PS334-Tools-$version-arm64.deb",
  "PS334-Tools-$version-linux-x64.tar.gz",
  "PS334-Tools-$version-linux-arm64.tar.gz"
)
$linuxDir = Join-Path $root 'dist-linux'
$linuxFiles = @()
if (Test-Path $linuxDir) {
  foreach ($name in $linuxNames) {
    $source = Join-Path $linuxDir $name
    if (Test-Path $source) {
      $target = Join-Path $downloadDir $name
      Copy-Item -LiteralPath $source -Destination $target -Force
      $linuxFiles += Get-Item -LiteralPath $target
    }
  }
}
$linuxRows = foreach ($name in $linuxNames) {
  "| ``$name`` | [Download]($mainDownloadBase/$name) | [Release]($linuxRelease/$name) |"
}
$checksumLines = @("$windowsSha256  $windowsName", "$sha256  $apkName")
$checksumLines += foreach ($file in $linuxFiles) {
  "$((Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant())  $($file.Name)"
}
$sumsPath = Join-Path $downloadDir 'SHA256SUMS.txt'
[System.IO.File]::WriteAllText(
  $sumsPath,
  (($checksumLines -join "`n") + "`n"),
  (New-Object System.Text.UTF8Encoding($false))
)
$readme = @"
# PS334 Tools $version – Downloads

Alle Installationsdateien sind im `main`-Branch und als GitHub-Release-Assets
verfügbar. Die Linux-Pakete verwenden Git LFS, weil sie größer als 100 MB sind.

## Windows

[Windows-Installer herunterladen](./$windowsName)

## Android

[Android-APK herunterladen](./$apkName)

Die App enthält alle 19 Tools lokal und funktioniert dafür offline. Feedback,
Discord-Webhooks und externe Links benötigen Internet. Android 6.0 oder neuer.
Außerhalb des Play Stores installiert Android die APK ggf. erst, nachdem
**Unbekannte Apps installieren** für Browser/Dateimanager erlaubt wurde.
Beim Start prüft sie höchstens einmal täglich auf eine neuere GitHub-Version
und fragt vor dem Download. Die Installation muss anschließend in Android
bestätigt werden; sie wird nicht still installiert.
Beim Start prüft sie höchstens einmal täglich auf eine neuere GitHub-Version
und fragt vor dem Download. Die Installation muss anschließend in Android
bestätigt werden; sie wird nicht still installiert.

## Linux (x64 und arm64)

| Paket | `main` (Git LFS) | Release |
| --- | --- | --- |
$($linuxRows -join "`n")

Die Linux-Pakete liegen sowohl in diesem Ordner als LFS-Dateien als auch im
[GitHub Release](https://github.com/$repo/releases/tag/v$version).

## SHA256

Die Prüfsummen stehen zusätzlich in [SHA256SUMS.txt](./SHA256SUMS.txt).

``````
$($checksumLines -join "`n")
``````
"@
[System.IO.File]::WriteAllText(
  (Join-Path $downloadDir $readmeName),
  $readme,
  (New-Object System.Text.UTF8Encoding($false))
)

function Publish-RepositoryFile {
  param([string]$LocalPath, [string]$RepositoryPath, [string]$Message)

  $endpoint = "repos/$repo/contents/$RepositoryPath"
  $oldPreference = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $existing = & $gh api $endpoint --jq '.sha' 2>$null
  $existingExitCode = $LASTEXITCODE
  $ErrorActionPreference = $oldPreference

  $payload = @{
    message = $Message
    content = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($LocalPath))
    branch = 'main'
  }
  if ($existingExitCode -eq 0 -and $existing) { $payload.sha = ($existing | Out-String).Trim() }

  $jsonPath = Join-Path $env:TEMP ("ps334-gh-upload-" + [guid]::NewGuid().ToString('N') + '.json')
  [System.IO.File]::WriteAllText(
    $jsonPath,
    ($payload | ConvertTo-Json -Compress),
    (New-Object System.Text.UTF8Encoding($false))
  )
  try {
    & $gh api --method PUT $endpoint --input $jsonPath
    if ($LASTEXITCODE -ne 0) { throw "GitHub-Upload fehlgeschlagen: $RepositoryPath" }
  } finally {
    Remove-Item -LiteralPath $jsonPath -Force -ErrorAction SilentlyContinue
  }
}

Publish-RepositoryFile -LocalPath $publishedWindows -RepositoryPath "downloads/$windowsName" -Message "Add Windows installer v$version"
Publish-RepositoryFile -LocalPath $publishedApk -RepositoryPath "downloads/$apkName" -Message "Add Android APK v$version"
Publish-RepositoryFile -LocalPath (Join-Path $downloadDir $readmeName) -RepositoryPath 'downloads/README.md' -Message 'List all PS334 Tools distribution downloads'
Publish-RepositoryFile -LocalPath $sumsPath -RepositoryPath 'downloads/SHA256SUMS.txt' -Message 'Add checksums for all distribution downloads'
Publish-RepositoryFile -LocalPath $installer -RepositoryPath 'installer.exe' -Message "Update Windows installer to v$version"

Write-Host ''
Write-Host "Downloads in main: https://github.com/$repo/tree/main/downloads" -ForegroundColor Green
Write-Host "Android SHA256: $sha256"
Write-Host "Windows SHA256: $windowsSha256"
Write-Host 'main/downloads enthaelt Windows, Android und Linux (Git LFS); die Releases enthalten dieselben Pakete.'
