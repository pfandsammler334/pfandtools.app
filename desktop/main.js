'use strict';

const {
  app,
  BrowserWindow,
  Menu,
  shell,
  dialog,
  ipcMain,
  nativeTheme,
  session,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { createAppServer } = require('./server');
const { checkForUpdates, scheduleUpdateCheck } = require('./updater');

const APP_ID = 'de.pfandsammler334.tools';
const isSmoke = process.env.PS334_SMOKE === '1';
const isDev = !app.isPackaged;

// English is the default UI language of the desktop app. The website keeps
// its German/English switch, so this only sets the initial value.
app.commandLine.appendSwitch('lang', 'en-US');
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

if (process.env.PS334_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.PS334_USER_DATA));
}

let appServer = null;
let mainWindow = null;
let reportsDir = '';
let currentOrigin = '';
let quitting = false;
const smokeDownloadEvents = [];

const gotLock = isSmoke ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function siteDirectory() {
  if (process.env.PS334_SITE_DIR) return path.resolve(process.env.PS334_SITE_DIR);
  if (app.isPackaged) return path.join(__dirname, 'site');
  return path.resolve(__dirname, '..');
}

function appDataDir() {
  return path.join(app.getPath('userData'));
}

function windowStateFile() {
  return path.join(appDataDir(), 'window-state.json');
}

function loadWindowState() {
  try {
    const state = JSON.parse(fs.readFileSync(windowStateFile(), 'utf8'));
    if (typeof state.width === 'number' && typeof state.height === 'number') return state;
  } catch (_) {
    /* first run */
  }
  return { width: 1280, height: 880 };
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const bounds = win.getNormalBounds();
    fs.mkdirSync(appDataDir(), { recursive: true });
    fs.writeFileSync(
      windowStateFile(),
      JSON.stringify({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }, null, 2)
    );
  } catch (_) {
    /* best effort */
  }
}

function iconPath() {
  const ico = path.join(__dirname, 'assets', 'icon.ico');
  const png = path.join(__dirname, 'assets', 'icon.png');
  // Windows uses the ICO; Linux window managers prefer the PNG.
  if (process.platform === 'win32' && fs.existsSync(ico)) return ico;
  if (fs.existsSync(png)) return png;
  if (fs.existsSync(ico)) return ico;
  return undefined;
}

function readTools() {
  const candidates = [
    path.join(siteDirectory(), 'data', 'tools.json'),
    path.join(__dirname, 'data', 'tools.json'),
  ];
  for (const file of candidates) {
    try {
      const tools = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(tools)) return tools;
    } catch (_) {
      /* try next */
    }
  }
  return [];
}

