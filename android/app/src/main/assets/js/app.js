/* App core: theme toggle, top-bar controls, menu panel, active link highlighting */
(function () {
  const THEME_KEY = 'ps334_theme';
  const DISCORD = 'https://discord.gg/MUBEucC3C2';

  const ICON_SUN =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.66 6.34l1.41-1.41"/>' +
    '</svg>';
  const ICON_MOON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>' +
    '</svg>';
  const ICON_DISCORD =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.2a18.3 18.3 0 0 0-5.6 0L8.6 3a19.8 19.8 0 0 0-4.9 1.4C.6 9.1-.3 13.7.2 18.2a20 20 0 0 0 6 3l1.3-2.1a12.8 12.8 0 0 1-2.1-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4a12.8 12.8 0 0 1-2.1 1l1.3 2.1a20 20 0 0 0 6-3c.6-5.2-.7-9.7-3.5-13.8zM8.1 15.3c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.1 1.1 2.1 2.4-.9 2.4-2.1 2.4zm7.8 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.1 1.1 2.1 2.4-.9 2.4-2.1 2.4z"/></svg>';
  const ICON_FEEDBACK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M21 11.5a8 8 0 0 1-8 8 9 9 0 0 1-3.8-.8L4 20l1.4-4.2A8 8 0 1 1 21 11.5z"/>' +
    '<path d="M8.5 11.5h7M8.5 8h4"/></svg>';

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
    const icon = theme === 'dark' ? ICON_SUN : ICON_MOON;
    document.querySelectorAll('.theme-toggle, .menu-theme').forEach(btn => { btn.innerHTML = icon; });
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved || (prefersDark ? 'dark' : 'light'));
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'dark';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  }

  function tr(key, fallback) {
    return (window.i18n && window.i18n.t) ? window.i18n.t(key, fallback) : fallback;
  }

  function highlightActive() {
    const path = location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.nav-links a, .menu-panel a').forEach(a => {
      const href = (a.getAttribute('href') || '').split('/').pop().split('#')[0];
      if (href === path || (path === '' && href === 'index.html')) a.classList.add('active');
    });
  }

  function updateLangLabel(lang) {
    document.querySelectorAll('.lang-switch button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.lang === lang);
    });
  }

  function cycleLang() {
    const cur = (window.i18n && window.i18n.lang) ? window.i18n.lang : 'de';
    const next = cur === 'de' ? 'en' : 'de';
    if (window.i18n) window.i18n.load(next);
  }

  function buildNav() {
    const navInner = document.querySelector('.nav-inner');
    if (!navInner) return;

    // Brand: custom mark + wordmark
    const brand = navInner.querySelector('.brand');
    if (brand) {
      brand.innerHTML =
        '<img class="brand-mark" src="/img/logo.svg" alt="" />' +
        '<span class="brand-text"><span class="brand-name">Pfandsammler</span><span class="brand-badge">334</span></span>';
    }

    // Remove legacy controls / stray drawer / previous controls
    document.querySelectorAll('.nav-actions, .mobile-drawer, .nav-tools').forEach(el => el.remove());

    // Main links (also fixes tool pages that only had Home/Tools)
    let links = navInner.querySelector('.nav-links');
    if (!links) {
      links = document.createElement('div');
      links.className = 'nav-links';
      navInner.appendChild(links);
    }
    links.innerHTML =
      '<a href="/" data-i18n="nav.home">Home</a>' +
      '<a href="/tools.html" data-i18n="nav.tools">Tools</a>' +
      '<a href="/about.html" data-i18n="nav.about">Über mich</a>' +
      '<a class="nav-discord" href="' + DISCORD + '" target="_blank" rel="noopener">Discord <span aria-hidden="true">↗</span></a>';

    // Desktop-only entry point to the local reports/bug tracker.
    if (window.ps334Desktop && window.ps334Desktop.isDesktop) {
      const reportsLink = document.createElement('a');
      reportsLink.href = '/__app/reports.html';
      reportsLink.setAttribute('data-i18n', 'nav.reports');
      reportsLink.textContent = tr('nav.reports', 'Reports');
      links.appendChild(reportsLink);
    }

    // Top-bar controls: language + theme + (mobile) menu
    const tools = document.createElement('div');
    tools.className = 'nav-tools';
    tools.innerHTML =
      '<div class="lang-switch" role="group" aria-label="' + tr('menu.language', 'Sprache') + '">' +
        '<button type="button" data-lang="de">DE</button>' +
        '<button type="button" data-lang="en">EN</button>' +
      '</div>' +
      '<button type="button" class="nav-icon theme-toggle" onclick="toggleTheme()" aria-label="' + tr('menu.design', 'Design') + '"></button>' +
      '<button type="button" class="nav-icon menu-btn" aria-label="' + tr('menu.title', 'Menü') + '" aria-expanded="false" aria-controls="siteMenu">☰</button>';
    navInner.appendChild(tools);

    tools.querySelectorAll('.lang-switch button').forEach(btn => {
      btn.addEventListener('click', () => {
        if (window.i18n && window.i18n.lang !== btn.dataset.lang) window.i18n.load(btn.dataset.lang);
      });
    });

    // Menu panel (mobile navigation)
    const backdrop = document.createElement('div');
    backdrop.className = 'menu-backdrop';
    backdrop.setAttribute('data-menu-close', '');

    const panel = document.createElement('aside');
    panel.className = 'menu-panel';
    panel.id = 'siteMenu';
    panel.setAttribute('aria-label', tr('menu.title', 'Menü'));
    panel.innerHTML =
      '<div class="menu-head">' +
        '<strong data-i18n="menu.title">Menü</strong>' +
        '<button type="button" class="nav-icon" data-menu-close aria-label="' + tr('menu.close', 'Schließen') + '">✕</button>' +
      '</div>' +
      '<nav class="menu-section" aria-label="Navigation">' +
        '<h4 data-i18n="menu.navigation">Navigation</h4>' +
        '<a href="/" data-i18n="nav.home">Home</a>' +
        '<a href="/tools.html" data-i18n="nav.tools">Tools</a>' +
        '<a href="/about.html" data-i18n="nav.about">Über mich</a>' +
        '<a href="/privacy.html" data-i18n="nav.privacy">Datenschutz</a>' +
        '<a href="/imprint.html" data-i18n="nav.imprint">Impressum</a>' +
        '<a href="/imprint.html#kontakt" data-i18n="nav.contact">Kontakt</a>' +
        '<a href="/feedback.html" data-i18n="nav.feedback">Feedback & Bugs</a>' +
        (window.ps334Desktop && window.ps334Desktop.isDesktop
          ? '<a href="/__app/reports.html" data-i18n="nav.reports">Reports</a>'
          : '') +
      '</nav>' +
      '<a class="menu-join" href="' + DISCORD + '" target="_blank" rel="noopener">' +
        '<span class="menu-join-icon">' + ICON_DISCORD + '</span>' +
        '<span><strong data-i18n="menu.join">Discord joinen</strong><small data-i18n="menu.joinNote">Community, Updates, Feedback</small></span>' +
      '</a>';

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    panel.setAttribute('inert', '');

    const menuBtn = tools.querySelector('.menu-btn');
    function close() {
      panel.classList.remove('open');
      backdrop.classList.remove('open');
      panel.setAttribute('inert', '');
      menuBtn.setAttribute('aria-expanded', 'false');
    }
    function open() {
      panel.classList.add('open');
      backdrop.classList.add('open');
      panel.removeAttribute('inert');
      menuBtn.setAttribute('aria-expanded', 'true');
    }
    menuBtn.addEventListener('click', () => panel.classList.contains('open') ? close() : open());
    panel.querySelectorAll('a').forEach(a => a.addEventListener('click', close));
    document.querySelectorAll('[data-menu-close]').forEach(el => el.addEventListener('click', close));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

    updateLangLabel(window.i18n ? window.i18n.lang : 'de');
  }

  function ensureFooter() {
    if (document.querySelector('.footer')) return;
    const footer = document.createElement('footer');
    footer.className = 'footer';
    footer.innerHTML =
      '<div class="container"><div class="footer-bottom">' +
        '<span data-i18n="footer.copyright">© 2026 Pfandsammler 334</span>' +
        '<span><a href="/feedback.html" data-i18n="nav.feedback">Feedback &amp; Bugs</a> · ' +
        '<a href="/imprint.html" data-i18n="nav.imprint">Impressum</a> · ' +
        '<a href="/privacy.html" data-i18n="nav.privacy">Datenschutz</a></span>' +
      '</div></div>';
    document.body.appendChild(footer);
  }

  function addFeedbackLinks() {
    document.querySelectorAll('.footer').forEach(footer => {
      if (footer.querySelector('a[href="/feedback.html"]')) return;
      const linkTitle = [...footer.querySelectorAll('.footer-col-title')]
        .find(title => /^links$/i.test(title.textContent.trim()));
      const host = linkTitle ? linkTitle.parentElement : footer.querySelector('.footer-bottom');
      if (!host) return;
      const link = document.createElement('a');
      link.href = '/feedback.html';
      link.setAttribute('data-i18n', 'nav.feedback');
      link.textContent = tr('nav.feedback', 'Feedback & Bugs');
      host.appendChild(link);
    });
  }

  function addFeedbackButton() {
    if ((location.pathname.split('/').pop() || '') === 'feedback.html') return;
    const link = document.createElement('a');
    link.className = 'feedback-fab';
    link.href = '/feedback.html?page=' + encodeURIComponent(location.href);
    link.setAttribute('aria-label', tr('feedback.fabLabel', 'Feedback oder Bug melden'));
    link.innerHTML = ICON_FEEDBACK + '<span>' + tr('nav.feedback', 'Feedback & Bugs') + '</span>';
    document.body.appendChild(link);
  }

  window.toggleTheme = toggleTheme;
  window.cycleLang = cycleLang;
  document.addEventListener('DOMContentLoaded', () => {
    buildNav();
    initTheme();
    highlightActive();
    ensureFooter();
    addFeedbackLinks();
    addFeedbackButton();
    if (window.i18n) updateLangLabel(window.i18n.lang);
  });
  window.addEventListener('langchange', e => {
    updateLangLabel(e.detail.lang);
    if (window.i18n && window.i18n.apply) window.i18n.apply();
    const fab = document.querySelector('.feedback-fab');
    if (fab) {
      fab.setAttribute('aria-label', tr('feedback.fabLabel', 'Feedback oder Bug melden'));
      const label = fab.querySelector('span');
      if (label) label.textContent = tr('nav.feedback', 'Feedback & Bugs');
    }
  });
})();
