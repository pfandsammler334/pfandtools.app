'use strict';

/**
 * Local application server for PS334 Tools.
 *
 * Serves the static website from disk on 127.0.0.1 and emulates the two PHP
 * endpoints (feedback + contact) so the desktop app works completely offline.
 * Every submission is stored as a JSON file in the app's userData folder and
 * optionally forwarded to the live website in the background.
 */

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
};

const MAX_BODY = 1024 * 1024;
const REMOTE_API_BASE = process.env.PS334_API_BASE || 'https://pfandsammler334.de';
const FORWARD_ENABLED = process.env.PS334_NO_FORWARD !== '1';

const TEXT = {
  en: {
    saved:
      'Thanks! Your message was saved on this PC. It will be sent to pfandsammler334.de in the background.',
    savedBug:
      'Thanks! The bug report was saved on this PC. It will be sent to pfandsammler334.de in the background.',
    savedContact:
      'Thanks! Your message was saved on this PC. It will be sent to pfandsammler334.de in the background.',
    name: 'Please enter your name (max. 120 characters).',
    email: 'Please enter a valid email address.',
    emailRequired: 'Please enter a valid email address.',
    message: 'Please describe your message (max. 10,000 characters).',
    subject: 'The subject is too long (max. 200 characters).',
    page: 'Invalid page information.',
    browser: 'Invalid browser information.',
    rating: 'Invalid rating.',
    priority: 'Invalid priority.',
    steps: 'Too much text in the steps field.',
    expected: 'Too much text in the expected behaviour field.',
    actual: 'Too much text in the actual behaviour field.',
    tooLarge: 'The request is too large.',
    tooFast: 'Please wait a moment before submitting again.',
    invalidJson: 'Invalid JSON data.',
    method: 'Only POST requests are allowed.',
    notFound: 'Not found.',
    deleteMissing: 'Report not found.',
    contactEmail: 'Please enter a valid email address for contact requests.',
  },
  de: {
    saved:
      'Danke! Deine Nachricht wurde auf diesem PC gespeichert und wird im Hintergrund an pfandsammler334.de gesendet.',
    savedBug:
      'Danke! Der Bug wurde auf diesem PC gespeichert und wird im Hintergrund an pfandsammler334.de gesendet.',
    savedContact:
      'Danke! Deine Nachricht wurde auf diesem PC gespeichert und wird im Hintergrund an pfandsammler334.de gesendet.',
    name: 'Bitte gib einen Namen an (max. 120 Zeichen).',
    email: 'Bitte gib eine gültige E-Mail-Adresse an.',
    emailRequired: 'Bitte gib eine gültige E-Mail-Adresse an.',
    message: 'Bitte beschreibe deine Meldung (max. 10.000 Zeichen).',
    subject: 'Der Betreff ist zu lang (max. 200 Zeichen).',
    page: 'Ungültige Angaben zur Seite.',
    browser: 'Ungültige Angaben zum Browser.',
    rating: 'Ungültige Bewertung.',
    priority: 'Ungültige Priorität.',
    steps: 'Zu viel Text im Feld für die Schritte.',
    expected: 'Zu viel Text im Feld für das erwartete Verhalten.',
    actual: 'Zu viel Text im Feld für das tatsächliche Verhalten.',
    tooLarge: 'Die Anfrage ist zu groß.',
    tooFast: 'Bitte warte einen Moment, bevor du erneut sendest.',
    invalidJson: 'Ungültige JSON-Daten.',
    method: 'Nur POST-Anfragen sind erlaubt.',
    notFound: 'Nicht gefunden.',
    deleteMissing: 'Meldung nicht gefunden.',
    contactEmail: 'Bitte gib eine gültige E-Mail-Adresse für Kontaktanfragen an.',
  },
};

