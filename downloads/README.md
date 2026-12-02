# PS334 Tools 1.0.0 – Downloads

Alle Installationsdateien sind im main-Branch und als GitHub-Release-Assets
verfügbar. Die Linux-Pakete verwenden Git LFS, weil sie größer als 100 MB sind.

## Windows

[Windows-Installer herunterladen](./PS334-Tools-1.0.0-Windows-Setup.exe)

## Android

[Android-APK herunterladen](./PS334-Tools-Android-v1.0.0.apk)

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

| Paket | main (Git LFS) | Release |
| --- | --- | --- |
| `PS334-Tools-1.0.0-amd64.deb` | [Download](https://media.githubusercontent.com/media/pfandsammler334/pfandtools.app/main/downloads/PS334-Tools-1.0.0-amd64.deb) | [Release](https://github.com/pfandsammler334/pfandtools.app/releases/download/v1.0.0/PS334-Tools-1.0.0-amd64.deb) |
| `PS334-Tools-1.0.0-arm64.deb` | [Download](https://media.githubusercontent.com/media/pfandsammler334/pfandtools.app/main/downloads/PS334-Tools-1.0.0-arm64.deb) | [Release](https://github.com/pfandsammler334/pfandtools.app/releases/download/v1.0.0/PS334-Tools-1.0.0-arm64.deb) |
| `PS334-Tools-1.0.0-linux-x64.tar.gz` | [Download](https://media.githubusercontent.com/media/pfandsammler334/pfandtools.app/main/downloads/PS334-Tools-1.0.0-linux-x64.tar.gz) | [Release](https://github.com/pfandsammler334/pfandtools.app/releases/download/v1.0.0/PS334-Tools-1.0.0-linux-x64.tar.gz) |
| `PS334-Tools-1.0.0-linux-arm64.tar.gz` | [Download](https://media.githubusercontent.com/media/pfandsammler334/pfandtools.app/main/downloads/PS334-Tools-1.0.0-linux-arm64.tar.gz) | [Release](https://github.com/pfandsammler334/pfandtools.app/releases/download/v1.0.0/PS334-Tools-1.0.0-linux-arm64.tar.gz) |

Die Linux-Pakete liegen sowohl in diesem Ordner als LFS-Dateien als auch im
[GitHub Release](https://github.com/pfandsammler334/pfandtools.app/releases/tag/v1.0.0).

## SHA256

Die Prüfsummen stehen zusätzlich in [SHA256SUMS.txt](./SHA256SUMS.txt).

```
1bb0843b7ccbade5edc1eade84534c433280f0acfa7e5a850ab2a4aef804e2f3  PS334-Tools-1.0.0-Windows-Setup.exe
4f0cae2c6484345515bf118bf9947dac523b1a7eb0d96a8cc2b22d81828bc90d  PS334-Tools-Android-v1.0.0.apk
2b63536c412b2642af97166128c86c5f973637d2abaae589db79ea0b39d82781  PS334-Tools-1.0.0-amd64.deb
7822c6e669c9df9b187c9c2efedcb91961422dc91d4e4d8434b924cdb09602a0  PS334-Tools-1.0.0-arm64.deb
3064a6763e7ab93ba632121398366c61b1d847ce03f827b85bc5896569ac6297  PS334-Tools-1.0.0-linux-x64.tar.gz
b67f1c2f1958775186ca7fad77e307a6080369bc96a348d53907b622b8d801b9  PS334-Tools-1.0.0-linux-arm64.tar.gz
```