function openExternal(url) {
  try {
    const parsed = new URL(url);
    if (['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol)) {
      shell.openExternal(url);
      return true;
    }
  } catch (_) {
    /* invalid url */
  }
  return false;
}

function navigate(route, win) {
  const target = win || BrowserWindow.getFocusedWindow() || mainWindow;
  if (!target || target.isDestroyed() || !appServer) return;
  target.loadURL(appServer.url.replace(/\/$/, '') + route);
}

function currentRoute() {
  const win = BrowserWindow.getFocusedWindow() || mainWindow;
  if (!win || win.isDestroyed()) return '/';
  try {
    const url = new URL(win.webContents.getURL());
    return url.pathname + url.search;
  } catch (_) {
    return '/';
  }
}

function setLanguage(lang) {
  const win = BrowserWindow.getFocusedWindow() || mainWindow;
  if (!win || win.isDestroyed()) return;
  win.webContents.executeJavaScript(
    `localStorage.setItem('ps334_lang', ${JSON.stringify(lang)}); location.reload();`,
    true
  );
}

function showAbout() {
  const win = BrowserWindow.getFocusedWindow() || mainWindow;
  const options = {
    type: 'info',
    title: 'About PS334 Tools',
    message: `PS334 Tools for ${process.platform === 'linux' ? 'Linux' : 'Windows'}`,
    detail:
      `Version ${app.getVersion()}\n\n` +
      '19 local tools for gaming, dev, Discord and everyday use.\n' +
      'All tools run offline on your PC. Bug reports and feedback are saved locally ' +
      'and sent to pfandsammler334.de in the background when a connection is available.\n\n' +
      '© 2026 Pfandsammler 334 · https://pfandsammler334.de',
    buttons: ['OK'],
    icon: iconPath(),
    noLink: true,
  };
  if (win) dialog.showMessageBox(win, options);
  else dialog.showMessageBox(options);
}

function showShortcutResult(win, ok, target) {
  const result = {
    type: ok ? 'info' : 'warning',
    title: 'Desktop shortcut',
    message: ok ? 'Shortcut created on your desktop.' : 'Could not create the shortcut.',
    detail: ok ? target : 'You can create a shortcut manually from the app folder.',
    buttons: ['OK'],
  };
  if (win) dialog.showMessageBoxSync(win, result);
  else dialog.showMessageBoxSync(result);
}

function createDesktopShortcut() {
  const win = BrowserWindow.getFocusedWindow() || mainWindow;
  if (!app.isPackaged) {
    const info = {
      type: 'info',
      title: 'Desktop shortcut',
      message: 'Desktop shortcuts are created by the packaged app.',
      detail: 'Run the build script, start PS334 Tools, then use File → Create Desktop Shortcut.',
      buttons: ['OK'],
    };
    if (win) dialog.showMessageBoxSync(win, info);
    else dialog.showMessageBoxSync(info);
    return;
  }

  if (process.platform === 'linux') {
    const dir = app.getPath('desktop') || path.join(app.getPath('home'), 'Desktop');
    const target = path.join(dir, 'ps334-tools.desktop');
    const icon = path.join(__dirname, 'assets', 'icon.png');
    // Quote the path for a .desktop Exec= line.
    const exec = '"' + process.execPath.replace(/["\\]/g, '\\$&') + '"';
    const content = [
      '[Desktop Entry]',
      'Type=Application',
      'Version=1.0',
      'Name=PS334 Tools',
      'Comment=Local browser tools for gaming, dev, Discord and everyday use',
      `Exec=${exec}`,
      `Icon=${icon}`,
      'Terminal=false',
      'Categories=Utility;',
      'StartupWMClass=ps334-tools',
      '',
    ].join('\n');
    let ok = false;
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(target, content, 'utf8');
      fs.chmodSync(target, 0o755);
      ok = true;
    } catch (_) {
      ok = false;
    }
    showShortcutResult(win, ok, target);
    return;
  }

  const target = path.join(app.getPath('desktop'), 'PS334 Tools.lnk');
  const ok = shell.writeShortcutLink(target, 'create', {
    target: process.execPath,
    cwd: path.dirname(process.execPath),
    icon: process.execPath,
    iconIndex: 0,
    description: 'PS334 Tools - local browser tools',
  });
  showShortcutResult(win, ok, target);
}

function buildMenu() {
  const tools = readTools();
  const grouped = new Map();
  for (const tool of tools) {
    const category = tool.category || 'other';
    if (!grouped.has(category)) grouped.set(category, []);
    grouped.get(category).push(tool);
  }
  const categoryLabels = {
    pfandshare: 'PfandShare',
    alltag: 'Everyday',
    dev: 'Development',
    gaming: 'Gaming',
    discord: 'Discord',
    other: 'Other',
  };
  const toolSubmenu = [];
  for (const [category, list] of grouped) {
    if (toolSubmenu.length) toolSubmenu.push({ type: 'separator' });
    toolSubmenu.push({ label: categoryLabels[category] || category, enabled: false });
    for (const tool of list) {
      toolSubmenu.push({
        label: tool.titleEn || tool.title || tool.id,
        click: () => {
          if (tool.external) openExternal(tool.url);
          else navigate('/' + String(tool.url || '').replace(/^[/\\]+/, ''));
        },
      });
    }
  }
  if (!toolSubmenu.length) toolSubmenu.push({ label: 'No tools found', enabled: false });

  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'Home', accelerator: 'Ctrl+Shift+H', click: () => navigate('/') },
        { label: 'All Tools', accelerator: 'Ctrl+Shift+T', click: () => navigate('/tools.html') },
        {
          label: 'Report a Bug…',
          accelerator: 'Ctrl+Shift+B',
          click: () => navigate('/feedback.html?mode=bug&page=' + encodeURIComponent(currentRoute())),
        },
        { label: 'Feedback & Contact', click: () => navigate('/feedback.html') },
        { type: 'separator' },
        { label: 'Reports', accelerator: 'Ctrl+Shift+R', click: () => navigate('/__app/reports.html') },
        {
          label: 'Open Reports Folder',
          click: () => {
            if (reportsDir) shell.openPath(reportsDir);
          },
        },
        { label: 'Open App Data Folder', click: () => shell.openPath(appDataDir()) },
        { type: 'separator' },
        { label: 'New Window', accelerator: 'Ctrl+N', click: () => createWindow() },
        { label: 'Close Window', accelerator: 'Ctrl+W', click: () => { const w = BrowserWindow.getFocusedWindow() || mainWindow; if (w) w.close(); } },
        ...(app.isPackaged
          ? [
              { type: 'separator' },
              { label: 'Create Desktop Shortcut', click: () => createDesktopShortcut() },
            ]
          : []),
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'delete' },
        { type: 'separator' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload', label: 'Reload' },
        // Ctrl+Shift+R is reserved for the Reports page (File menu).
        { role: 'forceReload', label: 'Force Reload', accelerator: 'Ctrl+F5' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Actual Size' },
        { role: 'zoomIn', label: 'Zoom In' },
        { role: 'zoomOut', label: 'Zoom Out' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Full Screen' },
        ...(isDev ? [{ type: 'separator' }, { role: 'toggleDevTools', label: 'Developer Tools' }] : []),
      ],
    },
    { label: 'Tools', submenu: toolSubmenu },
    {
      label: 'Language',
      submenu: [
        { label: 'English', click: () => setLanguage('en') },
        { label: 'Deutsch', click: () => setLanguage('de') },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Check for Updates…',
          click: () =>
            checkForUpdates({
              manual: true,
              win: BrowserWindow.getFocusedWindow() || mainWindow,
            }).catch(() => {}),
        },
        { type: 'separator' },
        { label: 'About PS334 Tools', click: showAbout },
        {
          label: 'GitHub Repository',
          click: () => openExternal('https://github.com/pfandsammler334/pfandtools.app'),
        },
        {
          label: 'Open App Data Folder',
          click: () => shell.openPath(appDataDir()),
        },
        { type: 'separator' },
        { label: 'Discord Community', click: () => openExternal('https://discord.gg/MUBEucC3C2') },
        { label: 'pfandsammler334.de', click: () => openExternal('https://pfandsammler334.de') },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function wireWindow(win) {
  const webContents = win.webContents;

  webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(currentOrigin)) return { action: 'allow' };
    openExternal(url);
    return { action: 'deny' };
  });

  webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(currentOrigin)) return;
    event.preventDefault();
    openExternal(url);
  });

  webContents.on('will-attach-webview', (event) => event.preventDefault());

  webContents.on('did-finish-load', () => {
    // Surface the app identity for pages that want it.
    webContents
      .executeJavaScript(
        `window.__PS334_DESKTOP__ = true; document.documentElement.classList.add('is-desktop-app');`,
        true
      )
      .catch(() => {});
  });

  win.on('resize', () => saveWindowState(win));
  win.on('move', () => saveWindowState(win));
  win.on('close', () => saveWindowState(win));
}

