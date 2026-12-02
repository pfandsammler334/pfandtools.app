'use strict';

const { app, dialog, net, shell } = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { parseRepository, compareVersions, pickAsset, safeHttpsUrl } = require('./update-utils');

const UPDATE_STATE = 'update-check.json';
const AUTO_DELAY_MS = 5000;
const SNOOZE_MS = 24 * 60 * 60 * 1000;
const RELEASE_API = 'https://api.github.com/repos';

function packageJson() {
  try {
    return require('./package.json');
  } catch (_) {
    return {};
  }
}

function updateRepo() {
  const env = process.env.PS334_UPDATE_REPO;
  const pkg = packageJson();
  return parseRepository(env || pkg.repository || '');
}

function repoLabel(repo) {
  return repo ? `${repo.owner}/${repo.repo}` : '';
}

function stateFile() {
  return path.join(app.getPath('userData'), UPDATE_STATE);
}

function readState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile(), 'utf8')) || {};
  } catch (_) {
    return {};
  }
}

function writeState(patch) {
  try {
    const next = { ...readState(), ...patch };
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify(next, null, 2), 'utf8');
  } catch (_) {
    /* update state is best effort */
  }
}

function dialogParent(win) {
  return win && !win.isDestroyed() ? win : null;
}

async function showMessage(win, options) {
  const parent = dialogParent(win);
  return parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options);
}

function releasePage(repo) {
  return `https://github.com/${repo.owner}/${repo.repo}/releases/latest`;
}

function releaseBody(release) {
  const text = String((release && release.body) || '').trim();
  if (!text) return '';
  const trimmed = text.length > 1400 ? `${text.slice(0, 1400).trimEnd()}\n…` : text;
  return trimmed;
}

function releaseDetail(release, repo) {
  const current = app.getVersion();
  const latest = release.tag_name || release.name || 'unknown';
  const lines = [
    `Current version: ${current}`,
    `Latest version: ${latest}`,
  ];
  if (release.published_at) {
    try {
      lines.push(`Published: ${new Date(release.published_at).toLocaleString()}`);
    } catch (_) {
      /* ignore */
    }
  }
  lines.push(`Repository: ${repoLabel(repo)}`);
  const notes = releaseBody(release);
  if (notes) lines.push('', notes);
  return lines.join('\n');
}

async function fetchLatestRelease(repo) {
  const url = `${RELEASE_API}/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/releases/latest`;
  const response = await net.fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': `PS334-Tools/${app.getVersion()}`,
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });
  if (response.status === 404) return { notFound: true };
  if (!response.ok) {
    throw new Error(`GitHub returned ${response.status} ${response.statusText || ''}`.trim());
  }
  const release = await response.json();
  if (!release || release.draft || release.prerelease) return { notFound: true };
  return { release };
}

