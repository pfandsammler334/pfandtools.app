# PS334 Tools für Windows und Linux

Die komplette Pfandsammler-334-Tool-Sammlung als eigenständige Desktop-App.
Kein Browser-Tab, kein Webserver nötig: Die App startet einen lokalen Server auf
`127.0.0.1` (zufälliger Port) und zeigt die Website in einem eigenen Fenster.

Für Windows gibt es die kleine **`installer.exe`**, für Linux **`.deb`** und
**`.tar.gz`** (x64 und arm64) sowie optional ein **AppImage**.

**19 Tools** aus den Bereichen Alltag, Entwicklung, Gaming und Discord – alle
Funktionen der Website sind enthalten. Standardsprache ist **Englisch**, über
das Menü **Language** oder den DE/EN-Schalter in der App lässt sich jederzeit
auf Deutsch umschalten.

## Installieren

### Windows

**`dist\installer.exe`** doppelklicken und dem Assistenten folgen.
In `dist\` liegt bewusst nur diese eine Datei (~2,6 MB, GitHub-tauglich).
Der Installer läuft ohne sichtbares PowerShell-Fenster: Der Electron-Download
erfolgt im Hintergrund, Fortschritt und Fehler zeigt der Installer selbst an.

- Installation **ohne Admin-Rechte** im Benutzerprofil
  (`%LOCALAPPDATA%\Programs\PS334 Tools`)
- Startmenü-Eintrag und optional Desktop-Verknüpfung
- Eintrag unter **Apps & Features** zum sauberen Deinstallieren
- Sprache des Installers: Englisch oder Deutsch
- **Internet bei der Installation erforderlich:** Der Installer lädt die
  offizielle Electron-Runtime (~110 MB) herunter und prüft sie per SHA256.
  Deshalb ist die `installer.exe` selbst so klein.

> `installer.exe` ist nicht signiert. Windows SmartScreen kann beim ersten Start
> „Weitere Informationen → Trotzdem ausführen“ verlangen.

### Linux

Die Linux-Pakete liegen in **`dist-linux\`** (nicht in `dist\`, damit dort
weiterhin nur `installer.exe` liegt):

| Datei | Für |
| --- | --- |
| `PS334-Tools-1.0.0-amd64.deb` | Debian, Ubuntu, Linux Mint, Pop!_OS, Kali (x64) |
| `PS334-Tools-1.0.0-arm64.deb` | Debian/Ubuntu auf ARM64 (z. B. Raspberry Pi) |
| `PS334-Tools-1.0.0-linux-x64.tar.gz` | Alle Distributionen, ohne Installation |
| `PS334-Tools-1.0.0-linux-arm64.tar.gz` | Alle Distributionen auf ARM64 |
| `PS334-Tools-1.0.0-linux-x86_64.AppImage` | Alle Distributionen (nur unter Linux gebaut) |
| `SHA256SUMS.txt` | Prüfsummen aller Pakete (`sha256sum -c SHA256SUMS.txt`) |

**.deb installieren:**

```bash
sudo apt install ./PS334-Tools-1.0.0-amd64.deb
```

Danach startet die App über das Anwendungsmenü („PS334 Tools“) oder mit
`ps334-tools`. Deinstallieren mit `sudo apt remove ps334-tools`.

**.tar.gz entpacken und starten:**

```bash
tar -xzf PS334-Tools-1.0.0-linux-x64.tar.gz
./PS334\ Tools/ps334-tools
```

Falls der Chromium-Sandbox auf älteren Systemen nicht startet:

```bash
./PS334\ Tools/ps334-tools --no-sandbox
```

**AppImage:** AppImage benötigt Linux-Werkzeuge (`mksquashfs`) und kann daher
nicht unter Windows gebaut werden. Auf einem Linux-Rechner:

```bash
cd desktop
bash build-appimage.sh
```

Voraussetzung: Node.js 22 (das Skript lädt `electron-builder` per `npx`
automatisch). Zusätzlich braucht der Rechner `mksquashfs` (auf Debian/Ubuntu:
`sudo apt install squashfs-tools`).

Alternativ baut der GitHub-Actions-Workflow `.github/workflows/linux.yml` beim
manuellen Start x64- und arm64-AppImages.

> Die Linux-Pakete sind nicht signiert. Bei `.deb` fragt `apt` beim lokalen
> Installieren nicht nach einer Signatur; das AppImage muss einmal als
> ausführbar markiert werden (`chmod +x`).

### Portable Variante (nur beim Selbstbauen)

Der Installer-Build hält `dist\` sauber. Wer trotzdem eine portable Version
möchte, baut sie separat; sie landet dann ebenfalls in `dist\`:

```powershell
cd desktop
powershell -ExecutionPolicy Bypass -File .\build.ps1 -SkipZip
```

Ergebnis: `dist\PS334 Tools-win32-x64\PS334 Tools.exe`. Unter
**File → Create Desktop Shortcut** legt die App eine Desktop-Verknüpfung an.

## Funktionen

- **Alle 19 Tools offline**: Passwort-Generator, QR-Code, Einheiten, Farben,
  JSON, Base64, Hash, UUID, Timestamp, Regex, Würfel, Zufallszahlen, Loot,
  Discord-Timestamp/-Embed/-Webhook, Team- und Turnier-Generator.
- **Englisch als Standard**, Deutsch per Menü oder Website-Schalter.
- **Bug-Reports & Feedback** funktionieren ohne Internet. Jede Meldung wird
  lokal als JSON gespeichert und – sobald eine Verbindung besteht – im
  Hintergrund an `pfandsammler334.de` weitergeleitet.
- **Update-Prüfung über GitHub**: Beim Start fragt die App nach ca. 5 Sekunden,
  ob eine neuere Version veröffentlicht wurde. **Help → Check for Updates…**
  prüft manuell; „Later“ erinnert nach 24 Stunden erneut.
- **Reports-Seite** (`File → Reports`, `Ctrl+Shift+R`): alle Meldungen ansehen,
  filtern, durchsuchen, als JSON/CSV exportieren oder löschen.
- **Downloads** (QR-Code, Turnierbaum als PNG, Report-Export) laufen über den
  normalen Windows-Speichern-Dialog.
- **Externe Links** (PfandShare, Discord, Website) öffnen im Standardbrowser.
- **Menüleiste**: alle Tools direkt erreichbar, Zoom, Vollbild, Sprache, Hilfe.

### Tastenkürzel

| Kürzel | Aktion |
| --- | --- |
| `Ctrl+Shift+H` | Startseite |
| `Ctrl+Shift+T` | Alle Tools |
| `Ctrl+Shift+B` | Bug melden (aktuelle Seite wird übernommen) |
| `Ctrl+Shift+R` | Reports öffnen |
| `Ctrl+N` | Neues Fenster |

## Wo liegen meine Daten?

| Inhalt | Pfad |
| --- | --- |
| Meldungen (JSON) | `%APPDATA%\PS334 Tools\reports` |
| Fenstergröße | `%APPDATA%\PS334 Tools\window-state.json` |
| Update-Status | `%APPDATA%\PS334 Tools\update-check.json` |
| App-Einstellungen/Cache | `%APPDATA%\PS334 Tools` |

Unter Linux liegen dieselben Dateien unter `~/.config/PS334 Tools/` (bzw.
`$XDG_CONFIG_HOME/PS334 Tools/`).

Über **File → Open Reports Folder** bzw. **Open App Data Folder** öffnet sich
der jeweilige Ordner im Dateimanager. Die Meldungen bleiben auch nach einem Update
erhalten. Es gibt keine Telemetrie; nur abgeschickte Meldungen gehen an die
Website.

## Selbst bauen

Voraussetzungen: Windows 10/11, Node.js 18+ und Internetzugang beim ersten Build.

```powershell
cd desktop
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

