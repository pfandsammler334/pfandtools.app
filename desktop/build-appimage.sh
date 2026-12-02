#!/usr/bin/env bash
# Build an AppImage of PS334 Tools on Linux (or in GitHub Actions).
#
# AppImage needs Linux tools such as mksquashfs, so it cannot be built on
# Windows. Use build-linux.ps1 for .deb and .tar.gz on Windows.
#
# Usage:
#   ./build-appimage.sh
#   ARCH=arm64 ./build-appimage.sh
#   APP_VERSION=1.1.0 ./build-appimage.sh

set -euo pipefail

cd "$(dirname "$0")"

if [[ -z "${APP_VERSION:-}" ]]; then
  APP_VERSION="$(node -p "require('./package.json').version")"
fi
ELECTRON_VERSION="${ELECTRON_VERSION:-33.4.11}"
ARCH="${ARCH:-x64}"
OUT_DIR="${OUT_DIR:-$(cd .. && pwd)/dist-linux}"
TOOL_VERSION="${ELECTRON_BUILDER_VERSION:-26.18.0}"

if [[ "$(uname -s)" != "Linux" ]]; then
  echo "AppImage can only be built on Linux (mksquashfs is required)." >&2
  echo "Use build-linux.ps1 for .deb/.tar.gz, or run this script on Linux." >&2
  exit 1
fi

SITE_DIR="$(cd .. && pwd)"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

echo "Staging app files in $STAGE ..."
cp main.js server.js preload.js updater.js update-utils.js reports.html package.json "$STAGE/"
cp -r assets "$STAGE/"

mkdir -p "$STAGE/site"
for file in index.html 404.html about.html feedback.html imprint.html privacy.html \
            tools.html manifest.json robots.txt sitemap.xml README.md; do
  [[ -f "$SITE_DIR/$file" ]] && cp "$SITE_DIR/$file" "$STAGE/site/"
done
for dir in css data img js lang tools; do
  [[ -d "$SITE_DIR/$dir" ]] && cp -r "$SITE_DIR/$dir" "$STAGE/site/"
done

node -e '
const fs = require("fs");
const file = process.argv[1];
const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
pkg.name = "ps334-tools";
pkg.productName = "PS334 Tools";
pkg.version = process.argv[2];
pkg.desktopName = "ps334-tools.desktop";
pkg.description = "Pfandsammler 334 browser tools as a desktop app: 19 offline tools for gaming, dev, Discord and everyday use.";
pkg.author = "Pfandsammler 334";
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
' "$STAGE/package.json" "$APP_VERSION"

cat > "$STAGE/electron-builder.yml" <<YAML
appId: de.pfandsammler334.tools
productName: PS334 Tools
electronVersion: $ELECTRON_VERSION
npmRebuild: false
directories:
  output: $OUT_DIR
  buildResources: assets
files:
  - "**/*"
linux:
  target:
    - AppImage
  icon: assets/icon.png
  category: Utility
  executableName: ps334-tools
  syncDesktopName: true
  artifactName: PS334-Tools-\${version}-linux-\${arch}.\${ext}
YAML

mkdir -p "$OUT_DIR"
echo "Building AppImage for $ARCH ..."
cd "$STAGE"
npx --yes "electron-builder@$TOOL_VERSION" --linux AppImage "--$ARCH"

echo ""
echo "AppImage ready in $OUT_DIR:"
find "$OUT_DIR" -maxdepth 1 -name '*.AppImage' -printf '  %f\n'