async function checkForUpdates(options = {}) {
  const manual = options.manual === true;
  const win = options.win || null;

  if (process.env.PS334_NO_UPDATE === '1') {
    if (manual) {
      await showMessage(win, {
        type: 'info',
        title: 'Update check disabled',
        message: 'Update checks are disabled.',
        detail: 'Remove the PS334_NO_UPDATE environment variable to enable them.',
        buttons: ['OK'],
        noLink: true,
      });
    }
    return { disabled: true };
  }

  const repo = updateRepo();
  if (!repo) {
    if (manual) {
      await showMessage(win, {
        type: 'warning',
        title: 'Update check not configured',
        message: 'No GitHub repository is configured.',
        detail: 'Add a "repository" entry to desktop/package.json, for example:\n' +
          'https://github.com/OWNER/REPO',
        buttons: ['OK'],
        noLink: true,
      });
    }
    return { error: 'no-repository' };
  }

  let result;
  try {
    result = await fetchLatestRelease(repo);
  } catch (error) {
    if (manual) {
      await showMessage(win, {
        type: 'warning',
        title: 'Could not check for updates',
        message: 'The update check failed.',
        detail: `${error && error.message ? error.message : error}\n\n` +
          `You can check manually: ${releasePage(repo)}`,
        buttons: ['OK'],
        noLink: true,
      });
    }
    return { error: String(error && error.message ? error.message : error) };
  }

  if (result.notFound) {
    if (manual) {
      await showMessage(win, {
        type: 'info',
        title: 'No releases yet',
        message: 'There is no published GitHub release yet.',
        detail: `Create a release tagged v${app.getVersion()} at:\n` +
          `https://github.com/${repo.owner}/${repo.repo}/releases/new`,
        buttons: ['OK'],
        noLink: true,
      });
    }
    return { notFound: true };
  }

  const release = result.release;
  const latest = release.tag_name || release.name || '';
  const comparison = compareVersions(latest, app.getVersion());
  if (comparison === null) {
    if (manual) {
      await showMessage(win, {
        type: 'warning',
        title: 'Unexpected version number',
        message: `The latest GitHub release is "${latest}".`,
        detail: `This app is version ${app.getVersion()}. ` +
          'Use tags like v1.0.0 so the update check can compare versions.',
        buttons: ['OK'],
        noLink: true,
      });
    }
    return { error: 'invalid-version', latest };
  }

  if (comparison <= 0) {
    if (manual) {
      await showMessage(win, {
        type: 'info',
        title: 'You are up to date',
        message: `PS334 Tools ${app.getVersion()} is up to date.`,
        detail: `Latest GitHub release: ${latest}\n${releasePage(repo)}`,
        buttons: ['OK'],
        noLink: true,
      });
    }
    writeState({ lastCheckedAt: new Date().toISOString(), lastSeenVersion: latest });
    return { upToDate: true, latest };
  }

  const state = readState();
  if (!manual && state.snoozedVersion === latest && Number(state.snoozedUntil) > Date.now()) {
    return { snoozed: true, latest };
  }

  writeState({ lastCheckedAt: new Date().toISOString(), lastSeenVersion: latest });

  const asset = pickAsset(release.assets, process.platform, process.arch);
  const downloadNote = asset
    ? `\n\nDownload: ${asset.name}${asset.size ? ` (${formatMb(asset.size)})` : ''}`
    : '\n\nNo automatic download is available for your system; the release page opens instead.';

  const choice = await showMessage(win, {
    type: 'info',
    title: 'Update available',
    message: `PS334 Tools ${latest} is available`,
    detail: `${releaseDetail(release, repo)}${downloadNote}`,
    buttons: ['Download update', 'Open release page', 'Later'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  });

  if (choice.response === 2) {
    writeState({ snoozedVersion: latest, snoozedUntil: Date.now() + SNOOZE_MS });
    return { postponed: true, latest };
  }

  if (choice.response === 1 || !asset) {
    if (safeHttpsUrl(release.html_url) || releasePage(repo)) {
      shell.openExternal(safeHttpsUrl(release.html_url) ? release.html_url : releasePage(repo));
    }
    return { openedReleasePage: true, latest };
  }

  try {
    const file = await downloadAsset(asset, win);
    writeState({ lastSeenVersion: latest });
    await offerDownloadedFile(file, latest, win);
    return { downloaded: file, latest };
  } catch (error) {
    await showMessage(win, {
      type: 'error',
      title: 'Download failed',
      message: 'The update could not be downloaded.',
      detail: `${error && error.message ? error.message : error}\n\n` +
        `Open the release page to download it manually:\n${releasePage(repo)}`,
      buttons: ['Open release page', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    }).then((answer) => {
      if (answer.response === 0) shell.openExternal(releasePage(repo));
    });
    return { error: String(error && error.message ? error.message : error) };
  }
}

function formatMb(bytes) {
  const value = Number(bytes) || 0;
  if (!value) return '';
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function safeFileName(name) {
  const base = path.basename(String(name || 'PS334-Tools-update'));
  return base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 180) || 'PS334-Tools-update';
}

function uniquePath(directory, name) {
  const parsed = path.parse(name);
  let candidate = path.join(directory, name);
  let counter = 1;
  while (fs.existsSync(candidate) || fs.existsSync(`${candidate}.part`)) {
    candidate = path.join(directory, `${parsed.name}-${counter}${parsed.ext}`);
    counter += 1;
  }
  return candidate;
}

async function downloadAsset(asset, win) {
  if (!asset || !safeHttpsUrl(asset.browser_download_url)) {
    throw new Error('Invalid download URL.');
  }
  const directory = app.getPath('downloads');
  await fsp.mkdir(directory, { recursive: true });
  const target = uniquePath(directory, safeFileName(asset.name));
  const temporary = `${target}.part`;
  const parent = dialogParent(win);
  let title = '';
  if (parent) {
    title = parent.getTitle();
    parent.setProgressBar(0);
    parent.setTitle(`PS334 Tools – Downloading ${asset.name}…`);
  }

  try {
    const response = await net.fetch(asset.browser_download_url, {
      headers: { 'User-Agent': `PS334-Tools/${app.getVersion()}` },
      redirect: 'follow',
      cache: 'no-store',
      signal: AbortSignal.timeout(10 * 60 * 1000),
    });
    if (!response.ok || !response.body) {
      throw new Error(`Download returned ${response.status} ${response.statusText || ''}`.trim());
    }

    const total = Number(response.headers.get('content-length')) || Number(asset.size) || 0;
    let received = 0;
    let lastPaint = 0;
    const body = Readable.fromWeb(response.body);
    body.on('data', (chunk) => {
      received += chunk.length;
      if (total > 0 && parent) {
        const now = Date.now();
        if (now - lastPaint > 120) {
          lastPaint = now;
          const fraction = Math.min(0.99, received / total);
          parent.setProgressBar(fraction);
          parent.setTitle(
            `PS334 Tools – Downloading ${asset.name}… ${Math.round(fraction * 100)}%`
          );
        }
      }
    });

    await pipeline(body, fs.createWriteStream(temporary));
    const size = (await fsp.stat(temporary)).size;
    if (!size) throw new Error('Downloaded file is empty.');
    await fsp.rename(temporary, target);
    return target;
  } catch (error) {
    await fsp.rm(temporary, { force: true }).catch(() => {});
    throw error;
  } finally {
    if (parent) {
      parent.setProgressBar(-1);
      if (title) parent.setTitle(title);
    }
  }
}

async function offerDownloadedFile(file, latest, win) {
  const lower = file.toLowerCase();
  let primary = 'Show in folder';
  let buttons = ['Show in folder', 'Later'];
  if (process.platform === 'win32' && lower.endsWith('.exe')) {
    primary = 'Close app and run installer';
    buttons = [primary, 'Show in folder', 'Later'];
  } else if (process.platform === 'linux' && lower.endsWith('.appimage')) {
    try {
      await fsp.chmod(file, 0o755);
    } catch (_) {
      /* best effort */
    }
    primary = 'Start AppImage';
    buttons = [primary, 'Show in folder', 'Later'];
  } else if (process.platform === 'linux' && lower.endsWith('.deb')) {
    primary = 'Open package';
    buttons = [primary, 'Show in folder', 'Later'];
  }

  const choice = await showMessage(win, {
    type: 'info',
    title: 'Update downloaded',
    message: `PS334 Tools ${latest} was downloaded.`,
    detail: `${file}\n\n` +
      (process.platform === 'win32'
        ? 'The app closes before the installer starts so the files can be replaced.'
        : 'Open the file to continue.'),
    buttons,
    defaultId: buttons.length > 2 ? 1 : 0,
    cancelId: buttons.length - 1,
    noLink: true,
  });

  if (choice.response === buttons.length - 1) return;
  if (choice.response === 1) {
    shell.showItemInFolder(file);
    return;
  }
  if (choice.response === 0) {
    const error = await shell.openPath(file);
    if (error) {
      await showMessage(win, {
        type: 'warning',
        title: 'Could not open file',
        message: 'The downloaded file could not be opened.',
        detail: `${error}\n\n${file}`,
        buttons: ['OK'],
        noLink: true,
      });
      return;
    }
    if (process.platform === 'win32' && lower.endsWith('.exe')) {
      setTimeout(() => app.quit(), 800);
    }
  }
}

function scheduleUpdateCheck(getWindow) {
  if (process.env.PS334_SMOKE === '1' || process.env.PS334_NO_UPDATE === '1') return null;
  const timer = setTimeout(() => {
    const win = typeof getWindow === 'function' ? getWindow() : null;
    checkForUpdates({ manual: false, win }).catch(() => {});
  }, AUTO_DELAY_MS);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}

module.exports = {
  checkForUpdates,
  scheduleUpdateCheck,
  // Exported for diagnostics/tests without showing dialogs.
  fetchLatestRelease,
  downloadAsset,
};