Der Build lädt Electron und `rcedit` einmalig nach `%TEMP%\ps334-build-tools`,
packt die Website nach `resources\app\site` und erzeugt:

- `dist\PS334 Tools-win32-x64\PS334 Tools.exe` (portabel)
- `dist\PS334-Tools-1.0.0-win32-x64.zip`

### Installer (`installer.exe`)

```powershell
cd desktop
powershell -ExecutionPolicy Bypass -File .\build-installer.ps1
```

Das Skript packt nur die App-Dateien + Bootstrap (klein) in `%TEMP%`, holt den
SHA256-Hash der Electron-Runtime aus dem lokalen Cache und kompiliert mit Inno
Setup den Installer. `dist\` bleibt danach mit **nur `installer.exe`** zurück.
Inno Setup wird beim ersten Mal automatisch nach `%TEMP%\ps334-inno`
installiert (kein Admin nötig).

Die Version wird automatisch aus `desktop/package.json` gelesen. Für den
normalen Release-Ablauf dort die Version erhöhen und den Installer neu bauen;
`-AppVersion` nur zum bewussten Überschreiben verwenden.

Ergebnis:

- `dist\installer.exe` (~2,6 MB, per-Benutzer-Installation) – **einzige Datei**
- Beim Installieren wird Electron (~110 MB) aus dem Internet geladen und
  per SHA256 geprüft (`bootstrap-install.ps1`).

Für einen komplett Offline-Installer (groß, nicht GitHub-tauglich) gibt es
weiterhin den portablen Build mit `build.ps1`.

Optionen:

```powershell
# Anderer Ausgabeordner
powershell -ExecutionPolicy Bypass -File .\build.ps1 -OutDir D:\Builds

