#!/usr/bin/env python3
"""Build PS334 Tools Linux packages (.deb + .tar.gz) on Windows, macOS or Linux.

The script downloads the official Electron Linux runtime, adds the PS334 app
files, and creates the Linux packages without needing fpm, Docker or
electron-builder. This makes the build reproducible on Windows.

Usage:
    python build-linux.py
    python build-linux.py --targets deb --arch x64
    python build-linux.py --targets tar.gz --arch x64,arm64

AppImage cannot be created on Windows: it needs Linux tools (mksquashfs).
On Linux use ./build-appimage.sh for an AppImage.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import os
import shutil
import stat
import sys
import tarfile
import time
import urllib.request
import zipfile
from pathlib import Path

PRODUCT = "PS334 Tools"
PACKAGE = "ps334-tools"
MAINTAINER = "Pfandsammler 334 <noreply@pfandsammler334.de>"
HOMEPAGE = "https://pfandsammler334.de"
DESCRIPTION = (
    "Pfandsammler 334 browser tools as a desktop app: 19 offline tools "
    "for gaming, dev, Discord and everyday use."
)

SITE_FILES = [
    "index.html",
    "404.html",
    "about.html",
    "feedback.html",
    "imprint.html",
    "privacy.html",
    "tools.html",
    "manifest.json",
    "robots.txt",
    "sitemap.xml",
    "README.md",
]
SITE_DIRS = ["css", "data", "img", "js", "lang", "tools"]

# Electron release checksums for the versions we ship. The official
# SHASUMS256.txt is fetched as well; these values are the offline fallback.
KNOWN_HASHES = {
    ("33.4.11", "x64"): "212d431c7c916292311c797cd91f84467c5abd6e6983cf24b162efff64cee8a9",
    ("33.4.11", "arm64"): "e865132767e0930f5fef8ee146b9dd83c7f8fb95ed533c4de99e7057d5de5b61",
}

DEB_ARCH = {"x64": "amd64", "arm64": "arm64"}


def log(message: str = "") -> None:
    print(message, flush=True)


def remove_tree(path: Path) -> None:
    """Remove a tree even when Windows marks copied directories read-only."""
    if not path.exists():
        return
    for current, dirs, files in os.walk(path):
        for name in dirs + files:
            entry = Path(current) / name
            try:
                os.chmod(entry, stat.S_IWRITE)
            except OSError:
                pass
    try:
        shutil.rmtree(path)
    except OSError:
        shutil.rmtree(path, ignore_errors=True)


def cache_roots() -> list[Path]:
    roots = []
    local = os.environ.get("LOCALAPPDATA")
    if local:
        roots.append(Path(local) / "electron" / "Cache")
    home = Path.home()
    roots.append(home / ".cache" / "electron")
    roots.append(home / "Library" / "Caches" / "electron")
    return roots


def work_dir() -> Path:
    base = os.environ.get("TEMP") or os.environ.get("TMP") or str(Path.home())
    return Path(base) / "ps334-linux"


def find_cached(version: str, arch: str) -> Path | None:
    name = f"electron-v{version}-linux-{arch}.zip"
    for root in cache_roots():
        if root.is_dir():
            for candidate in root.rglob(name):
                return candidate
    return None


def fetch_shasums(version: str) -> dict[str, str]:
    target = work_dir() / f"SHASUMS256-{version}.txt"
    if not target.exists():
        for root in cache_roots():
            if not root.is_dir():
                continue
            for candidate in root.rglob("SHASUMS256.txt"):
                try:
                    text = candidate.read_text(encoding="utf-8", errors="replace")
                except OSError:
                    continue
                if f"electron-v{version}-linux-x64.zip" in text:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_text(text, encoding="utf-8")
                    break
            if target.exists():
                break
    if not target.exists():
        url = f"https://github.com/electron/electron/releases/download/v{version}/SHASUMS256.txt"
        try:
            log(f"Downloading SHASUMS256.txt for Electron {version} ...")
            with urllib.request.urlopen(url, timeout=60) as response:
                text = response.read().decode("utf-8")
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(text, encoding="utf-8")
        except OSError as error:
            log(f"  Warning: could not download checksums ({error}).")
            return {}
    result = {}
    for line in target.read_text(encoding="utf-8", errors="replace").splitlines():
        parts = line.split()
        if len(parts) == 2:
            result[parts[1].lstrip("*")] = parts[0].lower()
    return result


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while True:
            chunk = handle.read(1024 * 1024)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def ensure_electron_zip(version: str, arch: str) -> Path:
    name = f"electron-v{version}-linux-{arch}.zip"
    cached = find_cached(version, arch)
    if cached is not None:
        log(f"Using cached {name}")
        return cached

    target = work_dir() / name
    if target.exists():
        return target

    url = f"https://github.com/electron/electron/releases/download/v{version}/{name}"
    log(f"Downloading {name} (about 100 MB) ...")
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_suffix(".part")
    try:
        with urllib.request.urlopen(url, timeout=120) as response, part.open("wb") as out:
            total = int(response.headers.get("Content-Length") or 0)
            done = 0
            last = 0
            while True:
                chunk = response.read(1024 * 512)
                if not chunk:
                    break
                out.write(chunk)
                done += len(chunk)
                if total and done - last >= 10 * 1024 * 1024:
                    log(f"  {done * 100 // total}%")
                    last = done
        part.replace(target)
    except OSError:
        part.unlink(missing_ok=True)
        raise

    checksums = fetch_shasums(version)
    expected = checksums.get(name) or KNOWN_HASHES.get((version, arch))
    if expected:
        actual = sha256(target)
        if actual != expected:
            target.unlink(missing_ok=True)
            raise SystemExit(f"Checksum mismatch for {name}: expected {expected}, got {actual}")
        log("  Checksum OK.")
    else:
        log("  Warning: no checksum available, continuing without verification.")
    return target


def stage_app(desktop_dir: Path, dest: Path, version: str) -> None:
    site_dir = desktop_dir.parent
    log(f"Staging app files in {dest} ...")
    remove_tree(dest)
    dest.mkdir(parents=True)

    for name in ["main.js", "server.js", "preload.js", "updater.js", "update-utils.js", "reports.html", "package.json"]:
        source = desktop_dir / name
        if not source.is_file():
            raise SystemExit(f"Missing file: {source}")
        shutil.copy2(source, dest / name)
    shutil.copytree(desktop_dir / "assets", dest / "assets")

    staged_site = dest / "site"
    staged_site.mkdir()
    for name in SITE_FILES:
        source = site_dir / name
        if source.is_file():
            shutil.copy2(source, staged_site / name)
    for name in SITE_DIRS:
        source = site_dir / name
        if source.is_dir():
            shutil.copytree(source, staged_site / name)

    package_file = dest / "package.json"
    package = json.loads(package_file.read_text(encoding="utf-8-sig"))
    package["name"] = PACKAGE
    package["productName"] = PRODUCT
    package["version"] = version
    package["description"] = DESCRIPTION
    package["author"] = "Pfandsammler 334"
    package["license"] = "MIT"
    package["desktopName"] = f"{PACKAGE}.desktop"
    package_file.write_bytes((json.dumps(package, indent=2) + "\n").encode("utf-8"))


def extract_electron(zip_file: Path, dest: Path) -> None:
    log(f"Extracting {zip_file.name} ...")
    remove_tree(dest)
    dest.mkdir(parents=True)
    with zipfile.ZipFile(zip_file) as archive:
        archive.extractall(dest)


def build_appdir(runtime_dir: Path, staged_app: Path, appdir: Path) -> None:
    remove_tree(appdir)
    shutil.copytree(runtime_dir, appdir)

    resources = appdir / "resources"
    default_app = resources / "default_app.asar"
    if default_app.exists():
        default_app.unlink()

    app_dest = resources / "app"
    remove_tree(app_dest)
    shutil.copytree(staged_app, app_dest)

    source_exe = appdir / "electron"
    if not source_exe.exists():
        raise SystemExit(f"electron binary missing in {appdir}")
    source_exe.rename(appdir / PACKAGE)


def add_tar_dir(tar: tarfile.TarFile, name: str, mode: int = 0o755) -> None:
    info = tarfile.TarInfo(name)
    info.type = tarfile.DIRTYPE
    info.mode = mode
    info.uid = 0
    info.gid = 0
    info.uname = "root"
    info.gname = "root"
    info.mtime = int(time.time())
    tar.addfile(info)


def file_mode(path: Path, name: str) -> int:
    """Pick a sensible Unix mode, also when building on Windows."""
    if name in ("ps334-tools", "chrome-sandbox", "chrome_crashpad_handler"):
        return 0o755
    if ".so" in name or name.endswith(".node"):
        return 0o755
    if os.name != "nt" and os.access(path, os.X_OK):
        return 0o755
    return 0o644


def add_tar_file(tar: tarfile.TarFile, file: Path, name: str, mode: int | None = None) -> None:
    info = tarfile.TarInfo(name)
    info.size = file.stat().st_size
    if mode is None:
        mode = file_mode(file, file.name)
    info.mode = mode
    info.uid = 0
    info.gid = 0
    info.uname = "root"
    info.gname = "root"
    info.mtime = int(time.time())
    with file.open("rb") as handle:
        tar.addfile(info, handle)


def walk_tree(root: Path):
    """Yield (path, relative parts) in a stable order, without following links."""
    for current, dirs, files in os.walk(root):
        dirs.sort()
        files.sort()
        current_path = Path(current)
        yield current_path, current_path.relative_to(root).parts, dirs, files


def build_tarball(appdir: Path, output: Path) -> None:
    log(f"Creating {output.name} ...")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tarfile.open(output, "w:gz", compresslevel=6) as tar:
        add_tar_dir(tar, PRODUCT)
        for current, parts, dirs, files in walk_tree(appdir):
            for directory in dirs:
                rel = parts + (directory,)
                add_tar_dir(tar, f"{PRODUCT}/" + "/".join(rel))
            for name in files:
                path = current / name
                rel = parts + (name,)
                if path.is_symlink():
                    info = tarfile.TarInfo(f"{PRODUCT}/" + "/".join(rel))
                    info.type = tarfile.SYMTYPE
                    info.linkname = os.readlink(path)
                    info.mode = 0o777
                    info.uid = 0
                    info.gid = 0
                    info.uname = "root"
                    info.gname = "root"
                    info.mtime = int(time.time())
                    tar.addfile(info)
                else:
                    add_tar_file(tar, path, f"{PRODUCT}/" + "/".join(rel))


def desktop_entry() -> str:
    return "\n".join(
        [
            "[Desktop Entry]",
            "Type=Application",
            "Version=1.0",
            f"Name={PRODUCT}",
            f"Comment={DESCRIPTION}",
            f'Exec="/opt/{PRODUCT}/{PACKAGE}" %U',
            f"Icon={PACKAGE}",
            "Terminal=false",
            "Categories=Utility;",
            f"StartupWMClass={PACKAGE}",
            "",
        ]
    )


def postinst_script() -> str:
    return f"""#!/bin/sh
