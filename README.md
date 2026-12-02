# Pfandsammler 334 · Tools

Moderner, statischer Web-Tools-Hub für Gaming, Alltag, Entwicklung und Discord.
PfandShare wird extern gehostet und ist nur verlinkt (`https://pfandshare.pfandsammler334.de`).

## Features
- Statische Seiten → läuft auf jedem Webspace (kein Node/Backend nötig)
- Feedback- & Bug-Bereich mit drei Modi (Feedback, Bug, Kontakt) inkl. Sternebewertung und automatischer Seitenerkennung
- Kontaktformular mit serverseitigem E-Mail-Versand via `api/contact.php` und `api/feedback.php` (PHP)
- Floating Feedback-Button auf allen Seiten, der die aktuelle Seite automatisch mitgibt
- Eigenes Logo (`img/logo.svg`) + Wortmarke
- Sprach- und Theme-Switch direkt in der Topbar, Navigation im mobilen Menü-Panel
- Dark & Light Mode (automatisch + Toggle)
- Deutsch & Englisch (i18n)
- Responsive, mobile-first
- Tool-Registry als JSON (`data/tools.json`) → neue Tools ohne HTML-Änderung
- SEO: Meta-Tags, sitemap.xml, robots.txt, manifest (PWA)

## Struktur
```
index.html          Home
tools.html          Tools-Übersicht (Filter + Suche)
about.html          Über mich
feedback.html       Feedback, Bugs & Kontakt
imprint.html        Impressum
privacy.html        Datenschutz
404.html
css/style.css
js/app.js           Theme, Nav, Mobile
js/i18n.js          Übersetzungen
js/tools.js         Tool-Registry + Filter
api/contact.php     Kontaktformular-Endpoint (E-Mail-Versand)
api/feedback.php    Feedback-/Bug-Endpoint (E-Mail + optionaler Webhook)
data/tools.json     Zentrale Tool-Liste
lang/de.json, en.json
img/logo.svg
tools/              Einzelne Tool-Seiten
manifest.json, sitemap.xml, robots.txt
```

## Desktop-App (Windows & Linux)

Neben der Website gibt es eine eigenständige Desktop-App im Ordner `desktop/`.
Sie bündelt alle 19 Tools, startet die Seite lokal (offline nutzbar), ist
standardmäßig auf Englisch und speichert Bug-Reports lokal. Details, Build und
Tastenkürzel: [`desktop/README.md`](desktop/README.md).

**Windows:**

```powershell
cd desktop
powershell -ExecutionPolicy Bypass -File .\build-installer.ps1
```

Ergebnis: **`dist/installer.exe`** (~2,6 MB) – die einzige Datei in `dist/`,
klein genug für den GitHub-Upload (per Benutzer, ohne Admin). Der Installer
lädt die offizielle Electron-Runtime (~110 MB) im Hintergrund herunter (ohne
sichtbares PowerShell-Fenster) und prüft sie per SHA256. **Internet ist bei der
Installation erforderlich.**

**Linux:** `.deb` und `.tar.gz` für x64 und arm64 entstehen mit:

```powershell
cd desktop
powershell -ExecutionPolicy Bypass -File .\build-linux.ps1
```

Die Pakete liegen in **`dist-linux/`** (damit `dist/` nur `installer.exe`
enthält). AppImage wird unter Linux mit `bash desktop/build-appimage.sh` oder
über den GitHub-Actions-Workflow gebaut.

## Android-App

Die Android-App enthält die 19 Tools lokal und funktioniert offline. Feedback,
Discord-Webhooks und externe Links brauchen eine Internetverbindung.

- [Alle Installer und Linux-Downloads](downloads/README.md)
- [Neueste GitHub-Version](https://github.com/pfandsammler334/pfandtools.app/releases/latest)

## GitHub & automatische Updates

Das Projekt liegt auf GitHub unter
**`https://github.com/pfandsammler334/pfandtools.app`**. Die Desktop-App prüft
beim Start, ob dort ein neueres Release veröffentlicht wurde, und fragt dann, ob
es heruntergeladen werden soll (**Help → Check for Updates…** geht auch
manuell).

Das Repository enthält Website, Desktop-App, Android-App, Build-Workflows und
Dokumentation. Releases sind für fertige Installationsdateien; in `downloads/`
liegen die kompakten Windows- und Android-Installer, während die Linux-Pakete
zusätzlich als Git-LFS-Dateien im Hauptbranch vorhanden sind.

Lokale Upload-Pakete lassen sich so erzeugen:

```powershell
cd desktop
powershell -ExecutionPolicy Bypass -File .\build-github-upload.ps1
```

- **`github-upload/`** → vollständiger, bereinigter Repository-Build
- **`release-upload/`** → Installationsdateien + README für ein GitHub Release

Die Linux-Pakete überschreiten GitHubs 100-MB-Grenze für normale Git-Dateien und
werden deshalb in `downloads/` mit Git LFS gespeichert. Für Downloads ohne LFS
steht weiterhin das GitHub Release bereit. Alle Schritte, Tags und Einstellungen
stehen in [`GITHUB-SETUP.md`](GITHUB-SETUP.md).

## Deployment
1. Inhalt des Ordners auf den Webspace hochladen (z. B. via FTP).
2. Domain `pfandsammler334.de` auf den Ordner zeigen lassen.
3. Subdomain `pfandshare.pfandsammler334.de` separat auf die PfandShare-Instanz zeigen lassen.
4. Der Webspace muss **PHP** ausführen, damit Kontakt- und Feedbackformular funktionieren.
   Empfänger und Absender stehen oben in `api/contact.php` (`CONTACT_TO`, `CONTACT_FROM`)
   und `api/feedback.php` (`FEEDBACK_TO`, `FEEDBACK_FROM`).
   Falls `mail()` auf dem Server deaktiviert ist, dort auf SMTP umstellen oder dem
   Hosting-Anbieter den Versand freischalten lassen.
5. Optional: In `api/feedback.php` bei `FEEDBACK_WEBHOOK` eine Discord-/Slack-Webhook-URL
   eintragen. Dann kommen Feedbacks und Bugs zusätzlich sofort im Chat an – praktisch,
   wenn der Mail-Versand verzögert.
6. Adresse in `imprint.html` bei Bedarf anpassen (bereits ausgefüllt).

## Neues Tool hinzufügen
1. Eintrag in `data/tools.json` ergänzen.
2. Tool-Seite unter `tools/<id>.html` anlegen (Vorlage aus `tools/password-gen.html`).
3. Optional Kategorie-Icon/Farbe anpassen.

## Lokal testen
```bash
python3 -m http.server 8000
# dann http://localhost:8000 öffnen
```
