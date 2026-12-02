'use strict';

// Pure helpers for the GitHub update check. Kept free of Electron imports so
// they can be tested with plain Node.js.

function repositoryValue(value) {
  if (!value) return '';
  if (typeof value === 'object') return String(value.url || value.git || '');
  return String(value);
}

function parseRepository(value) {
  const source = repositoryValue(value).trim();
  if (!source) return null;

  const shorthand = source.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shorthand) return { owner: shorthand[1], repo: shorthand[2].replace(/\.git$/i, '') };

  const url = source.match(
    /github\.com[/:]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:[#/?].*)?$/i
  );
  if (!url) return null;
  return { owner: url[1], repo: url[2].replace(/\.git$/i, '') };
}

function parseVersion(value) {
  const text = String(value == null ? '' : value).trim().replace(/^v/i, '');
  const match = text.match(
    /^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/
  );
  if (!match) return null;
  return {
    numbers: [Number(match[1]), Number(match[2] || 0), Number(match[3] || 0)],
    prerelease: match[4] || '',
  };
}

function comparePrerelease(left, right) {
  if (!left && !right) return 0;
  if (!left) return 1; // 1.0.0 > 1.0.0-beta
  if (!right) return -1;
  const a = left.split('.');
  const b = right.split('.');
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    if (a[i] === undefined) return -1;
    if (b[i] === undefined) return 1;
    const aNumber = /^\d+$/.test(a[i]);
    const bNumber = /^\d+$/.test(b[i]);
    if (aNumber && bNumber) {
      const diff = Number(a[i]) - Number(b[i]);
      if (diff) return diff > 0 ? 1 : -1;
    } else if (aNumber !== bNumber) {
      return aNumber ? -1 : 1;
    } else {
      const diff = a[i].localeCompare(b[i]);
      if (diff) return diff > 0 ? 1 : -1;
    }
  }
  return 0;
}

/** Returns -1, 0 or 1. Returns null if either version is invalid. */
function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) return null;
  for (let i = 0; i < 3; i += 1) {
    if (a.numbers[i] !== b.numbers[i]) return a.numbers[i] > b.numbers[i] ? 1 : -1;
  }
  return comparePrerelease(a.prerelease, b.prerelease);
}

function archTokens(arch) {
  const value = String(arch || '').toLowerCase();
  if (['x64', 'amd64', 'x86_64', 'x86-64'].includes(value)) return ['x64', 'amd64', 'x86_64', 'x86-64'];
  if (['arm64', 'aarch64'].includes(value)) return ['arm64', 'aarch64'];
  if (['ia32', 'x86', 'i386'].includes(value)) return ['ia32', 'x86', 'i386'];
  return value ? [value] : [];
}

function isOtherArch(name, arch) {
  const lower = String(name || '').toLowerCase();
  const wanted = archTokens(arch);
  const all = ['x64', 'amd64', 'x86_64', 'x86-64', 'arm64', 'aarch64', 'ia32', 'i386'];
  for (const token of all) {
    if (wanted.includes(token)) continue;
    if (lower.includes(token)) return true;
  }
  return false;
}

function assetName(asset) {
  return String((asset && (asset.name || asset.browser_download_url)) || '');
}

function safeHttpsUrl(value) {
  try {
    const url = new URL(String(value || ''));
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return host === 'github.com' || host.endsWith('.github.com') || host.endsWith('.githubusercontent.com');
  } catch (_) {
    return false;
  }
}

function pickAsset(assets, platform, arch) {
  const list = (Array.isArray(assets) ? assets : []).filter(
    (asset) => asset && safeHttpsUrl(asset.browser_download_url)
  );
  if (!list.length) return null;

  const candidates = [];
  for (const asset of list) {
    const name = assetName(asset);
    const lower = name.toLowerCase();
    if (isOtherArch(lower, arch)) continue;

    let score = 0;
    if (platform === 'win32') {
      if (!lower.endsWith('.exe')) continue;
      if (lower.includes('uninstall')) continue;
      if (lower === 'installer.exe') score += 20;
      if (lower.includes('installer')) score += 8;
      if (lower.includes('setup')) score += 6;
      if (lower.includes('win')) score += 2;
      if (archTokens(arch).some((token) => lower.includes(token))) score += 2;
    } else if (platform === 'darwin') {
      if (!/\.(dmg|zip)$/.test(lower)) continue;
      if (lower.endsWith('.dmg')) score += 8;
      if (lower.includes('mac') || lower.includes('darwin')) score += 3;
      if (archTokens(arch).some((token) => lower.includes(token))) score += 4;
    } else {
      if (lower.endsWith('.appimage')) score += 12;
      else if (lower.endsWith('.deb')) score += 10;
      else if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) score += 8;
      else continue;
      if (archTokens(arch).some((token) => lower.includes(token))) score += 4;
      if (lower.includes('linux')) score += 2;
    }

    if (archTokens(arch).length && !archTokens(arch).some((token) => lower.includes(token))) {
      score -= 3;
    }
    candidates.push({ asset, score });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.length ? candidates[0].asset : null;
}

module.exports = {
  parseRepository,
  parseVersion,
  compareVersions,
  pickAsset,
  safeHttpsUrl,
};
