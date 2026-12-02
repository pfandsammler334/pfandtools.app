# GitHub-Veröffentlichung – PS334 Tools

Diese Anleitung passt zum Repository **`pfandsammler334/pfandtools.app`**
(<https://github.com/pfandsammler334/pfandtools.app>).

Ziel:

- **`github-upload/`** → kompletter, bereinigter Repository-Stand: Website,
  Desktop-App, Android-App, Build-Workflows, Dokumentation und Downloads.
- **`release-upload/`** → Installationsdateien + README zum Anhängen an ein
  GitHub Release.
- Linux-Pakete sind im `main`-Branch via Git LFS und zusätzlich als
  Release-Assets gespeichert.

---

## 1. Repository-Einstellungen

| Einstellung | Wert |
| --- | --- |
| Repository | `pfandsammler334/pfandtools.app` |
| Sichtbarkeit | **Public** (wichtig für die Update-Prüfung ohne Token) |
| Default branch | `main` |
| Releases | **aktiviert** (Standard) |
| Issues | optional aktiviert |
| Wiki / Projects | nicht nötig |
| GitHub Pages | **aus** – die Website braucht PHP (Kontaktformular), Pages kann das nicht |

### Actions-Rechte (nur für automatische Releases)

**Settings → Actions → General → Workflow permissions**

- **Read and write permissions** auswählen
- Speichern

Damit kann der Workflow `.github/workflows/release.yml` die gebauten
Linux-Pakete an ein Release anhängen. Wenn du Releases lieber manuell
zusammenstellst, kannst du Actions auch deaktiviert lassen.

---

## 2. Repository-Stand veröffentlichen

Das Repository enthält den Website-Quellcode, die Desktop- und Android-App,
Workflows, Dokumentation und Downloads. Wegen Git LFS die Dateien **nicht** über
„Upload files“ im Browser hochladen.

```powershell
git clone https://github.com/pfandsammler334/pfandtools.app.git
cd pfandtools.app
git lfs install
```

Kopiere anschließend den Inhalt von `github-upload/` in diesen Clone und pushe:

```powershell
git add .gitattributes
git add .
git commit -m "Publish PS334 Tools source and distributions"
git push origin main
```

`github-upload/` enthält die normale Git-Dateien und die Linux-Pakete unter
`downloads/`. Die LFS-Regeln aus `.gitattributes` sorgen dafür, dass die großen
`.deb`- und `.tar.gz`-Dateien als LFS-Objekte übertragen werden.

---

## 3. Release erstellen (wichtig für Updates)

Die App fragt beim Start

```text
https://api.github.com/repos/pfandsammler334/pfandtools.app/releases/latest
```

ab. Deshalb muss es ein **veröffentlichtes Release mit Tag** geben.

1. Im Repository: **Releases → Draft a new release**
2. **Tag:** `v1.0.0` (muss exakt zur Version in `desktop/package.json` passen)
3. **Target:** `main`
4. **Title:** `PS334 Tools 1.0.0`
5. Alle Dateien aus `release-upload/` anhängen:
   - `installer.exe`
   - `PS334-Tools-Android-v1.0.0.apk`
   - `PS334-Tools-1.0.0-amd64.deb`
   - `PS334-Tools-1.0.0-arm64.deb`
   - `PS334-Tools-1.0.0-linux-x64.tar.gz`
   - `PS334-Tools-1.0.0-linux-arm64.tar.gz`
   - `PS334-Tools-1.0.0-linux-x86_64.AppImage` (falls vorhanden)
   - `README.md` (optional)
   - Die SHA256-Prüfsummen stehen in `release-upload/README.md`.
6. **Nicht** „draft“ und **nicht** „pre-release“ anklicken.
7. **Publish release**

Das Release wird automatisch als „Latest“ markiert, wenn es kein Draft und kein
Pre-Release ist.

### Automatisch mit GitHub CLI (optional)

```powershell
# einmalig
winget install --id GitHub.cli -e
gh auth login

# bei jeder Version
cd desktop
powershell -ExecutionPolicy Bypass -File .\publish-release.ps1
```

Das Skript liest die Version aus `desktop/package.json`, erstellt das Release
`v1.0.0` und lädt alle Dateien aus `release-upload/` hoch. Für einen Entwurf
`-Draft` anhängen.

> Wenn du den Tag `v1.0.0` pushst und Actions aktiv sind, baut
> `release.yml` die Linux-Pakete und hängt sie automatisch an das Release.
> Windows-Installer und Android-APK für diese Version müssen bereits in
> `downloads/` liegen.
>
> **Nicht beides gleichzeitig:** Entweder das Release manuell im Browser
> erstellen (wie oben) **oder** den Tag pushen und den Workflow machen lassen.
> Ein zusätzlich gepushter Tag würde ein zweites Release erzeugen. Für den
> ersten Release ist der manuelle Weg einfacher, weil die Pakete schon fertig
> in `release-upload/` liegen.

---

## 4. Neue Version veröffentlichen

Nur **eine** Stelle für die Versionsnummer: `desktop/package.json`.

```powershell
# 1. Version erhöhen, z. B. auf 1.0.1
notepad desktop\package.json

# 2. Windows-Installer neu bauen (liest die Version automatisch)
cd desktop
powershell -ExecutionPolicy Bypass -File .\build-installer.ps1

# 3. Linux-Pakete neu bauen (optional)
powershell -ExecutionPolicy Bypass -File .\build-linux.ps1

# 4. Android-App bauen
powershell -ExecutionPolicy Bypass -File .\build-android.ps1

# 5. Windows/Android-Downloads und Download-README aktualisieren
powershell -ExecutionPolicy Bypass -File .\upload-android-apk.ps1

# 6. Repository-Paket inkl. LFS-Dateien vorbereiten
powershell -ExecutionPolicy Bypass -File .\build-github-upload.ps1
```

Dann:

1. `github-upload/` in den Git-Clone kopieren, Git LFS aktivieren und nach `main` pushen.
2. Neues Release mit Tag **`v1.0.1`** veröffentlichen. Der Tag-Workflow baut Linux und hängt alle Dateien an.
3. Alternativ die Dateien aus `release-upload/` manuell an das Release anhängen.

Beim nächsten Start prüft die App nach ca. 5 Sekunden, ob eine neuere Version
online ist, und fragt:

- **Download update** – lädt das passende Asset nach `Downloads`
- **Open release page** – öffnet die Release-Seite im Browser
- **Later** – erinnert frühestens nach 24 Stunden wieder

Zusätzlich gibt es **Help → Check for Updates…** für eine manuelle Prüfung.

---

## 5. Git LFS für große Pakete

GitHub erlaubt im normalen Repository maximal **100 MB pro Datei**. Die
Linux-Pakete sind ca. 102–107 MB groß. Sie werden deshalb in `downloads/` mit
Git LFS verfolgt und bleiben zusätzlich als Release-Assets verfügbar:

- Windows- und Android-Installer: normale Dateien unter `downloads/`
- Linux `.deb` / `.tar.gz` / `.AppImage`: Git LFS im `main`-Branch + Release

Für einen vollständigen Clone muss Git LFS installiert sein. LFS-Dateien nutzen
das GitHub-LFS-Speicher- und Bandbreitenkontingent. Wer LFS nicht verwenden
möchte, kann die Pakete direkt aus dem Release herunterladen.

---

## 6. Prüfsummen

Die SHA256-Werte stehen in `release-upload/README.md`. Einzelne Datei prüfen:

Windows:

```powershell
Get-FileHash .\installer.exe -Algorithm SHA256
```

Linux/macOS:

```bash
sha256sum installer.exe
```

Vergleiche den ausgegebenen Wert mit dem Eintrag in `README.md`.

---

## 7. Häufige Probleme

| Problem | Lösung |
| --- | --- |
| „No releases yet“ beim Update-Check | Release mit Tag `v1.0.0` veröffentlichen (kein Draft/Pre-Release) |
| Update wird nicht angeboten | Tag muss größer als `desktop/package.json` sein, z. B. `v1.0.1` |
| 403 / Rate Limit | max. 60 Abfragen pro Stunde pro IP; später erneut versuchen |
| 404 bei der Update-Prüfung | Repository ist privat oder es gibt noch kein Release; Public + Release prüfen |
| Linux-Datei lässt sich nicht hochladen | Git LFS installieren und `git lfs track` prüfen; normale Dateien sind auf 100 MB begrenzt |
| Installer passt nicht zur Version | `desktop/package.json` erhöhen, Installer neu bauen, gleiches Tag verwenden |
| GitHub Actions bricht ab | Tag und `desktop/package.json` müssen identisch sein; Actions-Schreibrechte prüfen |
