// Prototype bar for concepts B and C: switch concept, page and theme.
// Load in <head> (no defer) so the theme is set before first paint.
// URL params: ?theme=light|dark|auto&bar=0
(() => {
  const params = new URLSearchParams(location.search);
  const root = document.documentElement;
  let theme = params.get('theme') || localStorage.getItem('way2-theme') || 'auto';
  if (params.get('bar') === '0') root.dataset.bar = '0';

  function apply() {
    const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    root.dataset.theme = dark ? 'dark' : 'light';
    localStorage.setItem('way2-theme', theme);
    document.querySelectorAll('[data-theme-set]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeSet === theme)));
  }
  apply();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);

  const CONCEPTS = {
    a: { label: 'A Oversikt', dir: 'a-oversikt', pages: { hjem: '01-hjem.html', person: '02-person.html', gaver: '03-gaver.html' } },
    b: { label: 'B Journal', dir: 'b-journal', pages: { hjem: 'hjem.html', person: 'person.html' } },
    c: { label: 'C Krets', dir: 'c-krets', pages: { hjem: 'hjem.html', person: 'person.html' } },
  };

  document.addEventListener('DOMContentLoaded', () => {
    const { concept, page } = document.body.dataset;
    const here = CONCEPTS[concept];
    const css = `
      .cbar { position: sticky; top: 0; z-index: 100; display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
        padding: 6px 16px; background: #1d1a33; color: #e9e6ff; font: 500 12px/1.4 Inter, system-ui, sans-serif; }
      .cbar b { letter-spacing: .04em; text-transform: uppercase; font-size: 11px; opacity: .8; }
      .cbar a { opacity: .75; padding: 2px 7px; border-radius: 6px; color: inherit; text-decoration: none; }
      .cbar a[aria-current="page"] { opacity: 1; background: rgba(255,255,255,.14); }
      .cbar .seg { display: inline-flex; background: rgba(255,255,255,.1); border-radius: 7px; padding: 2px; }
      .cbar .seg a, .cbar .seg button { padding: 2px 8px; border-radius: 5px; color: #e9e6ff; opacity: .7; font: inherit; background: none; border: 0; cursor: pointer; }
      .cbar .seg [aria-current="page"], .cbar .seg [aria-pressed="true"] { background: #fff; color: #1d1a33; opacity: 1; }
      .cbar .spacer { flex: 1; }
      html[data-bar="0"] .cbar { display: none; }`;
    const conceptLinks = Object.entries(CONCEPTS).map(([k, c]) => {
      const target = c.pages[page] || c.pages.hjem;
      return `<a href="../${c.dir}/${target}"${k === concept ? ' aria-current="page"' : ''}>${c.label}</a>`;
    }).join('');
    const pageLinks = Object.entries(here.pages).map(([k, f]) =>
      `<a href="${f}"${k === page ? ' aria-current="page"' : ''}>${k[0].toUpperCase() + k.slice(1)}</a>`).join('');
    document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
    document.body.insertAdjacentHTML('afterbegin', `
      <div class="cbar">
        <b>Utkast v2</b><a href="../index.html">Alle</a>
        <span class="seg">${conceptLinks}</span>
        ${pageLinks}
        <span class="spacer"></span>
        <span class="seg"><button data-theme-set="light">Lys</button><button data-theme-set="dark">Mørk</button><button data-theme-set="auto">Auto</button></span>
      </div>`);
    document.addEventListener('click', e => {
      const b = e.target.closest('[data-theme-set]');
      if (b) { theme = b.dataset.themeSet; apply(); }
    });
    apply();
    if (window.lucide) window.lucide.createIcons();
    document.dispatchEvent(new CustomEvent('proto-ready'));
  });
})();