set -e
if ! {{ [ -L /proc/self/ns/user ] && unshare --user true 2>/dev/null; }}; then
    chmod 4755 '/opt/{PRODUCT}/chrome-sandbox' || true
fi
if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database /usr/share/applications || true
fi
if command -v update-mime-database >/dev/null 2>&1; then
    update-mime-database /usr/share/mime || true
fi
exit 0
"""


def postrm_script() -> str:
    return f"""#!/bin/sh
set -e
rm -f /usr/bin/{PACKAGE}
exit 0
"""


def control_file(version: str, arch: str, installed_kb: int) -> str:
    return "\n".join(
        [
            f"Package: {PACKAGE}",
            f"Version: {version}",
            f"Architecture: {arch}",
            f"Maintainer: {MAINTAINER}",
            f"Installed-Size: {installed_kb}",
            "Depends: libgtk-3-0, libnotify4, libnss3, libxss1, libxtst6, xdg-utils, "
            "libatspi2.0-0, libuuid1, libsecret-1-0",
            "Section: utils",
            "Priority: optional",
            f"Homepage: {HOMEPAGE}",
            f"Description: {PRODUCT}",
            f" {DESCRIPTION}",
            "",
        ]
    )


def build_control_tar(control: str, postinst: str, postrm: str, md5sums: str) -> bytes:
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz", compresslevel=6) as tar:
        entries = [
            ("./control", control.encode("utf-8"), 0o644),
            ("./postinst", postinst.encode("utf-8"), 0o755),
            ("./postrm", postrm.encode("utf-8"), 0o755),
            ("./md5sums", md5sums.encode("utf-8"), 0o644),
        ]
        for name, data, mode in entries:
            info = tarfile.TarInfo(name)
            info.size = len(data)
            info.mode = mode
            info.uid = 0
            info.gid = 0
            info.uname = "root"
            info.gname = "root"
            info.mtime = int(time.time())
            tar.addfile(info, io.BytesIO(data))
    return buffer.getvalue()


def ar_archive(members: list[tuple[str, bytes, int]]) -> bytes:
    out = io.BytesIO()
    out.write(b"!<arch>\n")
    now = int(time.time())
    for name, data, mode in members:
        header = (
            (name + "/").ljust(16)
            + str(now).ljust(12)
            + "0".ljust(6)
            + "0".ljust(6)
            + format(mode, "o").ljust(8)
            + str(len(data)).ljust(10)
            + "`\n"
        )
        out.write(header.encode("ascii"))
        out.write(data)
        if len(data) % 2:
            out.write(b"\n")
    return out.getvalue()


def build_deb(appdir: Path, icon: Path, output: Path, version: str, arch: str) -> None:
    log(f"Creating {output.name} ...")
    output.parent.mkdir(parents=True, exist_ok=True)

    # data.tar.gz: application under /opt, launcher symlink, desktop file, icon.
    data_buffer = io.BytesIO()
    md5_lines = []
    installed_bytes = 0
    with tarfile.open(fileobj=data_buffer, mode="w:gz", compresslevel=6) as tar:
        add_tar_dir(tar, "./")
        for directory in ("./opt", f"./opt/{PRODUCT}", "./usr", "./usr/bin",
                          "./usr/share", "./usr/share/applications",
                          "./usr/share/icons", "./usr/share/icons/hicolor",
                          "./usr/share/icons/hicolor/512x512",
                          "./usr/share/icons/hicolor/512x512/apps"):
            add_tar_dir(tar, directory)

        for current, parts, dirs, files in walk_tree(appdir):
            for directory in dirs:
                rel = parts + (directory,)
                add_tar_dir(tar, f"./opt/{PRODUCT}/" + "/".join(rel))
            for name in files:
                path = current / name
                rel = parts + (name,)
                arcname = f"./opt/{PRODUCT}/" + "/".join(rel)
                if path.is_symlink():
                    info = tarfile.TarInfo(arcname)
                    info.type = tarfile.SYMTYPE
                    info.linkname = os.readlink(path)
                    info.mode = 0o777
                    info.uid = 0
                    info.gid = 0
                    info.uname = "root"
                    info.gname = "root"
                    info.mtime = int(time.time())
                    tar.addfile(info)
                    continue
                mode = 0o4755 if name == "chrome-sandbox" else file_mode(path, name)
                add_tar_file(tar, path, arcname, mode)
                installed_bytes += path.stat().st_size
                digest = hashlib.md5()
                with path.open("rb") as handle:
                    while True:
                        chunk = handle.read(1024 * 1024)
                        if not chunk:
                            break
                        digest.update(chunk)
                md5_lines.append(f"{digest.hexdigest()}  opt/{PRODUCT}/{'/'.join(rel)}")

        # /usr/bin/ps334-tools -> /opt/PS334 Tools/ps334-tools
        link = tarfile.TarInfo(f"./usr/bin/{PACKAGE}")
        link.type = tarfile.SYMTYPE
        link.linkname = f"/opt/{PRODUCT}/{PACKAGE}"
        link.mode = 0o777
        link.uid = 0
        link.gid = 0
        link.uname = "root"
        link.gname = "root"
        link.mtime = int(time.time())
        tar.addfile(link)

        entry = desktop_entry().encode("utf-8")
        info = tarfile.TarInfo(f"./usr/share/applications/{PACKAGE}.desktop")
        info.size = len(entry)
        info.mode = 0o644
        info.uid = 0
        info.gid = 0
        info.uname = "root"
        info.gname = "root"
        info.mtime = int(time.time())
        tar.addfile(info, io.BytesIO(entry))
        installed_bytes += len(entry)

        icon_data = icon.read_bytes()
        icon_info = tarfile.TarInfo(
            f"./usr/share/icons/hicolor/512x512/apps/{PACKAGE}.png"
        )
        icon_info.size = len(icon_data)
        icon_info.mode = 0o644
        icon_info.uid = 0
        icon_info.gid = 0
        icon_info.uname = "root"
        icon_info.gname = "root"
        icon_info.mtime = int(time.time())
        tar.addfile(icon_info, io.BytesIO(icon_data))
        installed_bytes += len(icon_data)

    installed_kb = max(1, (installed_bytes + 1023) // 1024)
    control = control_file(version, arch, installed_kb)
    control_tar = build_control_tar(
        control, postinst_script(), postrm_script(), "\n".join(md5_lines) + "\n"
    )

    deb = ar_archive(
        [
            ("debian-binary", b"2.0\n", 0o100644),
            ("control.tar.gz", control_tar, 0o100644),
            ("data.tar.gz", data_buffer.getvalue(), 0o100644),
        ]
    )
    output.write_bytes(deb)


def human_mb(path: Path) -> str:
    return f"{path.stat().st_size / (1024 * 1024):.1f} MB"


def main() -> int:
    parser = argparse.ArgumentParser(description="Build PS334 Tools Linux packages.")
    parser.add_argument("--app-version", default="")
    parser.add_argument("--electron-version", default="33.4.11")
    parser.add_argument(
        "--targets",
        default="deb,tar.gz",
        help="Comma separated: deb,tar.gz (default: deb,tar.gz)",
    )
    parser.add_argument(
        "--arch",
        default="x64,arm64",
        help="Comma separated: x64,arm64 (default: x64,arm64)",
    )
    parser.add_argument(
        "--out",
        default=str(Path(__file__).resolve().parent.parent / "dist-linux"),
        help="Output directory (default: <project>/dist-linux)",
    )
    parser.add_argument(
        "--keep-work",
        action="store_true",
        help="Keep the unpacked app directories in the temp folder.",
    )
    args = parser.parse_args()

    desktop_dir = Path(__file__).resolve().parent
    if not args.app_version:
        package = json.loads((desktop_dir / "package.json").read_text(encoding="utf-8-sig"))
        args.app_version = str(package.get("version") or "1.0.0")
    out_dir = Path(args.out).resolve()
    targets = [item.strip() for item in args.targets.split(",") if item.strip()]
    arches = [item.strip() for item in args.arch.split(",") if item.strip()]
    for target in targets:
        if target not in ("deb", "tar.gz"):
            raise SystemExit(f"Unknown target: {target} (supported: deb, tar.gz)")
    for arch in arches:
        if arch not in DEB_ARCH:
            raise SystemExit(f"Unknown architecture: {arch} (supported: x64, arm64)")

    out_dir.mkdir(parents=True, exist_ok=True)
    work = work_dir()
    work.mkdir(parents=True, exist_ok=True)

    log("== PS334 Tools Linux build ==")
    log(f"Targets: {', '.join(targets)} | Architectures: {', '.join(arches)}")
    log(f"Output: {out_dir}")

    staged_app = work / "app"
    stage_app(desktop_dir, staged_app, args.app_version)
    icon = desktop_dir / "assets" / "icon.png"
    if not icon.is_file():
        raise SystemExit(f"Missing icon: {icon}")

    created: list[Path] = []
    for arch in arches:
        zip_file = ensure_electron_zip(args.electron_version, arch)
        runtime = work / f"runtime-{arch}"
        extract_electron(zip_file, runtime)

        appdir = work / f"appdir-{arch}"
        build_appdir(runtime, staged_app, appdir)

        if "tar.gz" in targets:
            output = out_dir / f"PS334-Tools-{args.app_version}-linux-{arch}.tar.gz"
            build_tarball(appdir, output)
            created.append(output)
        if "deb" in targets:
            output = out_dir / f"PS334-Tools-{args.app_version}-{DEB_ARCH[arch]}.deb"
            build_deb(appdir, icon, output, args.app_version, DEB_ARCH[arch])
            created.append(output)

        if not args.keep_work:
            remove_tree(runtime)
            remove_tree(appdir)

    if not args.keep_work:
        remove_tree(staged_app)

    if created:
        sums = out_dir / "SHA256SUMS.txt"
        sums.write_bytes(
            ("\n".join(f"{sha256(item)}  {item.name}" for item in created) + "\n").encode(
                "utf-8"
            )
        )

    log("")
    log("Linux packages ready:")
    for output in created:
        log(f"  {output.name}  ({human_mb(output)})")
    log("")
    log("Install .deb:  sudo apt install ./PS334-Tools-<version>-amd64.deb")
    log("Use .tar.gz:   tar -xzf PS334-Tools-<version>-linux-x64.tar.gz")
    log("               ./PS334\\ Tools/ps334-tools")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
