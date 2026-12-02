#requires -Version 5.1
<#
  Erzeugt einen bereinigten Repository-Stand und die passenden Release-Dateien:

    github-upload\   -> Website, Desktop, Android, Workflows, Docs und Downloads
    release-upload\  -> Installationsdateien + README.md fuer ein GitHub Release

  Linux-Pakete > 100 MB werden in github-upload/downloads mit Git LFS verfolgt
  und zugleich in release-upload fuer GitHub Releases bereitgestellt.

  Usage:
    powershell -ExecutionPolicy Bypass -File .\build-github-upload.ps1
#>
param(
  [string]$OutDir = (Join-Path (Split-Path $PSScriptRoot -Parent) 'github-upload'),
  [string]$ReleaseDir = (Join-Path (Split-Path $PSScriptRoot -Parent) 'release-upload')
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$desktopDir = $PSScriptRoot
$installer = Join-Path $root 'dist\installer.exe'
$version = (Get-Content (Join-Path $desktopDir 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
if (-not $version) {
  throw 'Version konnte nicht aus desktop\package.json gelesen werden.'
}

if (-not (Test-Path $installer)) {
  throw "Fehlt: $installer. Zuerst desktop\build-installer.ps1 ausfuehren."
}

function Reset-Directory {
  param([string]$Path)
  if (Test-Path $Path) { Remove-Item $Path -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $Path | Out-Null
}

function Copy-Required {
  param([string]$Source, [string]$Target)
  if (-not (Test-Path $Source)) { throw "Fehlt: $Source" }
  Copy-Item -LiteralPath $Source -Destination $Target -Recurse -Force
}

Write-Host '== GitHub-Ordner bauen ==' -ForegroundColor Cyan
Write-Host "Version:             $version"
Write-Host "Repository-Paket:   $OutDir (Quelle + Apps + LFS-Downloads)"
Write-Host "Release-Dateien:     $ReleaseDir"

# ---------------------------------------------------------------------------
# 1. Optionaler Quellcode-Ordner
# ---------------------------------------------------------------------------
Reset-Directory -Path $OutDir

$rootFiles = @(
  'index.html', '404.html', 'about.html', 'feedback.html', 'imprint.html',
  'privacy.html', 'tools.html', 'manifest.json', 'robots.txt', 'sitemap.xml',
  'README.md', 'GITHUB-SETUP.md', 'LICENSE', '.gitignore', '.gitattributes'
)
foreach ($file in $rootFiles) {
  $source = Join-Path $root $file
  if (Test-Path $source) { Copy-Item -LiteralPath $source -Destination $OutDir -Force }
}

foreach ($dir in 'api', 'css', 'data', 'img', 'js', 'lang', 'tools', '.github') {
  $source = Join-Path $root $dir
  if (Test-Path $source) { Copy-Required -Source $source -Target (Join-Path $OutDir $dir) }
}

& robocopy $desktopDir (Join-Path $OutDir 'desktop') /E /XD '__pycache__' 'node_modules' '.git' /XF '*.pyc' '*.log' /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy fehlgeschlagen (Exitcode $LASTEXITCODE)." }

# Android source only; exclude local Gradle output, caches and already-built APKs.
& robocopy (Join-Path $root 'android') (Join-Path $OutDir 'android') /E /XD 'build' '.gradle' 'node_modules' '.git' /XF '*.apk' '*.log' '*.pyc' /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Android-robocopy fehlgeschlagen (Exitcode $LASTEXITCODE)." }

# Curated downloads for main: small packages are normal Git files; Linux assets
# are tracked by the LFS rules in .gitattributes.
$downloadsOut = Join-Path $OutDir 'downloads'
$downloadsIn = Join-Path $root 'downloads'
if (-not (Test-Path $downloadsIn)) { throw "Fehlt: $downloadsIn. Zuerst Android/Windows Downloads bereitstellen." }
Copy-Required -Source $downloadsIn -Target $downloadsOut

$linuxDir = Join-Path $root 'dist-linux'
if (Test-Path $linuxDir) {
  foreach ($pattern in '*.deb', '*.tar.gz', '*.AppImage') {
    Get-ChildItem $linuxDir -Filter $pattern -File -ErrorAction SilentlyContinue |
      ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $downloadsOut -Force }
  }
}

# One combined checksum list for every main-branch distribution file.
$sumFiles = Get-ChildItem $downloadsOut -File |
  Where-Object { $_.Name -notin @('README.md', 'SHA256SUMS.txt') } |
  Sort-Object Name
$sumLines = foreach ($file in $sumFiles) {
  $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  "$hash  $($file.Name)"
}
[System.IO.File]::WriteAllText(
  (Join-Path $downloadsOut 'SHA256SUMS.txt'),
  (($sumLines -join "`n") + "`n"),
  (New-Object System.Text.UTF8Encoding($false))
)

$tooLarge = Get-ChildItem $OutDir -Recurse -File |
  Where-Object {
    $_.Length -ge 100MB -and
    $_.FullName -notmatch '[\\/]downloads[\\/].+\.(deb|tar\.gz|AppImage)$'
  }
if ($tooLarge) {
  $names = ($tooLarge | ForEach-Object { $_.FullName }) -join "`n"
  throw "Diese Dateien sind zu gross fuer das GitHub-Repository und nicht als LFS-Downloads konfiguriert:`n$names"
}
$warnLarge = Get-ChildItem $OutDir -Recurse -File | Where-Object { $_.Length -ge 50MB }
if ($warnLarge) {
  Write-Host ('Git-LFS-Dateien (>50 MB): ' + (($warnLarge | ForEach-Object Name) -join ', ')) -ForegroundColor DarkYellow
}

# ---------------------------------------------------------------------------
# 2. Release-Ordner: nur Installationsdateien + README.md
# ---------------------------------------------------------------------------
Write-Host ''
Write-Host '== Release-Ordner bauen ==' -ForegroundColor Cyan
Reset-Directory -Path $ReleaseDir
Copy-Item -LiteralPath $installer -Destination $ReleaseDir -Force

$androidApk = Get-ChildItem $downloadsIn -Filter 'PS334-Tools-Android-*.apk' -File -ErrorAction SilentlyContinue |
  Select-Object -First 1
if ($androidApk) { Copy-Item -LiteralPath $androidApk.FullName -Destination $ReleaseDir -Force }

$linuxCount = 0
if (Test-Path $linuxDir) {
  foreach ($pattern in '*.deb', '*.tar.gz', '*.AppImage') {
    foreach ($file in Get-ChildItem $linuxDir -Filter $pattern -File -ErrorAction SilentlyContinue) {
      Copy-Item -LiteralPath $file.FullName -Destination $ReleaseDir -Force
      $linuxCount += 1
    }
  }
}
if ($linuxCount -eq 0) {
  Write-Warning 'dist-linux\ fehlt oder ist leer. Es wird nur der Windows-Installer in release-upload\ gelegt.'
}

# Dateitabelle fuer die README.md aus den tatsaechlich vorhandenen Dateien bauen.
$rows = New-Object System.Collections.Generic.List[string]
$rows.Add('| Betriebssystem | Datei | Installation |')
$rows.Add('| --- | --- | --- |')
foreach ($file in Get-ChildItem $ReleaseDir -File | Sort-Object Name) {
  $name = $file.Name
  if ($name -eq 'installer.exe') {
    $os = 'Windows 10/11 (64-Bit)'
    $how = 'Doppelklick, Anweisungen folgen'
  } elseif ($name -match 'Android-.*\.apk$') {
    $os = 'Android 6.0+'
    $how = 'APK herunterladen, auf dem Gerät öffnen'
  } elseif ($name -match '-amd64\.deb$') {
    $os = 'Linux x64 (Debian/Ubuntu)'
    $how = "``sudo apt install ./$name``"
  } elseif ($name -match '-arm64\.deb$') {
    $os = 'Linux arm64 (Debian/Ubuntu)'
    $how = "``sudo apt install ./$name``"
  } elseif ($name -match '-linux-x64\.tar\.gz$') {
    $os = 'Linux x64 (ohne Paketmanager)'
    $how = "``tar -xzf $name``, dann ``./PS334\ Tools/ps334-tools``"
  } elseif ($name -match '-linux-arm64\.tar\.gz$') {
    $os = 'Linux arm64 (ohne Paketmanager)'
    $how = "``tar -xzf $name``, dann ``./PS334\ Tools/ps334-tools``"
  } elseif ($name -match '\.AppImage$') {
    $os = 'Linux (AppImage)'
    $how = "``chmod +x $name``, dann ``./$name``"
  } else {
    continue
  }
  $rows.Add("| $os | ``$name`` | $how |")
}

# Pruefsummen ueber alle Installationsdateien (README.md ausgenommen).
$releaseFiles = Get-ChildItem $ReleaseDir -File |
  Where-Object { $_.Name -ne 'README.md' } |
  Sort-Object Name
$checksumLines = foreach ($file in $releaseFiles) {
  $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  "$hash  $($file.Name)"
}
$checksums = ($checksumLines -join "`n")

$templatePath = Join-Path $desktopDir 'release-readme-template.md'
if (-not (Test-Path $templatePath)) { throw "Fehlt: $templatePath" }
$readme = Get-Content -LiteralPath $templatePath -Raw -Encoding UTF8
$readme = $readme.Replace('{{VERSION}}', [string]$version)
$readme = $readme.Replace('{{FILES}}', ($rows -join "`n"))
$readme = $readme.Replace('{{CHECKSUMS}}', $checksums)
$readme = $readme.Replace('{{GENERATED}}', (Get-Date -Format 'yyyy-MM-dd HH:mm'))
[System.IO.File]::WriteAllText(
  (Join-Path $ReleaseDir 'README.md'),
  $readme,
  (New-Object System.Text.UTF8Encoding($false))
)
[System.IO.File]::WriteAllText(
  (Join-Path $ReleaseDir 'SHA256SUMS.txt'),
  (($checksumLines -join "`n") + "`n"),
  (New-Object System.Text.UTF8Encoding($false))
)

$repoSize = (Get-ChildItem $OutDir -Recurse -File | Measure-Object Length -Sum).Sum
$releaseSize = (Get-ChildItem $ReleaseDir -Recurse -File | Measure-Object Length -Sum).Sum

Write-Host ''
Write-Host 'Fertig.' -ForegroundColor Green
Write-Host ("Repository-Paket: {0} ({1:N1} MB, {2} Dateien)" -f $OutDir, ($repoSize / 1MB), (Get-ChildItem $OutDir -Recurse -File).Count)
Write-Host ("Release-Paket:    {0} ({1:N1} MB, {2} Dateien)" -f $ReleaseDir, ($releaseSize / 1MB), (Get-ChildItem $ReleaseDir -Recurse -File).Count)
Write-Host ''
Write-Host 'Naechste Schritte:' -ForegroundColor Yellow
Write-Host '  1. github-upload\ mit Git/Git LFS nach main pushen.'
Write-Host "  2. Release v$version erstellen (oder Tag pushen und Actions bauen lassen)."
Write-Host '  3. Details: GITHUB-SETUP.md'