# Ohne ZIP
powershell -ExecutionPolicy Bypass -File .\build.ps1 -SkipZip

# Andere Version
powershell -ExecutionPolicy Bypass -File .\build-installer.ps1 -AppVersion 1.1.0
```

### GitHub-Upload-Ordner

```powershell
cd desktop
powershell -ExecutionPolicy Bypass -File .\build-github-upload.ps1
```

Erzeugt `github-upload\` (optionaler Quellcode) und `release-upload\`
(nur Installationsdateien + `README.md` für das GitHub Release).
Details: `..\GITHUB-SETUP.md`.

Zum Veröffentlichen (GitHub CLI einmalig installiert und `gh auth login`):

```powershell
powershell -ExecutionPolicy Bypass -File .\publish-release.ps1
```

Das Skript erstellt das Release zur Version aus `package.json` und lädt alle
Dateien aus `release-upload\` hoch. Ohne GitHub CLI geht es auch manuell über
die Release-Seite im Browser; die Schritte stehen in
`..\release-upload\README.md`.

> **SmartScreen:** Die EXE ist nicht signiert. Windows zeigt beim ersten Start
> eventuell „Weitere Informationen → Trotzdem ausführen“. Für eine
> Veröffentlichung wäre ein Code-Signing-Zertifikat nötig.

### Linux-Pakete (`.deb` und `.tar.gz`)

Voraussetzungen: Python 3 (und Internet beim ersten Lauf). Docker, WSL oder
`electron-builder` sind **nicht** nötig.

```powershell
cd desktop
powershell -ExecutionPolicy Bypass -File .\build-linux.ps1
```

Das Skript lädt die offizielle Electron-Linux-Runtime einmalig (ca. 100 MB pro
Architektur), prüft die SHA256-Summe, packt die App hinein und erzeugt `.deb`
und `.tar.gz` für x64 und arm64 in **`dist-linux\`**. Die Windows-`dist\` bleibt
unberührt.

Optionen:

```powershell
# Nur Debian-Paket für x64
powershell -ExecutionPolicy Bypass -File .\build-linux.ps1 -Targets deb -Arch x64

# Andere Version / anderer Ausgabeordner
powershell -ExecutionPolicy Bypass -File .\build-linux.ps1 -AppVersion 1.1.0 -OutDir D:\Builds
```

Die Pakete werden direkt von `build-linux.py` erzeugt (`.deb` mit
`/opt/PS334 Tools`, `/usr/bin/ps334-tools`, Desktop-Eintrag und Icon). Dadurch
funktioniert der Build auch unter Windows zuverlässig.

AppImage: siehe `build-appimage.sh` (nur Linux, `bash build-appimage.sh`) bzw.
den GitHub-Actions-Workflow.
`build-linux.ps1 -Targets AppImage` überspringt AppImage unter Windows mit einem
Hinweis.

### Android APK

Die Android-App bündelt die Website-Tools lokal; sie laufen nach der Installation
offline. Für Feedback/Kontakt, Discord-Webhooks und externe Links wird Internet benötigt.
Die Android-Ansicht zentriert die oberen Überschriften und optimiert Touch-Flächen,
ohne die öffentliche Website zu verändern.
Beim Start prüft Android höchstens einmal täglich das neueste stabile GitHub-Release
und fragt, bevor es eine neuere APK herunterlädt. Die Installation bestätigt immer
der Nutzer über Android; es gibt keine stille Installation.

Voraussetzungen: JDK 17, Android SDK Platform 35, Build Tools 35.0.0 und Gradle
8.9.

```powershell
# Website-Assets synchronisieren und APK bauen
powershell -ExecutionPolicy Bypass -File .\build-android.ps1