function createWindow() {
  const state = loadWindowState();
  const win = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'PS334 Tools',
    backgroundColor: '#0b0f19',
    icon: iconPath(),
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  wireWindow(win);
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    if (win === mainWindow) mainWindow = null;
  });

  if (!mainWindow) mainWindow = win;
  if (isSmoke) {
    win.webContents.once('did-finish-load', () => {
      runSmokeTest().catch((err) => {
        console.error(err);
        app.exit(2);
      });
    });
  }
  win.loadURL(appServer.url);
  return win;
}

async function runSmokeTest() {
  const outDir = process.env.PS334_SMOKE_OUT || path.join(app.getPath('temp'), 'ps334-smoke');
  fs.mkdirSync(outDir, { recursive: true });
  const win = mainWindow;
  const errors = [];
  const consoleLines = [];

  win.webContents.on('console-message', (...args) => {
    let level;
    let message;
    let source;
    if (args[0] && typeof args[0] === 'object' && 'message' in args[0]) {
      level = args[0].level;
      message = args[0].message;
      source = args[0].sourceId || args[0].source || '';
    } else {
      level = args[1];
      message = args[2];
      source = args[4] || '';
    }
    const isError = level === 3 || level === 'error';
    consoleLines.push({ level, message, source });
    if (isError) errors.push({ message, source });
  });

  win.webContents.on('did-fail-load', (_e, code, description, url) => {
    errors.push({ message: `did-fail-load ${code} ${description}`, source: url });
  });

  const tools = readTools();
  const only = process.env.PS334_SMOKE_ONLY
    ? process.env.PS334_SMOKE_ONLY.split(',').map((p) => p.trim()).filter(Boolean)
    : null;
  const waitMs = Number(process.env.PS334_SMOKE_WAIT || 900);
  const pages = only || [
    '/',
    '/tools.html',
    ...tools.filter((t) => !t.external && t.url).map((t) => '/' + String(t.url).replace(/^[/\\]+/, '')),
    '/feedback.html',
    '/feedback.html?mode=bug',
    '/__app/reports.html',
    '/about.html',
    '/privacy.html',
    '/imprint.html',
  ];

  const results = [];
  for (const page of pages) {
    try {
      await win.loadURL(appServer.url.replace(/\/$/, '') + page);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      const info = await win.webContents.executeJavaScript(`({
        title: document.title,
        bodyLength: document.body ? document.body.innerText.length : 0,
        lang: document.documentElement.lang,
        i18nLang: window.i18n ? window.i18n.lang : null,
        hasDesktopApi: !!window.ps334Desktop,
        hasReportsLink: !!document.querySelector('a[href="/__app/reports.html"]'),
        reportsPath: document.getElementById('reportsPath') ? document.getElementById('reportsPath').textContent : null,
        reportCards: document.querySelectorAll('.report-card').length
      })`);
      const shot = await win.webContents.capturePage();
      const safeName = page.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '') || 'home';
      fs.writeFileSync(path.join(outDir, safeName + '.png'), shot.toPNG());
      results.push({ page, ...info, screenshot: safeName + '.png' });
    } catch (err) {
      errors.push({ message: String(err && err.stack ? err.stack : err), source: page });
      results.push({ page, error: String(err) });
    }
  }

  const report = { appVersion: app.getVersion(), pages: results, errors, console: consoleLines };

  if (process.env.PS334_SMOKE_FORM === '1') {
    try {
      await win.loadURL(appServer.url.replace(/\/$/, '') + '/feedback.html?mode=bug');
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const before = await win.webContents.executeJavaScript(`({
        mode: document.getElementById('fbForm') && document.getElementById('fbForm').dataset.mode,
        submitLabel: document.getElementById('fbSubmit') && document.getElementById('fbSubmit').textContent,
        pageValue: document.getElementById('fbPage') && document.getElementById('fbPage').value
      })`);
      await win.webContents.executeJavaScript(`
        (function () {
          document.querySelector('[name="name"]').value = 'Desktop Smoke Test';
          document.querySelector('[name="email"]').value = 'smoke@example.com';
          document.querySelector('[name="subject"]').value = 'Automated app test';
          document.querySelector('[name="message"]').value = 'This report was created by the automated desktop smoke test.';
          document.querySelector('[name="priority"]').value = 'high';
          document.querySelector('[name="steps"]').value = '1. Start app\\n2. Submit form';
          document.querySelector('[name="expected"]').value = 'Report is saved';
          document.querySelector('[name="actual"]').value = 'Everything works';
          document.getElementById('fbForm').requestSubmit();
          return true;
        })()
      `);
      await new Promise((resolve) => setTimeout(resolve, 2500));
      const after = await win.webContents.executeJavaScript(`({
        status: document.getElementById('fbStatus') ? document.getElementById('fbStatus').textContent : '',
        statusClass: document.getElementById('fbStatus') ? document.getElementById('fbStatus').className : '',
        messageValue: document.getElementById('fbMessage') ? document.getElementById('fbMessage').value : null
      })`);
      const list = await win.webContents.executeJavaScript(
        `fetch('/api/reports', { cache: 'no-store' }).then(r => r.json())`
      );
      const latest = (list.reports || [])[0] || null;
      report.formTest = {
        before,
        after,
        reportCount: (list.reports || []).length,
        latest: latest
          ? {
              type: latest.type,
              priority: latest.data && latest.data.priority,
              page: latest.data && latest.data.page,
              subject: latest.data && latest.data.subject,
              forwarded: latest.forwarded,
            }
          : null,
      };
      if (!after.status || !/saved|gespeichert/i.test(after.status) || !latest || latest.type !== 'bug') {
        errors.push({ message: 'Form test failed', source: '/feedback.html?mode=bug', detail: report.formTest });
      }

      // End-to-end check: the report must appear on the desktop reports page.
      await win.loadURL(appServer.url.replace(/\/$/, '') + '/__app/reports.html');
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const ui = await win.webContents.executeJavaScript(`({
        total: document.getElementById('statTotal') ? document.getElementById('statTotal').textContent : null,
        cards: document.querySelectorAll('.report-card').length,
        path: document.getElementById('reportsPath') ? document.getElementById('reportsPath').textContent : null
      })`);
      report.formTest.ui = ui;
      if (ui.total !== '1' || ui.cards !== 1 || !ui.path || ui.path === '…') {
        errors.push({ message: 'Reports page did not show the saved report', source: '/__app/reports.html', detail: ui });
      }
    } catch (err) {
      errors.push({ message: 'Form test crashed: ' + (err && err.message ? err.message : err), source: '/feedback.html?mode=bug' });
    }
  }

  if (process.env.PS334_SMOKE_DOWNLOAD === '1') {
    const downloadDir = process.env.PS334_SMOKE_DOWNLOAD_DIR || path.join(app.getPath('temp'), 'ps334-downloads');
    fs.rmSync(downloadDir, { recursive: true, force: true });
    fs.mkdirSync(downloadDir, { recursive: true });
    report.downloads = {};
    try {
      await win.loadURL(appServer.url.replace(/\/$/, '') + '/tools/qr-gen.html');
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await win.webContents.executeJavaScript(
        `document.getElementById('text').value = 'https://pfandsammler334.de'; gen(); true`
      );
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await win.webContents.executeJavaScript(`download(); true`);
      await new Promise((resolve) => setTimeout(resolve, 3000));

      await win.loadURL(appServer.url.replace(/\/$/, '') + '/tools/tournament.html');
      await new Promise((resolve) => setTimeout(resolve, 1500));
      report.downloads.tournamentState = await win.webContents.executeJavaScript(`
        (function () {
          document.getElementById('players').value = 'Anna\\nBen\\nClara\\nDavid';
          document.getElementById('size').value = '4';
          buildBracket();
          document.getElementById('title').value = 'PS334 Cup';
          const before = {
            status: document.getElementById('status').textContent,
            rounds: state.rounds.length,
            title: state.title
          };
          downloadBracket();
          before.afterStatus = document.getElementById('status').textContent;
          return before;
        })()
      `);
      await new Promise((resolve) => setTimeout(resolve, 3500));

      await win.loadURL(appServer.url.replace(/\/$/, '') + '/__app/reports.html');
      await new Promise((resolve) => setTimeout(resolve, 1800));
      await win.webContents.executeJavaScript(`document.getElementById('exportCsvBtn').click(); true`);
      await new Promise((resolve) => setTimeout(resolve, 3000));

      report.downloads.events = smokeDownloadEvents.slice();
      report.downloads.files = fs
        .readdirSync(downloadDir)
        .map((name) => ({ name, size: fs.statSync(path.join(downloadDir, name)).size }));
      report.downloads.dir = downloadDir;
    } catch (err) {
      errors.push({ message: 'Download test crashed: ' + (err && err.message ? err.message : err) });
    }
    const names = (report.downloads.files || []).map((file) => file.name);
    const pngCount = names.filter((name) => /\.png$/i.test(name)).length;
    const hasPng = pngCount >= 1;
    const hasBracket = pngCount >= 2;
    const hasCsv = names.some((name) => /\.csv$/i.test(name));
    report.downloads.verified = { hasPng, hasBracket, hasCsv };
    if (!hasPng || !hasBracket || !hasCsv) {
      errors.push({ message: 'Download test failed', detail: report.downloads });
    }
  }

  fs.writeFileSync(path.join(outDir, 'smoke-report.json'), JSON.stringify(report, null, 2));
  console.log('[smoke] pages:', results.length, 'errors:', errors.length, 'out:', outDir);
  if (errors.length) console.error(JSON.stringify(errors, null, 2));
  app.exit(errors.length ? 1 : 0);
}

