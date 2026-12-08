// Shared behaviour for the sign-in drafts: icons, the steps every variant shares, the bar on
// top (variant, step, theme) and the clicks that move between steps. The step is kept in the
// address (#kode), so switching variant keeps it. ?shot hides the bar (for screenshots).

const ICONS = {
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  eye: '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>',
  fingerprint: '<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .13-5.35 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/>',
  'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  alert: '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  'check-circle': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  smartphone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  key: '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  'mail-check': '<path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/><path d="m16 19 2 2 4-4"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  cake: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3"/><path d="M12 8v3"/><path d="M17 8v3"/><path d="M7 4h.01"/><path d="M12 4h.01"/><path d="M17 4h.01"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>'
};

function svg(name) {
  return `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}
function drawIcons(root = document) {
  root.querySelectorAll('i[data-i]').forEach((el) => (el.outerHTML = svg(el.dataset.i)));
}

// The steps after «Logg inn» are the same in every variant (the frame differs).
const SHARED = {
  kode: `
    <div class="step" data-step="kode">
      <div class="head">
        <div class="step-icon"><i data-i="smartphone"></i></div>
        <h1>Skriv inn koden</h1>
        <p class="text">Åpne autentiseringsappen og skriv den sekssifrede koden for WhoareYou.</p>
      </div>
      <form data-submit="nokkel">
        <input class="code" inputmode="numeric" autocomplete="one-time-code" placeholder="000000" maxlength="6" aria-label="Kode">
        <button class="btn primary">Bekreft</button>
      </form>
      <div class="links"><a class="back" data-go="login"><i data-i="arrow-left"></i>Tilbake</a><a class="link" data-toast="Koden er sendt til i••••@haugen.no">Send kode på e-post i stedet</a></div>
    </div>`,
  glemt: `
    <div class="step" data-step="glemt">
      <div class="head">
        <div class="step-icon"><i data-i="key"></i></div>
        <h1>Glemt passord</h1>
        <p class="text">Skriv e-postadressen din, så sender vi en lenke der du velger nytt passord.</p>
      </div>
      <form data-submit="!Lenken er sendt. Sjekk e-posten.">
        <div class="field">
          <div class="lab"><label>E-post</label></div>
          <div class="input"><i data-i="mail"></i><input type="email" autocomplete="username" placeholder="navn@eksempel.no"></div>
        </div>
        <button class="btn primary">Send lenke</button>
      </form>
      <a class="back" data-go="login"><i data-i="arrow-left"></i>Tilbake til innlogging</a>
    </div>`,
  nokkel: `
    <div class="step" data-step="nokkel">
      <div class="head">
        <div class="step-icon"><i data-i="fingerprint"></i></div>
        <h1>Logg inn raskere neste gang?</h1>
        <p class="text">Med en passnøkkel logger du inn slik du låser opp enheten: med ansiktet, fingeren eller PIN-koden.</p>
      </div>
      <ul class="perks">
        <li><i data-i="check"></i>Ingen passord å huske, og ingen kode</li>
        <li><i data-i="check"></i>Ansikt og fingeravtrykk blir på enheten</li>
        <li><i data-i="check"></i>Passordet virker som før</li>
      </ul>
      <div style="display:grid;gap:var(--s2)">
        <button class="btn primary" data-toast="Passnøkkel lagret. Her åpner appen Hjem."><i data-i="fingerprint"></i>Lag passnøkkel</button>
        <button class="btn ghost" data-toast="Her åpner appen Hjem.">Ikke nå</button>
      </div>
    </div>`
};

const VARIANTS = [
  ['a-rolig.html', 'A Rolig'],
  ['b-delt.html', 'B Delt'],
  ['c-kjent.html', 'C Kjent enhet'],
  ['d-ark.html', 'D Ark']
];
const DEFAULT_STEPS = 'login:Logg inn,feil:Feil passord,kode:Kode,glemt:Glemt passord,nokkel:Passnøkkel';

const body = document.body;
const steps = (body.dataset.steps || DEFAULT_STEPS).split(',').map((s) => s.split(':'));
const here = location.pathname.split('/').pop();

if (new URLSearchParams(location.search).has('shot')) body.classList.add('shot');

// Shared steps go into [data-shared-steps], unless the page draws its own.
document.querySelectorAll('[data-shared-steps]').forEach((slot) => {
  slot.innerHTML = Object.entries(SHARED)
    .filter(([id]) => !document.querySelector(`[data-step="${id}"]`))
    .map(([, html]) => html)
    .join('');
});

// The bar.
const bar = document.createElement('nav');
bar.className = 'lbar';
bar.innerHTML = `
  <a class="home" href="index.html"><img src="../../web/static/logo.svg" alt="">Innlogging</a>
  <div class="seg">${VARIANTS.map(([f, l]) => `<a href="${f}" class="${f === here ? 'on' : ''}" data-variant>${l}</a>`).join('')}</div>
  <div class="seg">${steps.map(([id, l]) => `<button data-go="${id}">${l}</button>`).join('')}</div>
  <span class="sp"></span>
  <button class="theme" title="Lys / mørk" data-theme-toggle>${svg('moon')}</button>`;
body.prepend(bar);

drawIcons();

function show(id) {
  if (!steps.some(([s]) => s === id)) id = steps[0][0];
  const visible = id === 'feil' ? body.dataset.feilStep || 'login' : id;
  document.querySelectorAll('[data-step]').forEach((el) => (el.hidden = el.dataset.step !== visible));
  body.dataset.state = id;
  bar.querySelectorAll('[data-go]').forEach((b) => b.classList.toggle('on', b.dataset.go === id));
  bar.querySelectorAll('[data-variant]').forEach((a) => (a.href = a.getAttribute('href').split('#')[0] + '#' + id));
  // Example values in the error state, so it reads like a real attempt.
  document.querySelectorAll('[data-demo]').forEach((input) => (input.value = id === 'feil' ? input.dataset.demo : ''));
  history.replaceState(null, '', location.pathname + location.search + '#' + id);
}

let toastTimer;
function toast(text) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    body.append(el);
  }
  el.textContent = text;
  requestAnimationFrame(() => el.classList.add('on'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 2400);
}

function theme(next) {
  document.documentElement.dataset.theme = next;
  localStorage.setItem('way2-theme', next);
  bar.querySelector('[data-theme-toggle]').innerHTML = svg(next === 'dark' ? 'sun' : 'moon');
}
theme(document.documentElement.dataset.theme);

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-go],[data-toast],[data-eye],[data-reveal],[data-theme-toggle]');
  if (!t) return;
  if (t.matches('[data-go]')) { e.preventDefault(); show(t.dataset.go); }
  else if (t.matches('[data-toast]')) { e.preventDefault(); toast(t.dataset.toast); }
  else if (t.matches('[data-eye]')) {
    const input = t.parentElement.querySelector('input');
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    t.setAttribute('aria-label', showing ? 'Vis passord' : 'Skjul passord');
  } else if (t.matches('[data-reveal]')) {
    const target = document.querySelector(t.dataset.reveal);
    target.classList.toggle('open');
    target.querySelector('input')?.focus();
  } else if (t.matches('[data-theme-toggle]')) {
    theme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  }
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-submit]');
  if (!form) return;
  e.preventDefault();
  const to = form.dataset.submit;
  if (to.startsWith('!')) toast(to.slice(1));
  else show(to);
});

show(location.hash.slice(1));
