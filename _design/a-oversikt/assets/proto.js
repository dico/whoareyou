// WhoareYou v2 — prototype glue: direction/theme switch, shell (sidebar, top bar, bottom bar), add sheet.
// Load in <head> without defer so the theme is set before first paint.
// URL params override the saved choice: ?dir=album|klar&theme=light|dark|auto&bar=0

(() => {
  const params = new URLSearchParams(location.search);
  const root = document.documentElement;
  const pick = (k, fallback) => params.get(k) || localStorage.getItem('way2-' + k) || fallback;
  const state = { dir: pick('dir', 'klar'), theme: pick('theme', 'auto') };
  if (params.get('bar') === '0') root.dataset.bar = '0';

  function apply() {
    const dark = state.theme === 'dark' || (state.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    root.dataset.dir = state.dir;
    root.dataset.theme = dark ? 'dark' : 'light';
    localStorage.setItem('way2-dir', state.dir);
    localStorage.setItem('way2-theme', state.theme);
    document.querySelectorAll('[data-set]').forEach(b => {
      const [k, v] = b.dataset.set.split(':');
      b.setAttribute('aria-pressed', String(state[k] === v));
    });
  }
  apply();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);

  const NAV = [
    { id: 'hjem', icon: 'house', label: 'Hjem', href: '01-hjem.html' },
    { id: 'personer', icon: 'users', label: 'Personer', href: '06-personer.html', count: '412' },
    { id: 'slektstre', icon: 'network', label: 'Slektstre', href: '05-slektstre.html' },
    { id: 'minner', icon: 'images', label: 'Minner', href: '04-minner.html' },
    { id: 'grupper', icon: 'users-round', label: 'Grupper', href: '07-gruppe.html' },
    { id: 'kart', icon: 'map', label: 'Kart', href: '#' },
    { id: 'gaver', icon: 'gift', label: 'Gaver', href: '03-gaver.html' },
  ];
  const PAGES = [['01-hjem.html', 'Hjem'], ['06-personer.html', 'Personer'], ['02-person.html', 'Jonas (familie)'], ['02b-person-bekjent.html', 'Marte (bekjent)'], ['07-gruppe.html', 'Gruppe'], ['05-slektstre.html', 'Slektstre'], ['04-minner.html', 'Minner'], ['03-gaver.html', 'Gaver'], ['03c-gaveplan.html', 'Gaveplan']];
  const MORE = ['slektstre', 'grupper', 'kart', 'gaver'];

  document.addEventListener('DOMContentLoaded', () => {
    const body = document.body;
    const page = body.dataset.page;
    const main = document.querySelector('main.page');
    const here = location.pathname.split('/').pop();
    const cur = id => (id === page ? ' aria-current="page"' : '');

    const draftbar = `
      <div class="draftbar">
        <b>Utkast v2</b>
        <a href="../index.html">Alle</a>
        <span class="seg"><button aria-pressed="true">A Oversikt</button><button onclick="location.href='../b-journal/${here.includes('person') ? 'person' : 'hjem'}.html'">B Journal</button><button onclick="location.href='../c-krets/${here.includes('person') ? 'person' : 'hjem'}.html'">C Krets</button></span>
        ${PAGES.map(([href, label]) => `<a href="${href}${location.search}"${href === here.replace(/-[abc]\.html$/, '.html') ? ' aria-current="page"' : ''}>${label}</a>`).join('')}
        <span class="spacer"></span>
        <span class="seg"><button data-set="dir:album">Album</button><button data-set="dir:klar">Klar</button></span>
        <span class="seg"><button data-set="theme:light">Lys</button><button data-set="theme:dark">Mørk</button><button data-set="theme:auto">Auto</button></span>
      </div>`;

    const side = `
      <aside class="side">
        <a class="brand" href="01-hjem.html"><img src="../../frontend/img/logo-v3-people-circle.svg" alt=""><span>WhoareYou</span></a>
        <button class="side-search" data-open="search"><i data-lucide="search"></i><span>Søk</span><kbd>Ctrl K</kbd></button>
        ${NAV.map(n => `<a class="nav-item" href="${n.href}"${cur(n.id)}><i data-lucide="${n.icon}"></i><span>${n.label}</span>${n.count ? `<span class="count">${n.count}</span>` : ''}</a>`).join('')}
        <div class="nav-sep"></div>
        <button class="nav-item" data-open="add"><i data-lucide="plus"></i><span>Legg til</span></button>
        <span class="spacer"></span>
        <a class="nav-item" href="#"><i data-lucide="bell"></i><span>Varsler</span><span class="count">2</span></a>
        <a class="nav-item" href="#"><i data-lucide="settings"></i><span>Innstillinger</span></a>
        <a class="side-user" href="#"><span class="avatar sm" style="--h:28">KN</span><span class="who small"><b>Kari Nordby</b></span></a>
      </aside>`;

    const top = `
      <header class="topbar">
        ${body.dataset.back ? `<a class="icon-btn back" href="${body.dataset.back}" aria-label="Tilbake"><i data-lucide="chevron-left"></i></a>` : ''}
        <span class="title">${body.dataset.title || ''}</span>
        <button class="icon-btn" aria-label="Søk"><i data-lucide="search"></i></button>
        <button class="icon-btn" aria-label="Varsler"><i data-lucide="bell"></i></button>
        <span class="avatar sm" style="--h:28">KN</span>
      </header>`;

    const bottom = `
      <nav class="bottomnav">
        <a href="01-hjem.html"${cur('hjem')}><i data-lucide="house"></i>Hjem</a>
        <a href="06-personer.html"${cur('personer')}><i data-lucide="users"></i>Personer</a>
        <button class="add" data-open="add" aria-label="Legg til"><span class="fab"><i data-lucide="plus"></i></span></button>
        <a href="04-minner.html"${cur('minner')}><i data-lucide="images"></i>Minner</a>
        <a href="#"${MORE.includes(page) ? ' aria-current="page"' : ''}><i data-lucide="menu"></i>Mer</a>
      </nav>`;

    const sheet = `
      <div class="sheet" id="sheet-add" role="dialog" aria-label="Legg til">
        <div class="grabber"></div>
        <h3>Legg til</h3>
        <div class="add-grid">
          <button><i data-lucide="message-circle"></i>Innlegg</button>
          <button><i data-lucide="camera"></i>Bilder</button>
          <button><i data-lucide="gift"></i>Gave</button>
          <button><i data-lucide="user-plus"></i>Person</button>
          <button><i data-lucide="bell-plus"></i>Påminnelse</button>
          <button><i data-lucide="calendar-heart"></i>Hendelse</button>
        </div>
      </div>
      <div class="scrim"></div>`;

    const app = document.createElement('div');
    app.className = 'app';
    app.innerHTML = side + `<div class="main">${top}</div>`;
    main.replaceWith(app);
    app.querySelector('.main').appendChild(main);
    body.insertAdjacentHTML('afterbegin', draftbar);
    body.insertAdjacentHTML('beforeend', bottom + sheet);

    document.addEventListener('click', e => {
      const set = e.target.closest('[data-set]');
      if (set) { const [k, v] = set.dataset.set.split(':'); state[k] = v; apply(); }
      const open = e.target.closest('[data-open="add"]');
      if (open) document.getElementById('sheet-add').classList.add('open');
      if (e.target.classList.contains('scrim')) document.querySelectorAll('.sheet.open').forEach(s => s.classList.remove('open'));
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') document.querySelectorAll('.sheet.open').forEach(s => s.classList.remove('open'));
    });

    apply();
    if (window.lucide) window.lucide.createIcons();
    document.dispatchEvent(new CustomEvent('proto-ready'));
  });
})();