app.whenReady().then(async () => {
  nativeTheme.themeSource = 'dark';

  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    const allowed = new Set(['clipboard-read', 'clipboard-sanitized-write']);
    callback(allowed.has(permission));
  });

  session.defaultSession.on('will-download', (_event, item) => {
    const fileName = item.getFilename() || 'download';
    if (process.env.PS334_SMOKE_DOWNLOAD === '1') {
      const dir = process.env.PS334_SMOKE_DOWNLOAD_DIR || path.join(app.getPath('temp'), 'ps334-downloads');
      fs.mkdirSync(dir, { recursive: true });
      smokeDownloadEvents.push({ event: 'start', fileName });
      item.setSavePath(path.join(dir, fileName));
      item.on('done', (_e, state) => smokeDownloadEvents.push({ event: 'done', fileName, state, bytes: item.getReceivedBytes() }));
      return;
    }
    item.setSaveDialogOptions({
      title: 'Save file',
      defaultPath: path.join(app.getPath('downloads'), fileName),
    });
  });

  appServer = await createAppServer({
    siteDir: siteDirectory(),
    appDir: __dirname,
    userDataDir: appDataDir(),
    appVersion: app.getVersion(),
  });
  reportsDir = appServer.reportsDir;
  currentOrigin = new URL(appServer.url).origin;

  buildMenu();
  createWindow();
  scheduleUpdateCheck(() => BrowserWindow.getFocusedWindow() || mainWindow);
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', async (event) => {
  if (quitting) return;
  quitting = true;
  if (appServer) {
    event.preventDefault();
    try {
      await appServer.close();
    } catch (_) {
      /* ignore */
    }
    appServer = null;
    app.quit();
  }
});

ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  platform: process.platform,
  userData: appDataDir(),
  reportsDir,
  desktop: true,
  siteUrl: appServer ? appServer.url : null,
}));

ipcMain.handle('reports:openFolder', async () => {
  if (!reportsDir) return { ok: false };
  const error = await shell.openPath(reportsDir);
  return { ok: !error, error: error || null };
});

ipcMain.handle('shell:openExternal', (_event, url) => ({ ok: openExternal(String(url || '')) }));

ipcMain.handle('app:openAppData', async () => {
  const error = await shell.openPath(appDataDir());
  return { ok: !error, error: error || null };
});

ipcMain.handle('app:openSite', (_event, route) => {
  const safeRoute = String(route || '/');
  if (!safeRoute.startsWith('/')) return { ok: false };
  navigate(safeRoute);
  return { ok: true };
});