function text(lang, key) {
  return (TEXT[lang] && TEXT[lang][key]) || TEXT.en[key] || key;
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(data), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

function sendText(res, status, body, type = 'text/plain; charset=utf-8', extraHeaders = {}) {
  const buf = Buffer.from(body, 'utf8');
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': buf.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(buf);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('too large'), { code: 'TOO_LARGE' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function field(data, key, max) {
  const value = data && data[key] != null ? data[key] : '';
  const str = typeof value === 'string' ? value : String(value);
  return str.trim().slice(0, max == null ? 10000 : max);
}

function len(value) {
  return Array.from(String(value)).length;
}

function safeString(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

// The app server uses a random localhost port. Store only the path of local
// pages so "Open page" still works after a restart (when the port changed).
function normalizePage(value) {
  try {
    const url = new URL(value);
    if (['127.0.0.1', 'localhost', '::1'].includes(url.hostname)) {
      return (url.pathname || '/') + (url.search || '');
    }
  } catch (_) {
    /* not a URL */
  }
  return value;
}

function makeMessages(lang) {
  return {
    name: text(lang, 'name'),
    email: text(lang, 'email'),
    emailRequired: text(lang, 'contactEmail'),
    message: text(lang, 'message'),
    subject: text(lang, 'subject'),
    page: text(lang, 'page'),
    browser: text(lang, 'browser'),
    rating: text(lang, 'rating'),
    priority: text(lang, 'priority'),
    steps: text(lang, 'steps'),
    expected: text(lang, 'expected'),
    actual: text(lang, 'actual'),
  };
}

function validateSubmission(raw) {
  const lang = raw && raw.lang === 'de' ? 'de' : 'en';
  const errors = makeMessages(lang);
  const isContact = raw && raw.mode === 'contact';
  const type = isContact ? 'contact' : raw && raw.type === 'bug' ? 'bug' : 'feedback';

  const data = {
    type,
    name: field(raw, 'name', 120),
    email: field(raw, 'email', 200),
    subject: field(raw, 'subject', 200),
    message: field(raw, 'message', 10000),
    page: field(raw, 'page', 500),
    browser: field(raw, 'browser', 500),
    rating: field(raw, 'rating', 1),
    priority: field(raw, 'priority', 10),
    steps: field(raw, 'steps', 4000),
    expected: field(raw, 'expected', 2000),
    actual: field(raw, 'actual', 2000),
    website: field(raw, 'website', 200),
  };

  if (data.website !== '') {
    return { honeypot: true, data, type, lang, errors: null };
  }

  data.page = normalizePage(data.page);

  const issues = {};
  if (data.name === '' || len(data.name) > 120) issues.name = errors.name;
  if (data.email !== '' && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email) || len(data.email) > 200)) {
    issues.email = errors.email;
  }
  if (isContact && data.email === '') issues.email = errors.emailRequired;
  if (data.message === '' || len(data.message) > 10000) issues.message = errors.message;
  if (len(data.subject) > 200) issues.subject = errors.subject;
  if (len(data.page) > 500) issues.page = errors.page;
  if (len(data.browser) > 500) issues.browser = errors.browser;
  if (data.rating !== '' && !['1', '2', '3', '4', '5'].includes(data.rating)) issues.rating = errors.rating;
  if (data.priority !== '' && !['low', 'medium', 'high'].includes(data.priority)) {
    issues.priority = errors.priority;
  }
  if (len(data.steps) > 4000) issues.steps = errors.steps;
  if (len(data.expected) > 2000) issues.expected = errors.expected;
  if (len(data.actual) > 2000) issues.actual = errors.actual;

  return {
    honeypot: false,
    type,
    lang,
    data,
    errors: Object.keys(issues).length ? issues : null,
  };
}

function safeFileName(iso) {
  return iso.replace(/[:.]/g, '-');
}

