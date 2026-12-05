// Concept C shell: icon rail + people column (always in view) + floating phone nav.
// Load in <head> BEFORE ../shared/conceptbar.js so this runs first on DOMContentLoaded.
document.addEventListener('DOMContentLoaded', () => {
  const body = document.body;
  const page = body.dataset.page;
  const selected = body.dataset.selected || '';
  const main = document.querySelector('main.main');
  const cur = (p) => (p === page ? ' aria-current="page"' : '');

  const person = (id, h, ini, name, rel, { ring = false, meta = '', href = '#' } = {}) => {
    const av = `<span class="avatar" style="--h:${h}">${ini}</span>`;
    return `<a class="p-item" href="${href}"${id === selected ? ' aria-current="page"' : ''}>
      ${ring ? `<span class="ring">${av}</span>` : av}
      <span><div class="name">${name}</div><div class="rel">${rel}</div></span>
      ${meta ? `<span class="meta">${meta}</span>` : ''}
    </a>`;
  };

  const rail = `
    <nav class="rail sticky-col">
      <img class="logo" src="../../frontend/img/logo-v3-people-circle.svg" alt="WhoareYou">
      <a href="hjem.html"${cur('hjem')} title="I dag"><i data-lucide="house"></i></a>
      <a href="person.html"${cur('person')} title="Personer"><i data-lucide="users"></i></a>
      <a href="#" title="Gaver"><i data-lucide="gift"></i><span class="dot"></span></a>
      <a href="#" title="Minner"><i data-lucide="images"></i></a>
      <a href="#" title="Kart"><i data-lucide="map"></i></a>
      <span class="spacer"></span>
      <a href="#" title="Varsler"><i data-lucide="bell"></i></a>
      <a href="#" title="Innstillinger"><i data-lucide="settings"></i></a>
      <span class="avatar" style="--h:28;--size:34px">KN</span>
    </nav>`;

  const people = `
    <aside class="people sticky-col">
      <div class="people-head"><h2>Personer</h2><button class="round-btn" aria-label="Ny person"><i data-lucide="plus"></i></button></div>
      <div class="search"><i data-lucide="search"></i>Søk blant 412</div>
      <div class="chips"><a href="#" aria-current="page">Alle</a><a href="#">Familie</a><a href="#">Venner</a><a href="#">Jobb</a><a href="#">Naboer</a></div>
      <div class="people-list">
        <div class="pl-label"><span>Snart</span></div>
        ${person('ingrid', 340, 'IN', 'Ingrid Nordby', 'Niese · fyller 7', { ring: true, meta: 'lør' })}
        ${person('mats', 200, 'MB', 'Mats Berg', 'Svoger · fyller 40', { ring: true, meta: '12. des' })}
        ${person('aud', 30, 'AN', 'Aud og Leif Nordby', 'Svigerforeldre · 50 år gift', { ring: true, meta: '19. des' })}
        <div class="pl-label"><span>Familie</span><span>14</span></div>
        ${person('ola', 250, 'ON', 'Ola Nordby', 'Mann')}
        ${person('jonas', 210, 'JN', 'Jonas Nordby', 'Nevø · 9 år', { href: 'person.html' })}
        ${person('line', 110, 'LN', 'Line Nordby', 'Svigerinne')}
        ${person('per', 170, 'PN', 'Per Nordby', 'Svoger')}
        ${person('hanne', 300, 'HL', 'Hanne Lie', 'Kusine · Bergen')}
        <div class="pl-label"><span>Venner</span><span>38</span></div>
        ${person('sara', 60, 'SB', 'Sara Berg', 'Venninne')}
        ${person('eirik', 140, 'ES', 'Eirik Solberg', 'Venn · Oslo')}
        ${person('marte', 20, 'MH', 'Marte Haugen', 'Venninne')}
      </div>
    </aside>`;

  const floatnav = `
    <nav class="floatnav">
      <a href="hjem.html"${cur('hjem')}><i data-lucide="house"></i>I dag</a>
      <a href="person.html"${cur('person')}><i data-lucide="users"></i>Personer</a>
      <a href="#" class="add" aria-label="Legg til"><i data-lucide="plus"></i></a>
      <a href="#"><i data-lucide="gift"></i>Gaver</a>
      <a href="#"><i data-lucide="images"></i>Minner</a>
    </nav>`;

  const shell = document.createElement('div');
  shell.className = 'shell';
  shell.innerHTML = rail + people;
  main.replaceWith(shell);
  shell.appendChild(main);
  body.insertAdjacentHTML('beforeend', floatnav);
});
