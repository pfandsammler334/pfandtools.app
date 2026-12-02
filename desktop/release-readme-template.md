# PS334 Tools {{VERSION}} – Downloads

Offizielle Installationsdateien für Windows, Android und Linux.

## Dateien

{{FILES}}

### Hinweise

- **Windows:** Nicht signiert; Windows SmartScreen kann „Weitere Informationen
  → Trotzdem ausführen“ anzeigen.
- **Android:** Android 6.0 oder neuer. Die APK wird außerhalb des Play Stores
  verteilt; ggf. muss „Unbekannte Apps installieren“ für den Browser/Dateimanager
  erlaubt werden. Die 19 Tools funktionieren offline; Feedback, Discord-Webhooks
  und externe Links brauchen Internet. Beim Start fragt die App nach einer
  neueren Version; die Installation muss danach in Android bestätigt werden.
- **Linux:** `.deb` für Debian/Ubuntu oder `.tar.gz` für manuelle Installation.

## Prüfsummen (SHA256)

```text
{{CHECKSUMS}}
```

Prüfen unter Windows (einzelne Datei):

```powershell
Get-FileHash .\installer.exe -Algorithm SHA256
```

Prüfen unter Linux/macOS:

```bash
sha256sum installer.exe
```

Quellcode und Build-Anleitungen: <https://github.com/pfandsammler334/pfandtools.app>

Erzeugt am {{GENERATED}}.