async function listReports(reportsDir) {
  let entries = [];
  try {
    entries = await fsp.readdir(reportsDir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  const reports = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
    try {
      const raw = await fsp.readFile(path.join(reportsDir, entry.name), 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && parsed.id) reports.push(parsed);
    } catch (_) {
      /* ignore corrupt files */
    }
  }
  reports.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return reports;
}

function toCsv(reports) {
  const columns = [
    'createdAt',
    'type',
    'status',
    'priority',
    'name',
    'email',
    'subject',
    'message',
    'rating',
    'steps',
    'expected',
    'actual',
    'page',
    'browser',
    'forwarded',
    'forwardError',
    'id',
  ];
  const escape = (value) => {
    const str = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    return '"' + str.replace(/"/g, '""').replace(/\r?\n/g, '\r\n') + '"';
  };
  const rows = [columns.join(',')];
  for (const report of reports) {
    const data = report.data || {};
    rows.push(
      columns
        .map((key) => {
          if (key === 'id' || key === 'forwarded' || key === 'forwardError' || key === 'status' || key === 'createdAt') {
            return escape(report[key]);
          }
          return escape(data[key]);
        })
        .join(',')
    );
  }
  return '\uFEFF' + rows.join('\r\n');
}

function createAppServer(options) {
  const siteDir = path.resolve(options.siteDir);
  const appDir = path.resolve(options.appDir);
  const userDataDir = path.resolve(options.userDataDir);
  const appVersion = options.appVersion || '1.0.0';
  const reportsDir = path.join(userDataDir, 'reports');
  const rateLimit = new Map();
  fs.mkdirSync(reportsDir, { recursive: true });

  async function saveReport(payload) {
    await fsp.mkdir(reportsDir, { recursive: true });
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const fileName = `${safeFileName(createdAt)}_${id.slice(0, 8)}.json`;
    const record = {
      id,
      type: payload.type,
      createdAt,
      appVersion,
      source: 'PS334 Tools Desktop',
      platform: process.platform,
      status: payload.type === 'bug' ? 'open' : 'new',
      forwarded: false,
      forwardError: null,
      lang: payload.lang,
      data: payload.data,
    };
    await fsp.writeFile(path.join(reportsDir, fileName), JSON.stringify(record, null, 2), 'utf8');
    return record;
  }

  async function forwardReport(record) {
    if (!FORWARD_ENABLED) return;
    const endpoint = record.type === 'contact' ? '/api/contact.php' : '/api/feedback.php';
    const body = JSON.stringify({
      ...record.data,
      lang: record.lang,
      source: 'PS334 Tools Desktop',
      appVersion: record.appVersion,
      platform: record.platform,
    });
    try {
      const res = await fetch(REMOTE_API_BASE.replace(/\/$/, '') + endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body,
        signal: AbortSignal.timeout(8000),
      });
      let result = {};
      try {
        result = await res.json();
      } catch (_) {
        /* ignore non-JSON */
      }
      record.forwarded = res.ok && result && result.ok === true;
      record.forwardError = record.forwarded ? null : `${res.status} ${result.error || res.statusText || 'request failed'}`.trim();
    } catch (err) {
      record.forwarded = false;
      record.forwardError = err && err.message ? err.message : 'network error';
    }
    try {
      const fileName = `${safeFileName(record.createdAt)}_${record.id.slice(0, 8)}.json`;
      await fsp.writeFile(path.join(reportsDir, fileName), JSON.stringify(record, null, 2), 'utf8');
    } catch (_) {
      /* report already saved; forwarding state is best effort */
    }
  }

  async function handleApi(req, res, pathname) {
    if (pathname === '/api/feedback.php' || pathname === '/api/contact.php') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: text('en', 'method') });
        return true;
      }
      let raw;
      try {
        const body = await readBody(req);
        raw = JSON.parse(body || '{}');
      } catch (err) {
        if (err && err.code === 'TOO_LARGE') {
          sendJson(res, 413, { ok: false, error: text('en', 'tooLarge') });
        } else {
          sendJson(res, 400, { ok: false, error: text('en', 'invalidJson') });
        }
        return true;
      }

      const lang = raw && raw.lang === 'de' ? 'de' : 'en';

      if (pathname === '/api/contact.php') raw.mode = 'contact';
      const result = validateSubmission(raw);

      if (result.honeypot) {
        sendJson(res, 200, { ok: true, message: text(lang, 'saved') });
        return true;
      }
      if (result.errors) {
        sendJson(res, 422, { ok: false, errors: result.errors });
        return true;
      }

      const now = Date.now();
      const last = rateLimit.get('last') || 0;
      if (now - last < 3000) {
        sendJson(res, 429, { ok: false, error: text(lang, 'tooFast') });
        return true;
      }
      rateLimit.set('last', now);

      const record = await saveReport({ ...result, data: { ...result.data } });
      const message = result.type === 'bug' ? text(lang, 'savedBug') : text(lang, 'savedContact');
      sendJson(res, 200, { ok: true, id: record.id, stored: true, message });

      // Send to the live site in the background. Offline? No problem - the
      // report already exists locally and stays available in the Reports page.
      forwardReport(record).catch(() => {});
      return true;
    }

    if (pathname === '/api/reports' && req.method === 'GET') {
      const reports = await listReports(reportsDir);
      sendJson(res, 200, { ok: true, reports });
      return true;
    }

    if (pathname === '/api/reports/export' && req.method === 'GET') {
      const url = new URL(req.url, 'http://127.0.0.1');
      const format = (url.searchParams.get('format') || 'json').toLowerCase();
      const reports = await listReports(reportsDir);
      const stamp = new Date().toISOString().slice(0, 10);
      if (format === 'csv') {
        const csv = toCsv(reports);
        sendText(res, 200, csv, 'text/csv; charset=utf-8', {
          'Content-Disposition': `attachment; filename="ps334-reports-${stamp}.csv"`,
        });
      } else {
        sendText(res, 200, JSON.stringify({ exportedAt: new Date().toISOString(), reports }, null, 2), 'application/json; charset=utf-8', {
          'Content-Disposition': `attachment; filename="ps334-reports-${stamp}.json"`,
        });
      }
      return true;
    }

    if (pathname.startsWith('/api/reports/') && req.method === 'DELETE') {
      const id = decodeURIComponent(pathname.slice('/api/reports/'.length));
      const reports = await listReports(reportsDir);
      const report = reports.find((r) => r.id === id);
      if (!report) {
        sendJson(res, 404, { ok: false, error: text('en', 'deleteMissing') });
        return true;
      }
      const fileName = `${safeFileName(report.createdAt)}_${report.id.slice(0, 8)}.json`;
      try {
        await fsp.unlink(path.join(reportsDir, fileName));
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
      }
      sendJson(res, 200, { ok: true });
      return true;
    }

    if (pathname === '/api/app-info' && req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        app: 'PS334 Tools',
        version: appVersion,
        platform: process.platform,
        reportsDir,
        desktop: true,
        forwarding: FORWARD_ENABLED,
        remote: REMOTE_API_BASE,
      });
      return true;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { ok: false, error: text('en', 'notFound') });
      return true;
    }

    return false;
  }

  async function serveFile(res, filePath, status = 200, noStore = false) {
    let stat;
    try {
      stat = await fsp.stat(filePath);
    } catch (_) {
      return false;
    }
    if (stat.isDirectory()) return serveFile(res, path.join(filePath, 'index.html'), status, noStore);
    const ext = path.extname(filePath).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': type,
      'Content-Length': stat.size,
      'Cache-Control': noStore ? 'no-store' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    };
    if (ext === '.html') {
      // The site uses inline event handlers, so 'unsafe-inline' is required.
      // Everything else (scripts, fonts, images) stays restricted to known sources.
      headers['Content-Security-Policy'] =
        "default-src 'self'; base-uri 'self'; object-src 'none'; " +
        "script-src 'self' 'unsafe-inline'; " +
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
        "font-src 'self' https://fonts.gstatic.com data:; " +
        "img-src 'self' data: blob:; " +
        // The Discord webhook tester may POST to any webhook URL, so allow
        // network requests over http(s) while keeping everything else local.
        "connect-src 'self' http: https:; form-action 'self'; frame-ancestors 'none'";
    }
    res.writeHead(status, headers);
    if (res.req && res.req.method === 'HEAD') {
      res.end();
      return true;
    }
    fs.createReadStream(filePath)
      .on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      })
      .pipe(res);
    return true;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch (_) {
        sendText(res, 400, 'Bad request');
        return;
      }
      if (pathname.includes('\0')) {
        sendText(res, 400, 'Bad request');
        return;
      }

      if (await handleApi(req, res, pathname)) return;

      if (pathname === '/__app' || pathname === '/__app/') pathname = '/__app/reports.html';
      if (pathname === '/__app/reports.html') {
        const ok = await serveFile(res, path.join(appDir, 'reports.html'), 200, true);
        if (!ok) sendText(res, 500, 'Reports page missing');
        return;
      }
      if (pathname === '/__app/logo.svg') {
        const ok = await serveFile(res, path.join(appDir, 'assets', 'logo.svg'), 200, true);
        if (!ok) sendText(res, 404, 'Not found');
        return;
      }

      if (pathname === '/' || pathname === '') pathname = '/index.html';

      const relative = pathname.replace(/^[/\\]+/, '');
      const filePath = path.resolve(siteDir, relative);
      const root = siteDir.endsWith(path.sep) ? siteDir : siteDir + path.sep;
      if (filePath !== siteDir && !filePath.startsWith(root)) {
        sendText(res, 403, 'Forbidden');
        return;
      }

      let served = await serveFile(res, filePath);
      if (!served && !path.extname(filePath)) {
        served = await serveFile(res, filePath + '.html');
      }
      if (!served) {
        const notFound = path.join(siteDir, '404.html');
        const ok = await serveFile(res, notFound, 404, true);
        if (!ok) sendText(res, 404, 'Not found');
      }
    } catch (err) {
      console.error('[server]', err);
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'Internal error' });
      else res.end();
    }
  });

  server.keepAliveTimeout = 2000;

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({
        port,
        url: `http://127.0.0.1:${port}/`,
        reportsDir,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
            if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
          }),
      });
    });
  });
}

module.exports = { createAppServer };