# Gleiche App-Version aktualisieren: Android-Buildnummer erhöhen
powershell -ExecutionPolicy Bypass -File .\build-android.ps1 -AndroidVersionCode 10002

# Windows/Android-Downloads + README/Pruefsummen in main aktualisieren
powershell -ExecutionPolicy Bypass -File .\upload-android-apk.ps1
```

Die APK wird in `android\app\build\outputs\apk\debug\app-debug.apk` gebaut und
zusammen mit dem Windows-Installer in `downloads\` veröffentlicht. Das Skript
aktualisiert außerdem das Root-`installer.exe`, die Download-README und
SHA256-Prüfsummen. Der Quellcode wird mit `build-github-upload.ps1` vorbereitet;
Linux-Pakete kommen dabei via Git LFS in `main` und zusätzlich in Releases.
Die APK ist mit dem lokalen Android-Debug-Schlüssel signiert.

### Updates über GitHub

Die Installer-Version und `desktop/package.json` sind die einzige
Versionsquelle. Die App liest `repository` aus `desktop/package.json` und fragt
`https://api.github.com/repos/pfandsammler334/pfandtools.app/releases/latest`
ab.

- Beim Start: Prüfung nach ca. 5 Sekunden, Hinweis nur bei einer neueren Version
- **Help → Check for Updates…**: manuelle Prüfung
- **Download update**: lädt das passende Asset nach `Downloads`
  (Windows: `installer.exe`, Linux: AppImage/DEB/TAR.GZ)
- **Later**: 24 Stunden Ruhe für genau diese Version
- Voraussetzung: öffentliches Repository mit veröffentlichtem Release
  (`v1.0.0`, kein Draft/Pre-Release)

Die Update-Prüfung lässt sich abschalten:

```powershell
$env:PS334_NO_UPDATE = '1'
```

Für Tests kann das Repository überschrieben werden:

```powershell
$env:PS334_UPDATE_REPO = 'owner/repo'
```

Komplette GitHub-Einstellungen, Release-Assets und der Ablauf für neue
Versionen: [`../GITHUB-SETUP.md`](../GITHUB-SETUP.md).

### Entwickeln

```powershell
cd desktop
npm install
npm start
```

Im Entwicklungsmodus wird die Website direkt aus dem Projektordner geladen
(`desktop\..`). Die Reports liegen dann im Electron-Dev-Profil.

## Aufbau

```
desktop/
  main.js        Electron-Fenster, Menü, Tastenkürzel, Downloads, Smoke-Test
  server.js      Lokaler HTTP-Server + API-Emulation (feedback/contact/reports)
  preload.js     window.ps334Desktop + Englisch als Standardsprache
  updater.js     GitHub-Release-Update-Prüfung + Download
  update-utils.js Versionsvergleich und Asset-Auswahl (ohne Electron testbar)
  reports.html   Desktop-Report-Manager
  build.ps1      Portable-App + ZIP bauen
  build-installer.ps1  Setup.exe bauen (Inno Setup)
  installer.iss  Installer-Definition
  build-linux.ps1      Linux-Build unter Windows starten
  build-linux.py       .deb/.tar.gz direkt erzeugen (Windows/macOS/Linux)
  build-appimage.sh    AppImage bauen (nur Linux)
  build-github-upload.ps1  github-upload/ + release-upload/ erzeugen
  publish-release.ps1      release-upload/ per GitHub CLI veroeffentlichen
  release-readme-template.md  Vorlage für release-upload/README.md
  assets/        App-Icon (ICO/PNG)
  package.json
```

## Deinstallieren

**Windows:** Einstellungen → Apps → Installierte Apps → PS334 Tools →
Deinstallieren oder `%LOCALAPPDATA%\Programs\PS334 Tools\unins000.exe` starten.

**Linux (.deb):** `sudo apt remove ps334-tools`
**Linux (.tar.gz):** den entpackten Ordner löschen.

Deine gespeicherten Reports unter `%APPDATA%\PS334 Tools` (Windows) bzw.
`~/.config/PS334 Tools` (Linux) bleiben erhalten.

## Hinweise

- Die App benötigt keine Admin-Rechte und schreibt nur in das eigene
  Benutzerprofil.
- Bug-Reports werden zuerst lokal gespeichert. Schlägt die Weiterleitung fehl,
  bleibt die Meldung erhalten (`Saved locally` auf der Reports-Seite).
- Sprache und Theme werden pro Benutzer gespeichert und beim nächsten Start
  wiederhergestellt.
