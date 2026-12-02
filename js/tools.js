/* Tool registry loader + filter/search rendering */
(function () {
  let tools = [];
  let activeCat = 'all';
  let query = '';

  const CATS = {
    all: 'Alle',
    gaming: 'Gaming',
    alltag: 'Alltag',
    dev: 'Dev',
    discord: 'Discord',
    pfandshare: 'PfandShare',
  };

  async function load() {
    try {
      const res = await fetch('/data/tools.json?v=3');
      tools = await res.json();
    } catch (e) {
      console.error('tools load failed', e);
      tools = [];
    }
  }

  function tr(key, fallback) {
    return (window.i18n && window.i18n.t) ? window.i18n.t(key, fallback) : fallback;
  }

  function catLabel(cat) {
    // Try i18n first
    const key = 'cats.' + cat;
    const v = tr(key, CATS[cat]);
    return v === key ? (CATS[cat] || cat) : v;
  }

  function isEnglish() {
    return !!(window.i18n && window.i18n.lang === 'en');
  }

  function titleOf(t) { return (isEnglish() && t.titleEn) ? t.titleEn : t.title; }
  function descOf(t) { return (isEnglish() && t.descEn) ? t.descEn : (t.desc || ''); }

  function filtered() {
    return tools.filter(t => {
      if (activeCat !== 'all' && t.category !== activeCat) return false;
      if (!query) return true;
      const q = query.toLowerCase();
      return (titleOf(t) + ' ' + descOf(t) + ' ' + (t.tags || []).join(' ')).toLowerCase().includes(q);
    });
  }

  function renderGrid(container) {
    if (!container) return;
    const list = filtered();
    if (!list.length) {
      container.innerHTML = `<div class="card text-center" style="grid-column:1/-1;padding:40px;color:var(--text-muted)">${tr('tools.noResults', 'Keine Tools gefunden.')}</div>`;
      return;
    }
    container.innerHTML = list.map((t, i) => `
      <a class="card tool-card" data-cat="${t.category}" href="${t.url}" ${t.external ? 'target="_blank" rel="noopener"' : ''}>
        <span class="tool-index">${String(i + 1).padStart(2, '0')}</span>
        <div class="tool-head">
          <div class="tool-icon">${t.icon || 'TL'}</div>
          <div>
            <div class="tool-title">${titleOf(t)}</div>
            <span class="tool-cat">${catLabel(t.category)}</span>
          </div>
        </div>
        <div class="tool-desc">${descOf(t)}</div>
        <div class="tool-foot">
          <span>${t.external ? tr('tools.external', 'Extern') : tr('tools.local', 'Lokal')}</span>
          <span class="arrow">→</span>
        </div>
      </a>
    `).join('');
  }

  function renderFilters(container) {
    if (!container) return;
    const cats = ['all', ...new Set(tools.map(t => t.category))];
    container.innerHTML = cats.map(c => `
      <button class="filter-btn ${c === activeCat ? 'active' : ''}" data-cat="${c}">${catLabel(c)}</button>
    `).join('');
    container.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        activeCat = btn.dataset.cat;
        container.querySelectorAll('.filter-btn').forEach(b => b.classList.toggle('active', b === btn));
        renderAll();
      });
    });
  }

  function renderAll() {
    renderFilters(document.querySelector('[data-tools-filters]'));
    renderGrid(document.querySelector('[data-tools-grid]'));
  }

  async function init() {
    await load();
    const search = document.querySelector('[data-tools-search]');
    if (search) {
      search.addEventListener('input', e => { query = e.target.value; renderGrid(document.querySelector('[data-tools-grid]')); });
    }
    renderAll();
    window.addEventListener('langchange', renderAll);
  }

  window.toolsModule = { init, load, filtered, renderAll };
  function tryInit() {
    if (document.querySelector('[data-tools-grid]')) init();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', tryInit);
  } else {
    tryInit();
  }
})();