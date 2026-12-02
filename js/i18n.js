/* i18n helper: loads lang/{code}.json and applies data-i18n attributes */
(function () {
  const STORAGE_KEY = 'ps334_lang';
  const DEFAULT_LANG = 'de';
  const SUPPORTED = ['de', 'en'];

  let current = DEFAULT_LANG;
  let dict = {};

  function detect() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && SUPPORTED.includes(saved)) return saved;
    const nav = (navigator.language || '').toLowerCase().slice(0, 2);
    return SUPPORTED.includes(nav) ? nav : DEFAULT_LANG;
  }

  async function load(lang) {
    if (!SUPPORTED.includes(lang)) lang = DEFAULT_LANG;
    try {
      const res = await fetch(`/lang/${lang}.json?v=6`);
      dict = await res.json();
      current = lang;
      localStorage.setItem(STORAGE_KEY, lang);
      document.documentElement.lang = lang;
      apply();
      window.dispatchEvent(new CustomEvent('langchange', { detail: { lang } }));
    } catch (e) {
      console.error('i18n load failed', e);
    }
  }

  function t(key, fallback) {
    const parts = key.split('.');
    let v = dict;
    for (const p of parts) { if (v && typeof v === 'object') v = v[p]; else { v = undefined; break; } }
    return (typeof v === 'string') ? v : (fallback || key);
  }

  function apply() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      const val = t(key);
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
        if (el.hasAttribute('placeholder')) el.placeholder = val;
      } else {
        el.textContent = val;
      }
    });
    document.querySelectorAll('[data-i18n-html]').forEach(el => {
      el.innerHTML = t(el.getAttribute('data-i18n-html'));
    });
    document.querySelectorAll('[data-i18n-attr]').forEach(el => {
      // format: "attr:key,attr2:key2"
      el.getAttribute('data-i18n-attr').split(',').forEach(pair => {
        const [attr, key] = pair.split(':');
        el.setAttribute(attr, t(key));
      });
    });
  }

  window.i18n = { load, t, apply, get lang() { return current; }, supported: SUPPORTED };
  window.tr = (key, fallback) => t(key, fallback);

  // Auto-init on DOM ready
  document.addEventListener('DOMContentLoaded', () => load(detect()));
})();