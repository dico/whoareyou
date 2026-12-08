// WhoareYou v2: Gaveplan (03c). Shared by the three variants. Draft only: made-up data, no server.
//
// <body data-variant="a|b|c"> picks how the plan is drawn:
//   a «Side + rutenett»  sections and a person panel, with a grid docked at the bottom (same rows)
//   b «Tabell»           the table is the page; on a phone each row becomes a card
//   c «Mottakerliste»    one row per recipient that opens in place (a sheet on a phone), grid docked at the bottom
// A draws «Fått» as an entry form; C (revised 8 Dec after feedback) as a note: a heading per recipient, «Giver: gave, gave».
// Everything is drawn from the data below, so an edit in one place shows everywhere at once.
// URL: ?modus=fatt (A, C) · ?panel=<id> (A, B) · ?apen=<id> (B, C) · ?dock=open|full (A, C) · ?per=giver (C) · ?tom=1 · ?tamed=1

(() => {
  'use strict';
  const V = document.body.dataset.variant || 'a';
  const Q = new URLSearchParams(location.search);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const num = n => Math.round(n).toLocaleString('nb-NO');
  const kr = n => num(n) + ' kr';
  const icons = () => window.lucide && window.lucide.createIcons();
  const phone = () => matchMedia('(max-width: 767px)').matches;
  const andList = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' og ' + xs[xs.length - 1];

  // ── Words ────────────────────────────────────────────────────────────────
  // A gift's steps. «Idé» on a chosen gift means: decided, not bought yet.
  const STEPS = ['idea', 'ordered', 'bought', 'wrapped', 'delivered'];
  const PAID = STEPS.slice(1); // what counts in «Brukt»: ordered online is paid
  const STEP = {
    none: ['Ingen idé', 'status-none'],
    pick: ['Velg idé', 'status-none'],
    idea: ['Idé', 'status-idea'],
    ordered: ['Bestilt', 'status-warn'],
    bought: ['Kjøpt', 'status-ok'],
    wrapped: ['Pakket', 'status-ok'],
    delivered: ['Levert', 'status-done'],
  };
  // Sections say what to do next, not what the data is.
  const PHASES = [
    ['find', 'Finn gave', 'Ingen gave valgt ennå. Velg en av idéene, eller legg til en.'],
    ['buy', 'Kjøp', 'Valgt eller bestilt. Bestilt er betalt og teller i «Brukt».'],
    ['pack', 'Pakk', 'Kjøpt, men ikke pakket.'],
    ['done', 'Klar', 'Pakket eller levert.'],
  ];

  // ── Made-up data: Kari and Ola Nordby, Ella (8) and Emil (5), Jul 2026 ────
  let seq = 0;
  const g = (t, o = {}) => ({ id: 'g' + ++seq, t, shop: '', price: null, src: 'own', ch: false, st: 'idea', ph: '', ...o });
  const pick = (t, price, st, o = {}) => g(t, { price, st, ch: true, ...o });

  const ALL = [
    { id: 'aud-leif', name: 'Aud & Leif Nordby', short: 'Aud & Leif', rel: 'Svigerforeldre', av: [['AN', 30], ['LN', 150]], budget: 800,
      comment: 'Forestillingen er 14. februar', last: 'Vinglass, 6 stk', note: 'Har alt de trenger, sier de. Opplevelser går best.',
      insight: 'Dere har gitt dem opplevelser to jular på rad. Leif nevnte teater i sommer.',
      gifts: [pick('Teaterbilletter, 2 stk', 900, 'bought', { shop: 'Byteateret', ph: 'sunset' }), g('Kokebok «Norsk jul»', { shop: 'Tanum', price: 399, ph: 'book' }), g('Fotobok fra hytta', { price: 450, ph: 'fjord' })],
      prev: { gift: 'Gavekort, restaurant', cost: 700, budget: 800 },
      hist: {
        fikk: [['Jul 2025', [['Gavekort, restaurant', 'dere', 700, 'cake'], ['Ullpledd', 'Per og Line', null, 'knit']]], ['Jul 2024', [['Konsertbilletter', 'dere', 780, 'sunset']]]],
        ga: [['Jul 2025', [['Vinglass, 6 stk', 'dere', null, 'beach'], ['Pysj med reinsdyr', 'Ella', null, 'pyjamas'], ['Lego Duplo dyrepark', 'Emil', null, 'lego']]]],
      } },
    { id: 'randi-tor', name: 'Randi & Tor Lie', short: 'Randi & Tor', rel: 'Foreldre', av: [['RL', 60], ['TL', 95]], budget: 800,
      comment: 'Bilder fra hytta og Ellas bursdag', last: 'Gavekort, restaurant',
      gifts: [pick('Fotobok 2026', 489, 'ordered', { shop: 'Fotoboka', ph: 'fjord' }), g('Termokopper, 2 stk', { price: 398 })],
      prev: { gift: 'Ullpledd', cost: 650, budget: 800 } },
    { id: 'per-line', name: 'Per & Line Nordby', short: 'Per & Line', rel: 'Svoger og svigerinne', av: [['PN', 170], ['LN', 110]], budget: 400,
      comment: '', last: 'Ost og ostehøvel',
      gifts: [g('Vinkaraffel', { shop: 'Kitchn', price: 349, ph: 'beach' }), g('Brettspill for to', { price: 499, ph: 'lego' }), g('Smellkyss', { shop: 'Nille', price: 79, src: 'felles', f: 'f1' })],
      prev: { gift: 'Vinglass, 4 stk', cost: 399, budget: 400 } },
    { id: 'jonas', name: 'Jonas Nordby', short: 'Jonas', rel: 'Nevø · 9 år', av: [['JN', 210]], photo: 'portrait', budget: 500,
      comment: '', last: 'Tegning, med Ingrid', note: 'Allergisk mot nøtter. Vil helst ikke ha klær, sier Line.',
      insight: 'Dere har gitt Lego de tre siste julene. Ønskelisten har to ting til.',
      gifts: [pick('Lego Minecraft Grotten', 449, 'ordered', { shop: 'Lekebutikken', src: 'wish', ph: 'lego' }), g('Akebrett', { price: 299, src: 'wish', ph: 'snow' }), g('Dinosaur-puslespill', { price: 199, src: 'wish', ph: 'book', similar: 'Ligner Store dinosaurleksikon (jul 2025)' })],
      prev: { gift: 'Lego Technic Monster Jam', cost: 449, budget: 500 },
      hist: {
        fikk: [['Jul 2025', [['Lego Technic Monster Jam', 'dere', 449, 'lego'], ['Pysjamas med dinosaurer', 'Aud og Leif', null, 'pyjamas'], ['Store dinosaurleksikon', 'Mats og Sara', null, 'book']]], ['Bursdag, 9 år', [['Hodelykt og sovepose', 'dere', 890, 'forest']]], ['Jul 2024', [['Lego City Brannstasjon', 'dere', 599, 'lego']]]],
        ga: [['Jul 2025', [['Tegning, med Ingrid', 'dere', null, '']]], ['Ellas bursdag 2026', [['Slimsett', 'Ella', null, '']]]],
      } },
    { id: 'ingrid', name: 'Ingrid Nordby', short: 'Ingrid', rel: 'Niese · 6 år', av: [['IN', 340]], budget: 500,
      comment: '', last: '',
      gifts: [pick('Strikkesett for barn', 279, 'wrapped', { shop: 'Panduro', ph: 'knit' }), g('Hoppetau med lys', { price: 129 })],
      prev: { gift: 'Dukkevogn', cost: 499, budget: 500 } },
    { id: 'mats-sara', name: 'Mats & Sara Berg', short: 'Mats & Sara', rel: 'Søster og svoger · Bergen', av: [['MB', 200], ['SB', 60]], budget: 400,
      comment: 'Spleise med Hanne og Sverre?', last: 'Kaffe og kopper', gifts: [],
      prev: { gift: 'Gavekort, Ark', cost: 400, budget: 400 } },
    { id: 'mia', name: 'Mia Berg', short: 'Mia', rel: 'Niese · 11 år', av: [['MB', 10]], budget: 400,
      comment: 'Sendt i posten 5. des.', last: '',
      gifts: [pick('Gavekort', 400, 'delivered', { shop: 'Ark', ph: 'money' })],
      prev: { gift: 'Smykkeskrin', cost: 349, budget: 400 } },
    { id: 'oskar', name: 'Oskar Berg', short: 'Oskar', rel: 'Nevø · 7 år', av: [['OB', 190]], budget: 400,
      comment: 'Sendt i posten 5. des.', last: '',
      gifts: [pick('Lego City Politistasjon', 379, 'delivered', { shop: 'Lekebutikken', ph: 'lego' })],
      prev: { gift: 'Fotball', cost: 299, budget: 400 } },
    { id: 'hanne-sverre', name: 'Hanne & Sverre Holm', short: 'Hanne & Sverre', rel: 'Ellas gudforeldre', av: [['HH', 300], ['SH', 250]], budget: 300,
      comment: '', last: 'Julestjerne',
      gifts: [pick('Håndstøpte lys', 200, 'idea', { shop: 'Lysstøperiet', src: 'felles', f: 'f3' }), g('Smellkyss', { shop: 'Nille', price: 79, src: 'felles', f: 'f1' })],
      prev: { gift: 'Vin', cost: 299, budget: 300 } },
    { id: 'ola', name: 'Ola Nordby', short: 'Ola', rel: 'Mann', av: [['ON', 250]], budget: 2000, private: true,
      comment: 'Gjemt i boden', last: '',
      gifts: [pick('Hodetelefoner med støydemping', 1990, 'wrapped', { shop: 'Elkjøp' }), g('Ullgenser', { price: 899, ph: 'knit' })],
      prev: { gift: 'Skisko', cost: 1800, budget: 2000 } },
    { id: 'ella', name: 'Ella Nordby', short: 'Ella', rel: 'Datter · 8 år', av: [['EN', 320]], budget: 1200,
      comment: 'Akebrettet ligger hos Aud', last: '', note: 'Vil ha alt med enhjørninger i år. Skostørrelse 33.',
      gifts: [pick('Akebrett Snowracer', 799, 'bought', { shop: 'XXL', ph: 'snow' }), pick('Bok «Hemmelige huler»', 229, 'wrapped', { shop: 'Ark', ph: 'book' }), g('Skøyter str. 33', { price: 699, src: 'wish', ph: 'fjord' }), g('Hodelykt', { price: 249, ph: 'forest' })],
      prev: { gift: 'Sykkel', cost: 1990, budget: 1500 } },
    { id: 'emil', name: 'Emil Nordby', short: 'Emil', rel: 'Sønn · 5 år', av: [['EN', 190]], budget: 1200,
      comment: '', last: '',
      gifts: [pick('Brannbil med lyd', 449, 'ordered', { shop: 'Lekebutikken' }), g('Duplo togbane', { price: 599, src: 'wish', ph: 'lego' }), g('Pysj med dinosaurer', { price: 249, ph: 'pyjamas' })],
      prev: { gift: 'Duplo dyrepark', cost: 699, budget: 1000 } },
    { id: '3b', name: 'Lærerne i 3B', short: '3B', rel: 'Gruppe · spleis i klassen', group: 'school', budget: 150,
      comment: 'Vippset til Kjetil 1. des.', last: '',
      gifts: [pick('Spleis til lærerne', 100, 'delivered', { shop: 'Vipps' })],
      prev: { gift: 'Spleis til lærerne', cost: 100, budget: 150 } },
    { id: 'torill', name: 'Torill Moen', short: 'Torill', rel: 'Nabo', av: [['TM', 75]], budget: 100,
      comment: 'Ny i år: hun ga oss sylte i fjor', last: 'Hjemmelaget sylte',
      gifts: [g('Julekake, hjemmebakt', { src: 'felles', f: 'f2' })], prev: null },
  ];
  // On last year's list but not this year's (for «Ta med fra Jul 2025»).
  const PREV_EXTRA = [
    { id: 'dahl', name: 'Gunnar & Bente Dahl', short: 'Gunnar & Bente', rel: 'Tidligere naboer', av: [['GD', 45], ['BD', 300]], budget: 200,
      comment: '', last: 'Vin', gifts: [], prev: { gift: 'Vin', cost: 199, budget: 200 }, why: 'Flyttet til Stavanger i mars' },
  ];
  // Ideas from last year that were never used.
  const PREV_IDEAS = { jonas: ['Akebrett', { price: 299, src: 'wish', ph: 'snow' }], ella: ['Skøyter str. 33', { price: 699, src: 'wish', ph: 'fjord' }], 'per-line': ['Brettspill for to', { price: 499, ph: 'lego' }] };
  // People, households and groups that can be added by typing.
  const CONTACTS = [
    { name: 'Marte & Thomas Haugen', short: 'Marte & Thomas', rel: 'Foreldre i 3B', av: [['MH', 20], ['TH', 210]], last: 'Sjokolade' },
    { name: 'Kjetil Ås', short: 'Kjetil', rel: 'Klassekontakt i 3B', av: [['KÅ', 95]] },
    { name: 'Familien Fossum', short: 'Fossum', rel: 'Husstand · 4 personer', av: [['TF', 350], ['EF', 205]] },
    { name: 'Sofie Haugen', short: 'Sofie', rel: 'Ellas venninne · 8 år', av: [['SH', 330]] },
    { name: 'Jobben til Kari', short: 'Jobben', rel: 'Gruppe', group: 'briefcase' },
  ];
  const FELLES = [
    { id: 'f1', t: 'Smellkyss', shop: 'Nille', price: 79 },
    { id: 'f2', t: 'Julekake, hjemmebakt', shop: '', price: null },
    { id: 'f3', t: 'Håndstøpte lys', shop: 'Lysstøperiet', price: 200 },
    { id: 'f4', t: 'Bok fra topplisten', shop: 'Ark', price: 300 },
    { id: 'f5', t: 'Kinogavekort, 2 stk', shop: '', price: 280 },
    { id: 'f6', t: 'Termokopp', shop: '', price: 249 },
  ];
  // «Fått»: who in the family a gift can be for. «Oss» is Kari and Ola together.
  const FAMILY = [['oss', 'Oss'], ['kari', 'Kari'], ['ola', 'Ola'], ['ella', 'Ella'], ['emil', 'Emil']];
  const MORE_GIVERS = [
    { id: 'jonas-ingrid', short: 'Jonas & Ingrid', av: [['JN', 210], ['IN', 340]] },
    { id: 'mia-oskar', short: 'Mia & Oskar', av: [['MB', 10], ['OB', 190]] },
    { id: 'haugen', short: 'Marte & Thomas Haugen', av: [['MH', 20], ['TH', 210]] },
    { id: 'jobben', short: 'Jobben til Kari', group: 'briefcase' },
  ];
  // C «Fått»: what the children call them, so «Mormor og morfar: sokker» finds Randi and Tor.
  const ALIAS = { 'aud-leif': 'Farmor og farfar', 'randi-tor': 'Mormor og morfar' };
  const FT_TIL = [['ella', 'Ella'], ['emil', 'Emil'], ['oss', 'Kari og Ola'], ['kari', 'Kari'], ['ola', 'Ola']];
  // Gave something last year; nothing registered from them yet.
  const WAITING = ['mia-oskar', 'haugen'];
  // As it might look late on Christmas Eve. Oldest first.
  const RECEIVED = [
    ['torill', 'Julekake', ['oss']],
    ['mats-sara', 'Kaffe og kopper, kom i posten', ['oss']],
    ['hanne-sverre', 'Penger, 300 kr', ['ella']],
    ['jonas-ingrid', 'Tegning', ['emil']],
    ['per-line', 'Slimsett', ['ella']],
    ['per-line', 'Brettspill', ['oss']],
    ['randi-tor', 'Gavekort, restaurant', ['kari', 'ola']],
    ['randi-tor', 'Ullgenser', ['emil']],
    ['randi-tor', 'Ullgenser', ['ella']],
    ['aud-leif', 'Vinglass, 6 stk', ['oss']],
    ['aud-leif', 'Lego Duplo brannstasjon', ['emil']],
    ['aud-leif', 'Pysj med reinsdyr', ['ella']],
  ];

  // ── State ────────────────────────────────────────────────────────────────
  const S = {
    lines: Q.has('tom') ? [] : ALL,
    felles: FELLES.map(f => ({ ...f })),
    received: RECEIVED.map(([from, what, to], i) => ({ id: 'r' + i, from, what, to })).reverse(),
    thanked: new Set(['mats-sara', 'torill']),
    givers: MORE_GIVERS.slice(),
    mode: V !== 'b' && Q.get('modus') === 'fatt' ? 'fatt' : 'plan',
    // C: grid search, status chip and sort; «Fått» grouping, «takk sendt» per line, givers with no line yet; open «Tidligere år»
    gq: '', gst: 'all', sort: null, ftc: Q.get('per') === 'giver' ? 'giver' : 'til', ty: new Set(), ftExtra: [], past: new Set(),
    sel: Q.get('panel'),
    open: new Set(Q.get('apen') ? [Q.get('apen')] : []),
    filter: 'all', hist: 'fikk', showDone: false,
    dock: Q.get('dock') || 'bar', dockH: Math.round(innerHeight * 0.42),
    override: null,
    fra: Q.get('modus') === 'fatt' ? 'aud-leif' : null, til: new Set(['ella']), ftBy: 'giver',
    pick: new Set(), tmBudget: true, tmIdeas: false,
  };

  // ── Derived ──────────────────────────────────────────────────────────────
  const line = id => S.lines.find(l => l.id === id);
  const chosen = l => l.gifts.filter(x => x.ch);
  const loose = l => l.gifts.filter(x => !x.ch);
  const sum = xs => xs.reduce((s, x) => s + (x.price || 0), 0);
  const cost = l => sum(chosen(l).filter(x => PAID.includes(x.st)));
  const est = l => sum(chosen(l).filter(x => x.st === 'idea'));
  const over = l => l.budget != null && cost(l) > l.budget;
  function status(l) {
    const c = chosen(l);
    if (!c.length) return l.gifts.length ? 'pick' : 'none';
    return STEPS[Math.min(...c.map(x => STEPS.indexOf(x.st)))];
  }
  function phase(l) {
    const s = status(l);
    return s === 'none' || s === 'pick' ? 'find' : s === 'idea' || s === 'ordered' ? 'buy' : s === 'bought' ? 'pack' : 'done';
  }
  function totals(ls = S.lines) {
    const sumBudget = ls.reduce((s, l) => s + (l.budget || 0), 0);
    const budget = S.override ?? sumBudget;
    const spent = ls.reduce((s, l) => s + cost(l), 0);
    const planned = ls.reduce((s, l) => s + est(l), 0);
    return { sumBudget, budget, spent, planned, left: budget - spent, ready: ls.filter(l => phase(l) === 'done').length, n: ls.length };
  }
  const filtered = () => S.lines.filter(l => S.filter === 'all' || phase(l) === S.filter);
  const givenTo = f => S.lines.filter(l => l.gifts.some(x => x.f === f.id));
  const giver = id => S.lines.find(l => l.id === id) || ALL.find(l => l.id === id) || S.givers.find(x => x.id === id) || { id, short: id, av: [['?', 0]] };
  const famName = k => (FAMILY.find(f => f[0] === k) || [k, k])[1];
  const firstNames = l => l.short.replace(' & ', ' og ');
  function history(l) {
    const base = l.hist || {
      fikk: l.prev ? [['Jul 2025', [[l.prev.gift, 'dere', l.prev.cost, '']]]] : [],
      ga: l.last ? [['Jul 2025', [[l.last, 'dere', null, '']]]] : [],
    };
    const now = S.received.filter(r => r.from === l.id);
    if (!now.length) return base;
    return { fikk: base.fikk, ga: [['Jul 2026, fra «Fått»', now.map(r => [r.what, andList(r.to.map(k => k === 'oss' ? 'dere' : famName(k))), null, ''])], ...base.ga] };
  }
  // C: earlier occasions, from your side: what you gave them and what you got from them.
  function pastC(l) {
    const occ = new Map();
    const put = (o, k, s) => { if (!occ.has(o)) occ.set(o, { ga: [], fikk: [] }); occ.get(o)[k].push(s); };
    if (l.hist) {
      l.hist.fikk.forEach(([o, items]) => items.filter(i => i[1] === 'dere').forEach(([t, , p]) => put(o, 'ga', t + (p ? ` (${kr(p)})` : ''))));
      l.hist.ga.forEach(([o, items]) => items.forEach(([t, who]) => put(o, 'fikk', t + (who !== 'dere' ? ` (til ${who})` : ''))));
    } else {
      if (l.prev) put('Jul 2025', 'ga', `${l.prev.gift} (${kr(l.prev.cost)})`);
      if (l.last) put('Jul 2025', 'fikk', l.last);
    }
    return [...occ];
  }
  // C «Fått»: a gift to Kari and Ola both is a gift to «oss». One line = one giver to one recipient.
  const toKeys = r => r.to.includes('kari') && r.to.includes('ola') ? ['oss', ...r.to.filter(k => k !== 'kari' && k !== 'ola')] : r.to;
  const tilName = k => (FT_TIL.find(t => t[0] === k) || [k, famName(k)])[1];
  const gName = id => giver(id).short.replace(/ & /g, ' og ');
  function ftPairs() {
    const out = new Map();
    [...S.received].reverse().forEach(r => toKeys(r).forEach(k => {
      const key = r.from + '|' + k;
      if (!out.has(key)) out.set(key, { key, from: r.from, to: k, items: [] });
      out.get(key).items.push(r);
    }));
    return [...out.values()];
  }
  ftPairs().forEach(p => { if (S.thanked.has(p.from)) S.ty.add(p.key); });
  // C grid: search, one status chip, and a sort by clicking a header.
  const GST = [['all', 'Alle'], ['unset', 'Ikke valgt'], ...STEPS.map(k => [k, STEP[k][0]])];
  const inGst = (l, k) => { const s = status(l); return k === 'all' || (k === 'unset' ? s === 'none' || s === 'pick' : s === k); };
  const SORTV = {
    who: l => l.name, budget: l => l.budget ?? -1, gift: l => chosen(l)[0]?.t || '', cost: l => cost(l) || est(l),
    status: l => ['none', 'pick', ...STEPS].indexOf(status(l)), last: l => l.last || '', comment: l => l.comment || '',
  };
  function gridRows() {
    const q = S.gq.trim().toLowerCase();
    let ls = S.lines.filter(l => inGst(l, S.gst) && (!q || [l.name, l.rel, l.comment, l.last, ...l.gifts.map(x => x.t)].some(v => (v || '').toLowerCase().includes(q))));
    if (S.sort) {
      const [k, dir] = S.sort, f = SORTV[k];
      ls = ls.slice().sort((a, b) => { const x = f(a), y = f(b); return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'nb')) * dir; });
    }
    return ls;
  }

  // ── Small pieces ─────────────────────────────────────────────────────────
  function av(x, size = '') {
    if (x.group) return `<span class="gp-gt ${size}"><i data-lucide="${x.group}"></i></span>`;
    if (x.av.length > 1) return `<span class="gp-pair ${size}">${x.av.slice(0, 2).map(([i, h]) => `<span class="avatar" style="--h:${h}">${esc(i[0])}</span>`).join('')}</span>`;
    const [i, h] = x.av[0];
    return x.photo ? `<span class="avatar gp-av1 ${size} photo ph-${x.photo}"></span>` : `<span class="avatar gp-av1 ${size}" style="--h:${h}">${esc(i)}</span>`;
  }
  const thumb = (x, size = '') => x.ph ? `<span class="gp-th ${size} ph ph-${x.ph}"></span>` : `<span class="gp-th ${size} gp-noimg"><i data-lucide="gift"></i></span>`;
  const srcTag = x => x.src === 'wish' ? '<span class="gp-src wish">Ønskeliste</span>' : x.src === 'felles' ? '<span class="gp-src felles">Felles idé</span>' : '';
  const lock = l => l.private ? '<span class="gp-lk" title="Skjult for Ola"><i data-lucide="lock"></i></span>' : '';
  const ideaWord = n => n === 1 ? 'idé' : 'idéer';

  function bar(spent, planned, budget) {
    const max = Math.max(budget || 0, spent + planned, 1);
    const isOver = budget != null && spent > budget;
    return `<span class="gp-bar ${isOver ? 'over' : ''}"><span class="spent" style="width:${spent / max * 100}%"></span><span class="planned" style="width:${planned / max * 100}%"></span>${isOver ? `<span class="mark" style="left:${budget / max * 100}%"></span>` : ''}</span>`;
  }
  // Brukt / budsjett for one recipient. The bar is the budget; striped is chosen but not bought.
  // C: the budget is edited right in the row (click «av 500»).
  function budMini(l) {
    const c = cost(l), e = est(l), b = l.budget, ed = V === 'c';
    if (b == null && !c && !e) return ed ? `<div class="gp-bud"><span class="gp-ed xs faint gp-budset" data-edit="budget" data-id="${l.id}" title="Sett budsjett">+ budsjett</span></div>` : '<div class="gp-bud"><span class="xs faint">Uten budsjett</span></div>';
    const tip = over(l) ? `${kr(c - b)} over budsjettet` : e ? `${kr(e)} valgt, ikke kjøpt` : '';
    const bud = ed ? `<span class="gp-ed num" data-edit="budget" data-id="${l.id}" title="Endre budsjettet">${b != null ? num(b) : '–'}</span>` : `${b != null ? num(b) : '–'}`;
    return `<div class="gp-bud ${over(l) ? 'over' : ''}" title="${tip}"><div class="nums"><span class="num">${c ? num(c) : e ? 'ca. ' + num(e) : '0'}</span><span class="faint num">av ${bud}</span></div>${bar(c, e, b)}</div>`;
  }
  // The chosen gift, or the ideas, or what they gave you last year: one line.
  function giftInline(l) {
    const c = chosen(l), rest = loose(l);
    if (c.length) {
      const x = c[0];
      return `<span class="gp-gi">${thumb(x, 'xs')}<span class="t">${esc(x.t)}</span>${c.length > 1 ? `<span class="tag">+${c.length - 1}</span>` : ''}${x.shop ? `<span class="shop">${esc(x.shop)}</span>` : ''}${rest.length ? `<span class="gp-more">${rest.length} ${ideaWord(rest.length)} til</span>` : ''}</span>`;
    }
    if (rest.length) return `<span class="gp-gi idea"><i data-lucide="lightbulb"></i><span class="t">${rest.length} ${ideaWord(rest.length)}: ${rest.map(x => esc(x.t)).join(', ')}</span></span>`;
    return `<span class="gp-gi none"><span class="t">Ingen idé ennå${l.last && V !== 'c' ? ` · i fjor fikk dere ${esc(l.last.toLowerCase())} fra dem` : ''}</span></span>`;
  }
  // One click moves the gift one step on. The arrow opens the whole list (and «angre»).
  function stBtn(l) {
    const s = status(l), [label, cls] = STEP[s], i = STEPS.indexOf(s);
    const tip = s === 'none' ? 'Legg til en idé først' : s === 'pick' ? 'Velg en av idéene' : i === STEPS.length - 1 ? 'Levert' : `Klikk: ${STEP[STEPS[i + 1]][0]}`;
    const arrow = i >= 0 && i < STEPS.length - 1 ? '<i data-lucide="chevron-right"></i>' : '';
    return `<span class="gp-st"><button class="status ${cls}" data-act="advance" data-id="${l.id}" title="${tip}">${label}${arrow}</button><button class="gp-st-more" data-act="stmenu" data-id="${l.id}" aria-label="Velg status"><i data-lucide="chevron-down"></i></button></span>`;
  }
  // C: five dots. Click a dot to set it, the word to go one step on.
  function stepper(l) {
    const s = status(l);
    if (s === 'none' || s === 'pick') return `<button class="btn btn-sm btn-tinted gp-pickbtn" data-act="ideas" data-id="${l.id}"><i data-lucide="${s === 'pick' ? 'lightbulb' : 'plus'}"></i>${s === 'pick' ? 'Velg idé' : 'Legg til idé'}</button>`;
    const i = STEPS.indexOf(s);
    const dots = STEPS.map((k, j) => `${j ? `<span class="ln ${j <= i ? 'on' : ''}"></span>` : ''}<button class="d ${j <= i ? 'on' : ''}" data-act="setst" data-id="${l.id}" data-v="${k}" title="${STEP[k][0]}" aria-label="${STEP[k][0]}"></button>`).join('');
    return `<div class="gp-step s-${s}" role="group" aria-label="Status">${dots}<button class="lbl" data-act="advance" data-id="${l.id}" title="${i < 4 ? 'Klikk: ' + STEP[STEPS[i + 1]][0] : 'Levert'}">${STEP[s][0]}</button></div>`;
  }
  const addRow = () => `<label class="gp-addrow"><i data-lucide="user-plus"></i><input class="gp-addname" id="gp-add" placeholder="${V === 'c' ? 'Legg til mottaker' : 'Legg til mottaker: skriv et navn. Flere sammen: «Marte & Thomas»'}" autocomplete="off"></label>`;
  // A quiet (i): the explanation is there when you want it, and out of the way when you don't.
  const info = (tip, end) => `<span class="gp-info${end ? ' end' : ''}" tabindex="0" role="note" aria-label="${esc(tip)}" data-tip="${esc(tip)}"><i data-lucide="info"></i></span>`;
  function filterChips() {
    const n = { all: S.lines.length };
    PHASES.forEach(([k]) => { n[k] = S.lines.filter(l => phase(l) === k).length; });
    return `<div class="gp-filter">${[['all', 'Alle'], ...PHASES].map(([k, label]) => `<button class="gp-fchip" aria-pressed="${S.filter === k}" data-act="filter" data-v="${k}">${label}<span class="n">${n[k]}</span></button>`).join('')}</div>`;
  }

  // ── Header: occasion, totals, Planlegg | Fått ─────────────────────────────
  function strip() {
    const vs = [['a', 'A', 'Side + rutenett'], ['b', 'B', 'Tabell'], ['c', 'C', 'Mottakerliste']];
    const desc = {
      a: 'Dagens side med seksjoner og panel, ryddet. Rutenettet nederst viser de samme radene som et regneark.',
      b: 'Tabellen er siden, nesten som regnearket. På telefon blir hver rad et kort.',
      c: 'Valgt. Endret etter tilbakemelding 8. desember: mindre tekst, Gitt | Fått, rutenett nederst.',
    };
    return `<nav class="gp-vbar" aria-label="Varianter"><b>Gaveplan</b><a href="03c-gaveplan.html"><span class="hide-phone">Sammenligning</span><span class="only-phone">Alle</span></a>${vs.map(([k, letter, label]) => `<a href="03c-gaveplan-${k}.html"${k === V ? ' aria-current="page"' : ''}>${letter} <span class="hide-phone">${label}</span></a>`).join('')}<span class="spacer"></span>${Q.has('tom') ? '<a href="?">Vis utfylt liste</a>' : '<a href="?tom=1">Start tom</a>'}</nav><p class="gp-vdesc">${desc[V]}</p>`;
  }
  function modeSwitch() {
    const plan = `<i data-lucide="list-checks"></i>Planlegg<span class="n">${S.lines.length}</span>`;
    const fatt = `<i data-lucide="gift"></i>Fått<span class="n">${S.received.length}</span>`;
    if (V === 'a') return `<div class="segmented gp-mode"><button aria-pressed="${S.mode === 'plan'}" data-act="mode" data-v="plan">${plan}</button><button aria-pressed="${S.mode === 'fatt'}" data-act="mode" data-v="fatt">${fatt}</button></div>`;
    return `<div class="segmented gp-mode"><button aria-pressed="true">${plan}</button><a href="03c-gaveplan-a.html?modus=fatt" title="«Fått» er tegnet i variant A">${fatt}<i data-lucide="arrow-up-right" class="ext"></i></a></div>`;
  }
  // C: one line on top, one line of budget (or of «Fått»), and the rest in ⋯.
  function headC() {
    const t = totals(), isOver = t.left < 0, fatt = S.mode === 'fatt';
    const sw = `<div class="segmented gp-mode c"><button aria-pressed="${!fatt}" data-act="mode" data-v="plan"><i data-lucide="gift"></i>Gitt<span class="n">${S.lines.length}</span></button><button aria-pressed="${fatt}" data-act="mode" data-v="fatt"><i data-lucide="package-open"></i>Fått<span class="n">${S.received.length}</span></button></div>`;
    let line;
    if (fatt) {
      const pairs = ftPairs(), ty = pairs.filter(p => S.ty.has(p.key)).length;
      line = `<div class="gp-sum ft"><span class="b"><b>${S.received.length}</b> gaver fra ${new Set(pairs.map(p => p.from)).size} givere</span><span class="b faint">·</span><span class="b gp-tysum ${ty === pairs.length ? 'ok' : ''}"><i data-lucide="circle-check"></i>takk sendt <b>${ty}</b> av ${pairs.length}</span><span class="spacer"></span>
        <div class="segmented gp-seg-sm"><button aria-pressed="${S.ftc === 'til'}" data-act="ftc" data-v="til">Per mottaker</button><button aria-pressed="${S.ftc === 'giver'}" data-act="ftc" data-v="giver">Per giver</button></div></div>`;
    } else {
      const tip = `Brukt er det som er bestilt eller kjøpt. Stripet er valgt, men ikke kjøpt${t.planned ? ` (${kr(t.planned)})` : ''}. ${S.override != null ? `Budsjettet er et felles tak. Mottakerne er til sammen ${kr(t.sumBudget)}.` : 'Budsjettet er summen av mottakerne.'}`;
      line = `<div class="gp-sum ${isOver ? 'over' : ''}">
        <span class="b"><b class="num">${kr(t.spent)}</b> <span class="muted">av</span> <span class="gp-ed num" data-edit="total" title="${S.override != null ? 'Felles tak' : 'Summen av mottakerne'}">${kr(t.budget)}</span></span>
        ${bar(t.spent, t.planned, t.budget)}
        <span class="b ${isOver ? 'bad' : ''}">${isOver ? `${kr(-t.left)} over` : `${kr(t.left)} igjen`}</span>
        <span class="b muted hide-phone">· ${t.ready} av ${t.n} klare</span>
        ${info(tip, true)}</div>`;
    }
    return `<div class="gp-top c">
      <div>
        <h1 class="gp-h1"><button class="gp-occ" data-act="occ" aria-label="Bytt anledning"><span>Jul 2026</span><i data-lucide="chevron-down"></i></button></h1>
        <div class="gp-when"><i data-lucide="snowflake"></i>24. desember · om 16 dager</div>
      </div>
      <div class="actions"><button class="icon-btn" data-act="more" aria-label="Mer"><i data-lucide="ellipsis"></i></button></div>
    </div>
    <div class="gp-cbar">${sw}${line}</div>`;
  }
  function head() {
    if (V === 'c') return headC();
    const t = totals(), isOver = t.left < 0;
    const totalsCard = `<section class="card gp-totals">
      <div><div class="k">Budsjett</div><div class="v num"><span class="gp-ed" data-edit="total">${kr(t.budget)}</span></div>
        <div class="sub">${S.override != null ? `Felles tak · mottakerne er ${kr(t.sumBudget)} · <button class="link" data-act="override-clear">Bruk summen</button>` : `Sum av ${t.n} mottakere · <button class="link" data-act="override">Sett felles</button>`}</div></div>
      <div class="${t.spent > t.budget ? 'over' : ''}"><div class="k">Brukt</div><div class="v num">${kr(t.spent)}</div>${bar(t.spent, t.planned, t.budget)}<div class="sub">Bestilt og kjøpt${t.planned ? ` · ${kr(t.planned)} valgt, ikke kjøpt` : ''}</div></div>
      <div class="${isOver ? 'over' : ''}"><div class="k">Igjen</div><div class="v num">${isOver ? '−' + kr(-t.left) : kr(t.left)}</div><div class="sub">${isOver ? 'Over budsjettet' : 'Av budsjettet'}</div></div>
      <div><div class="k">Klare</div><div class="v num">${t.ready} <small>av ${t.n}</small></div><div class="sub">Pakket eller levert</div></div>
    </section>`;
    return `<div class="gp-top">
      <div>
        <div class="eyebrow">Gaver</div>
        <h1 class="gp-h1"><button class="gp-occ" data-act="occ" aria-label="Bytt anledning"><span>Jul 2026</span><i data-lucide="chevron-down"></i></button></h1>
        <div class="gp-when"><i data-lucide="snowflake"></i>24. desember · om 16 dager · ${t.n} mottakere</div>
      </div>
      <div class="actions">
        ${S.mode === 'plan' ? '<button class="btn" data-act="tamed"><i data-lucide="list-plus"></i><span class="hide-phone">Ta med fra Jul 2025</span></button>' : ''}
        <button class="icon-btn" data-act="more" aria-label="Mer"><i data-lucide="ellipsis"></i></button>
      </div>
    </div>
    ${S.mode === 'plan' ? totalsCard : ''}
    <div class="gp-modes">${modeSwitch()}<span class="hint">${S.mode === 'plan' ? 'Fra 24. desember åpner siden i «Fått».' : 'Det dere får, blir «Fått fra i fjor» i planen neste jul.'}</span></div>`;
  }

  // ── Panel (A, B) and the same sections inside an open row (C) ────────────
  function ideasSection(l, scope) {
    const ideas = [...chosen(l), ...loose(l)];
    const free = S.felles.filter(f => !l.gifts.some(x => x.f === f.id));
    return `<section class="gp-psec">
      <h4>Idéer til jul <span class="n">${ideas.length}</span></h4>
      <form class="gp-addidea" data-form="idea" data-id="${l.id}"><input class="gp-input" id="idea-${scope}-${l.id}" placeholder="Ny idé: skriv, eller lim inn en lenke" autocomplete="off"><button class="btn btn-sm btn-primary"><i data-lucide="plus"></i>Legg til</button></form>
      <div class="gp-ilist">${ideas.map(x => ideaRow(l, x)).join('') || '<p class="small faint gp-none">Ingen idéer ennå. Ønsker fra ønskelisten dukker opp her av seg selv.</p>'}</div>
      ${free.length ? `<div class="gp-fromf"><span class="xs faint">Fra felles idéer</span>${free.map(f => `<button class="chip plain" data-act="fadd" data-f="${f.id}" data-id="${l.id}"><i data-lucide="plus"></i>${esc(f.t)}</button>`).join('')}</div>` : ''}
    </section>`;
  }
  function ideaRow(l, x) {
    const paid = x.ch && PAID.includes(x.st);
    const price = x.price != null ? (paid ? kr(x.price) : 'ca. ' + kr(x.price)) : 'Pris?';
    const end = x.ch
      ? `<span class="status ${STEP[x.st][1]}">${STEP[x.st][0]}</span><button class="icon-btn sm" data-act="unchoose" data-id="${l.id}" data-gid="${x.id}" title="Angre valget" aria-label="Angre valget"><i data-lucide="x"></i></button>`
      : `<button class="btn btn-sm" data-act="choose" data-id="${l.id}" data-gid="${x.id}">${chosen(l).length ? 'Velg også' : 'Velg'}</button>`;
    return `<div class="gp-idea ${x.ch ? 'chosen' : ''}">${thumb(x)}
      <div class="grow"><div class="t">${esc(x.t)}</div>
        <div class="meta">${x.shop ? `<span>${esc(x.shop)}</span>` : ''}<span class="gp-ed num" data-edit="price" data-id="${l.id}" data-gid="${x.id}" title="Endre prisen">${price}</span>${srcTag(x)}</div>
        ${x.similar ? `<div class="dupe"><i data-lucide="triangle-alert"></i>${esc(x.similar)}</div>` : ''}</div>
      ${end}</div>`;
  }
  function histSection(l) {
    const h = history(l)[S.hist];
    const rows = h.length ? h.map(([occ, items]) => `<div class="gp-hocc">${esc(occ)}</div>${items.map(([t, who, price, ph]) => `<div class="gp-hrow ${who === 'dere' ? 'ours' : ''}">${thumb({ ph }, 'xs')}<div class="grow"><div class="t">${esc(t)}</div><div class="from">${S.hist === 'fikk' ? 'fra' : 'til'} <b>${esc(who)}</b></div></div>${price ? `<span class="xs faint num">${kr(price)}</span>` : ''}</div>`).join('')}`).join('') : '<p class="small faint">Ingenting registrert.</p>';
    return `<section class="gp-psec">
      <div class="gp-psec-head"><h4>Historikk</h4><div class="segmented gp-seg-sm"><button aria-pressed="${S.hist === 'fikk'}" data-act="hist" data-v="fikk">Fikk</button><button aria-pressed="${S.hist === 'ga'}" data-act="hist" data-v="ga">Ga</button></div></div>
      ${l.insight ? `<p class="gp-insight"><i data-lucide="sparkles"></i><span>${esc(l.insight)}</span></p>` : ''}
      ${rows}
    </section>`;
  }
  function noteSection(l) {
    return `<section class="gp-psec">
      <h4>Notat om ${esc(firstNames(l))}</h4>
      <div class="gp-note gp-ed" data-edit="note" data-id="${l.id}">${l.note ? esc(l.note) : '<span class="faint">Størrelser, allergier, hva de samler på …</span>'}</div>
      <p class="xs faint gp-note-hint">Gjelder alle anledninger. «Kommentar» i planen gjelder bare denne julen.</p>
    </section>`;
  }
  function panel(l) {
    const c = cost(l), e = est(l);
    const left = l.budget == null ? '' : over(l) ? `${kr(c - l.budget)} over` : `${kr(l.budget - c)} igjen`;
    return `<div class="grabber"></div>
      <header class="gp-ph">${av(l)}<div class="grow"><h3>${esc(l.name)}</h3><div class="small muted">${esc(l.rel)}${l.private ? ' · <span class="gp-lk"><i data-lucide="lock"></i> Skjult for Ola</span>' : ''}</div></div>
        <button class="icon-btn" data-act="close" aria-label="Lukk"><i data-lucide="x"></i></button></header>
      <div class="gp-pbody">
        <div class="gp-pbud">
          <div><span class="k">Budsjett</span><span class="v num gp-ed" data-edit="budget" data-id="${l.id}">${l.budget != null ? kr(l.budget) : 'Sett'}</span></div>
          <div><span class="k">Brukt</span><span class="v num ${over(l) ? 'bad' : ''}">${kr(c)}</span></div>
          <div class="grow">${bar(c, e, l.budget)}<span class="xs ${over(l) ? 'bad' : 'faint'}">${left}${e ? ` · ${kr(e)} valgt, ikke kjøpt` : ''}</span></div>
        </div>
        ${ideasSection(l, 'p')}
        ${histSection(l)}
        ${noteSection(l)}
      </div>`;
  }
  function fellesCard() {
    return `<section class="card gp-felles">
      <div class="card-head"><h3>Felles idéer</h3><span class="tag">${S.felles.length}</span></div>
      <p class="gp-felles-lead">Gaver som kan passe hvem som helst. «Gi til» gjør dem til en idé hos én eller flere.</p>
      <form class="gp-felles-add" data-form="felles"><input class="gp-input" id="gp-felles-new" placeholder="Ny felles idé" autocomplete="off"></form>
      <div class="rows">${S.felles.map(f => {
        const to = givenTo(f);
        return `<div class="row gp-fi"><div class="grow"><div class="title">${esc(f.t)}</div><div class="sub">${[f.shop, f.price ? 'ca. ' + kr(f.price) : ''].filter(Boolean).map(esc).join(' · ') || 'Uten pris'}</div>
          ${to.length ? `<div class="gp-fto">${to.map(l => `<span class="chip plain">${esc(l.short)}</span>`).join('')}</div>` : ''}</div>
          <button class="btn btn-sm" data-act="fgive" data-f="${f.id}">Gi til…</button></div>`;
      }).join('')}</div>
    </section>`;
  }

  // ── The table: B's page and A's dock ─────────────────────────────────────
  function table(grid) {
    const ls = V === 'c' ? gridRows() : filtered(), t = totals(ls), small = grid === 'dock';
    const isFiltered = V === 'c' ? S.gq.trim() || S.gst !== 'all' : S.filter !== 'all';
    const COLS = [['who', 'Til'], ['budget', 'Budsjett', 'num'], ['gift', 'Gave'], ['cost', 'Kostnad', 'num'], ['status', 'Status'], ['last', 'Fått fra i fjor'], ['comment', 'Kommentar']];
    // C: click a header to sort (up, down, off). In the app this is the DataTable component.
    const th = ([k, label, cls]) => {
      if (V !== 'c') return `<th${cls ? ` class="${cls}"` : ''}>${label}</th>`;
      const on = S.sort && S.sort[0] === k ? S.sort[1] : 0;
      return `<th class="${cls || ''}" aria-sort="${on > 0 ? 'ascending' : on < 0 ? 'descending' : 'none'}"><button class="gp-sort ${on ? 'on' : ''}" data-act="sort" data-v="${k}">${label}<i data-lucide="${on > 0 ? 'arrow-up' : on < 0 ? 'arrow-down' : 'arrow-up-down'}"></i></button></th>`;
    };
    return `<div class="gp-twrap"><table class="gp-table ${small ? 'is-grid' : ''}" data-grid="${grid}">
      <colgroup><col class="c-who"><col class="c-bud"><col class="c-gift"><col class="c-cost"><col class="c-st"><col class="c-last"><col class="c-com"></colgroup>
      <thead><tr>${COLS.map(th).join('')}</tr></thead>
      <tbody>${ls.map(l => trow(l, grid, small)).join('')}</tbody>
      <tfoot>
        <tr class="gp-tadd"><td colspan="7"><label class="gp-addcell"><i data-lucide="plus"></i><input class="gp-addname cell-input" id="gp-add-${grid}" placeholder="Ny mottaker: skriv et navn og trykk Enter" autocomplete="off"></label></td></tr>
        ${V === 'c' && !ls.length ? '<tr class="gp-tnone"><td colspan="7">Ingen treff</td></tr>' : ''}
        <tr class="gp-tsum"><td>Sum${isFiltered ? ' (filtrert)' : ''}</td><td class="num">${num(t.sumBudget)}</td><td></td><td class="num ${t.spent > t.sumBudget ? 'bad' : ''}">${num(t.spent)}</td><td colspan="3" class="faint">${t.planned ? `+ ca. ${num(t.planned)} valgt, ikke kjøpt` : ''}</td></tr>
      </tfoot></table></div>`;
  }
  function trow(l, grid, small) {
    const c = chosen(l), rest = loose(l), co = cost(l), e = est(l), open = S.open.has(l.id);
    const gift = c.length
      ? `${thumb(c[0], small ? 'xs' : 'sm')}<span class="tt"><span class="t">${esc(c[0].t)}${c.length > 1 ? ` <span class="tag">+${c.length - 1}</span>` : ''}</span>${c[0].shop ? `<span class="shop">${esc(c[0].shop)}</span>` : ''}</span>`
      : `<span class="faint">${rest.length ? 'Ikke valgt' : 'Skriv en gave'}</span>`;
    const toggle = l.gifts.length ? `<button class="gp-ideas ${open ? 'on' : ''}" data-act="toggle" data-id="${l.id}" title="${open ? 'Skjul idéene' : 'Vis idéene'}"><i data-lucide="lightbulb"></i>${rest.length ? `${rest.length}<span class="w"> ${ideaWord(rest.length)}</span>` : '<span class="w">Idéer</span>'}<i data-lucide="${open ? 'chevron-up' : 'chevron-down'}"></i></button>` : '';
    const costCell = co ? num(co) : e ? `<span class="faint">ca. ${num(e)}</span>` : '';
    const costAttr = c.length === 1 ? `data-edit="cost" data-id="${l.id}"` : '';
    const tip = over(l) ? `${kr(co - l.budget)} over budsjettet` : c.length > 1 ? `Sum av ${c.length} gaver. Endre prisene under idéene.` : '';
    return `<tr class="gp-tr ${S.sel === l.id ? 'sel' : ''} ${open ? 'open' : ''}" data-row="${l.id}">
      <td class="gp-tdwho"><button class="gp-who" data-act="select" data-id="${l.id}" title="Åpne ${esc(l.short)}">${av(l, small ? 'xs' : 'sm')}<span class="nm"><span class="n">${esc(l.name)}</span><span class="r">${esc(l.rel)}</span></span>${lock(l)}</button></td>
      <td class="num ed" data-edit="budget" data-id="${l.id}">${l.budget != null ? num(l.budget) : ''}</td>
      <td class="gp-tdgift"><div class="gp-gcell"><span class="ed gp-gtxt" data-edit="gift" data-id="${l.id}">${gift}</span>${toggle}</div></td>
      <td class="num ${c.length === 1 ? 'ed' : ''} ${over(l) ? 'bad' : ''}" ${costAttr} title="${tip}">${costCell}</td>
      <td>${stBtn(l)}</td>
      <td class="gp-tdlast">${esc(l.last || '')}</td>
      <td class="ed gp-tdcom" data-edit="comment" data-id="${l.id}">${esc(l.comment || '')}</td>
    </tr>${open ? subRows(l, grid) : ''}`;
  }
  function subRows(l, grid) {
    const all = [...chosen(l), ...loose(l)];
    return all.map(x => `<tr class="gp-sub ${x.ch ? 'chosen' : ''}" data-row="${l.id}">
      <td class="gp-sublead">${x.ch ? '<span class="gp-src ok">Valgt</span>' : ''}${srcTag(x)}</td>
      <td></td>
      <td><div class="gp-gcell">${thumb(x, 'xs')}<span class="t">${esc(x.t)}</span>${x.shop ? `<span class="shop">${esc(x.shop)}</span>` : ''}</div></td>
      <td class="num ed" data-edit="price" data-id="${l.id}" data-gid="${x.id}">${x.price != null ? (x.ch && PAID.includes(x.st) ? num(x.price) : `<span class="faint">ca. ${num(x.price)}</span>`) : ''}</td>
      <td>${x.ch ? `<button class="btn btn-sm btn-ghost" data-act="unchoose" data-id="${l.id}" data-gid="${x.id}">Angre valg</button>` : `<button class="btn btn-sm" data-act="choose" data-id="${l.id}" data-gid="${x.id}">${chosen(l).length ? 'Velg også' : 'Velg'}</button>`}</td>
      <td colspan="2">${x.similar ? `<span class="dupe"><i data-lucide="triangle-alert"></i>${esc(x.similar)}</span>` : ''}</td>
    </tr>`).join('') + `<tr class="gp-sub gp-subadd" data-row="${l.id}"><td></td><td></td><td colspan="5"><form data-form="idea" data-id="${l.id}"><input class="cell-input" id="idea-${grid}-${l.id}" placeholder="+ Ny idé til ${esc(l.short)}: skriv, eller lim inn en lenke" autocomplete="off"></form></td></tr>`;
  }

  // ── Variant A: sections + panel, grid in a dock ──────────────────────────
  function bodyA() {
    if (!S.lines.length) return empty();
    const sel = S.sel && line(S.sel);
    const secs = PHASES.map(([k, title, hint]) => {
      const ls = S.lines.filter(l => phase(l) === k);
      if (!ls.length) return '';
      const fold = k === 'done' && !S.showDone;
      const body = fold
        ? `<button class="row gp-fold" data-act="showdone"><span class="avatar-stack">${ls.slice(0, 4).map(l => av(l, 'xs')).join('')}</span><span class="grow">${esc(andList(ls.length > 4 ? [...ls.slice(0, 3).map(l => l.short), `${ls.length - 3} til`] : ls.map(l => l.short)))} er klare</span><span class="link">Vis<i data-lucide="chevron-down"></i></span></button>`
        : ls.map(rowA).join('');
      return `<section class="gp-sec"><div class="gp-sec-head"><h2>${title}</h2><span class="tag">${ls.length}</span><span class="hint">${hint}</span></div><div class="card rows">${body}</div></section>`;
    }).join('');
    return `<div class="gp-a ${sel ? 'has-sel' : ''}">
      <div class="gp-a-main">${secs}${addRow()}<p class="gp-tip"><i data-lucide="mouse-pointer-click"></i>Klikk en mottaker for idéer, historikk og notat. Statusen går ett steg videre for hvert klikk.</p></div>
      <div class="gp-a-side">${sel ? `<aside class="card gp-panel" aria-label="${esc(sel.name)}">${panel(sel)}</aside>` : ''}${fellesCard()}</div>
    </div>${sel ? '<div class="gp-scrim" data-act="close"></div>' : ''}`;
  }
  const rowA = l => `<div class="row gp-arow ${S.sel === l.id ? 'selected' : ''}" data-act="select" data-id="${l.id}" data-row="${l.id}" tabindex="0">
      ${av(l)}
      <div class="grow"><div class="title"><span class="nm">${esc(l.name)}</span>${lock(l)}<span class="rel">${esc(l.rel)}</span></div><div class="gp-line">${giftInline(l)}</div></div>
      ${budMini(l)}
      ${stBtn(l)}
    </div>`;
  // C: the same grid, with a search field and status chips; full screen covers the whole window.
  function dockHtmlC() {
    const st = S.dock;
    const n = Object.fromEntries(GST.map(([k]) => [k, S.lines.filter(l => inGst(l, k)).length]));
    const tool = `<div class="gp-gtool">
      <label class="gp-gsearch"><i data-lucide="search"></i><input id="gp-gq" type="search" value="${esc(S.gq)}" placeholder="Søk i navn, gaver, kommentarer" autocomplete="off"></label>
      <div class="gp-filter">${GST.filter(([k]) => k === 'all' || n[k]).map(([k, label]) => `<button class="gp-fchip" aria-pressed="${S.gst === k}" data-act="gst" data-v="${k}">${label}<span class="n">${n[k]}</span></button>`).join('')}</div>
      ${S.sort ? '<button class="link xs" data-act="sort-clear">Nullstill sortering</button>' : ''}
    </div>`;
    return `<div class="gp-grip" data-grip title="Dra for å endre høyden"></div>
      <div class="gp-dbar" data-act="dock">
        <i data-lucide="sheet"></i><b>Rutenett</b>
        <span class="gp-dbar-note">${S.lines.length} mottakere</span>
        <span class="spacer"></span>
        <button class="icon-btn sm" data-act="dock-full" title="${st === 'full' ? 'Avslutt fullskjerm (Esc)' : 'Fullskjerm'}" aria-label="Fullskjerm"><i data-lucide="${st === 'full' ? 'minimize-2' : 'maximize-2'}"></i></button>
        <button class="icon-btn sm" data-act="dock" title="${st === 'bar' ? 'Åpne' : 'Lukk'}" aria-label="${st === 'bar' ? 'Åpne' : 'Lukk'}"><i data-lucide="${st === 'bar' ? 'chevron-up' : 'chevron-down'}"></i></button>
      </div>
      <div class="gp-dbody">${st !== 'bar' ? tool + table('dock') : ''}</div>`;
  }
  function dockHtml() {
    if (V === 'c') return dockHtmlC();
    const st = S.dock;
    return `<div class="gp-grip" data-grip title="Dra for å endre høyden"></div>
      <div class="gp-dbar" data-act="dock">
        <i data-lucide="sheet"></i><b>Rutenett</b>
        <span class="gp-dbar-note">${S.lines.length} mottakere${st === 'bar' ? ' · klikk for å åpne som regneark' : ' · det du endrer her, endres på siden med en gang'}</span>
        <span class="spacer"></span>
        ${st !== 'bar' ? `<span class="hide-phone">${filterChips()}</span>` : ''}
        <button class="icon-btn sm hide-phone" data-act="csv" title="Last ned som CSV (Excel)" aria-label="Last ned CSV"><i data-lucide="download"></i></button>
        <button class="icon-btn sm" data-act="dock-full" title="${st === 'full' ? 'Avslutt fullskjerm' : 'Fullskjerm'}" aria-label="Fullskjerm"><i data-lucide="${st === 'full' ? 'minimize-2' : 'maximize-2'}"></i></button>
        <button class="icon-btn sm" data-act="dock" title="${st === 'bar' ? 'Åpne' : 'Lukk'}" aria-label="${st === 'bar' ? 'Åpne' : 'Lukk'}"><i data-lucide="${st === 'bar' ? 'chevron-up' : 'chevron-down'}"></i></button>
      </div>
      <div class="gp-dbody">${st !== 'bar' ? table('dock') : ''}</div>`;
  }

  // ── Variant B: the table is the page ─────────────────────────────────────
  function bodyB() {
    if (!S.lines.length) return empty();
    const sel = S.sel && line(S.sel);
    const fstrip = `<div class="gp-fstrip"><span class="lbl"><i data-lucide="lightbulb"></i>Felles idéer</span>${S.felles.map(f => {
      const n = givenTo(f).length;
      return `<button class="gp-fchip2" data-act="fgive" data-f="${f.id}" title="Gi til…">${esc(f.t)}${n ? `<span class="n">${n}</span>` : ''}</button>`;
    }).join('')}<form data-form="felles" class="gp-fstrip-add"><input class="gp-input sm" id="gp-felles-new" placeholder="+ Ny felles idé" autocomplete="off"></form></div>`;
    return `<div class="gp-b">
      <div class="gp-toolbar">${filterChips()}<span class="spacer"></span><span class="xs faint hide-phone">Klikk en celle for å skrive · Enter går ned · Tab går til høyre</span><button class="btn btn-sm hide-phone" data-act="csv"><i data-lucide="download"></i>CSV</button></div>
      ${fstrip}
      <div class="card gp-tcard hide-phone">${table('b')}</div>
      <div class="gp-cards only-phone">${filtered().map(cardB).join('')}${addRow()}</div>
    </div>
    ${sel ? `<aside class="card gp-panel gp-drawer" aria-label="${esc(sel.name)}">${panel(sel)}</aside><div class="gp-scrim" data-act="close"></div>` : ''}`;
  }
  const cardB = l => `<div class="card gp-pcard" data-act="select" data-id="${l.id}" data-row="${l.id}">
      <div class="gp-pc-top">${av(l)}<div class="grow"><div class="title">${esc(l.name)}${lock(l)}</div><div class="sub">${esc(l.rel)}</div></div>${stBtn(l)}</div>
      <div class="gp-pc-gift">${giftInline(l)}</div>
      ${budMini(l)}
    </div>`;

  // ── Variant C: one row per recipient, opens in place ─────────────────────
  // Revised 8 Dec: no filter, no side card, no explanations. The open row is ideas, a note and a quiet «Tidligere år».
  function bodyC() {
    if (!S.lines.length) return empty();
    const sheet = phone() && [...S.open].map(line).filter(Boolean).pop();
    return `<div class="gp-c">
      <div class="gp-rhead hide-phone"><span></span><span></span><span>Til</span><span>Gave</span><span>Budsjett</span><span>Status</span></div>
      <div class="gp-rl">${S.lines.map(rowC).join('')}</div>
      ${addRow()}
    </div>
    ${sheet ? `<aside class="card gp-panel gp-csheet" aria-label="${esc(sheet.name)}">${sheetC(sheet)}</aside><div class="gp-scrim" data-act="close"></div>` : ''}`;
  }
  function ideaC(l, x) {
    const paid = x.ch && PAID.includes(x.st);
    const price = x.price != null ? (paid ? kr(x.price) : 'ca. ' + kr(x.price)) : 'pris?';
    return `<div class="gp-ci ${x.ch ? 'chosen' : ''}">
      <button class="gp-cpick" data-act="${x.ch ? 'unchoose' : 'choose'}" data-id="${l.id}" data-gid="${x.id}" aria-pressed="${x.ch}" title="${x.ch ? 'Valgt. Klikk for å angre' : 'Velg denne'}" aria-label="${x.ch ? 'Angre valget' : 'Velg'} ${esc(x.t)}"><i data-lucide="${x.ch ? 'circle-check' : 'circle'}"></i></button>
      <span class="t">${esc(x.t)}${x.shop ? `<span class="shop"> · ${esc(x.shop)}</span>` : ''}${x.similar ? `<span class="dupe" title="${esc(x.similar)}"><i data-lucide="triangle-alert"></i></span>` : ''}</span>
      <span class="gp-ed num p ${x.price == null ? 'faint' : ''}" data-edit="price" data-id="${l.id}" data-gid="${x.id}" title="Endre prisen">${price}</span>
      ${x.ch ? `<span class="status ${STEP[x.st][1]}">${STEP[x.st][0]}</span>` : ''}
    </div>`;
  }
  function ideasC(l) {
    const ideas = [...chosen(l), ...loose(l)];
    const free = S.felles.filter(f => !l.gifts.some(x => x.f === f.id));
    return `<section class="gp-psec">
      <h4>Idéer</h4>
      <div class="gp-cil">${ideas.map(x => ideaC(l, x)).join('') || '<p class="small faint gp-none">Ingen idéer ennå.</p>'}</div>
      <form class="gp-cadd" data-form="idea" data-id="${l.id}"><i data-lucide="plus"></i><input id="idea-c-${l.id}" placeholder="Ny idé eller lenke" autocomplete="off" enterkeyhint="done"></form>
      ${free.length ? `<button class="gp-fpick" data-act="fpick" data-id="${l.id}"><i data-lucide="lightbulb"></i>Fra felles idéer…</button>` : ''}
    </section>`;
  }
  const noteC = l => `<section class="gp-psec">
      <h4>Notat om ${esc(firstNames(l))}${info('Gjelder alle anledninger')}</h4>
      <div class="gp-note gp-ed" data-edit="note" data-id="${l.id}">${l.note ? esc(l.note) : '<span class="faint">Størrelser, allergier, ønsker …</span>'}</div>
    </section>`;
  function pastSecC(l) {
    const occ = pastC(l);
    if (!occ.length) return `<section class="gp-psec gp-past"><span class="xs faint">Ingen gaver fra tidligere år</span></section>`;
    const open = S.past.has(l.id), last = occ.find(([, x]) => x.ga.length);
    return `<section class="gp-psec gp-past">
      <button class="gp-pastbtn" data-act="past" data-id="${l.id}" aria-expanded="${open}"><i data-lucide="${open ? 'chevron-down' : 'chevron-right'}"></i>Tidligere år${!open && last ? `<span class="faint"> · ${esc(last[0].replace(/^Jul 2025$/, 'i fjor'))}: ${esc(last[1].ga[0].replace(/ \(.*\)$/, ''))}</span>` : ''}</button>
      ${open ? `<div class="gp-pastl">${occ.map(([o, x]) => `<div class="o">${esc(o)}</div><div>${x.ga.length ? `<span class="faint">Ga</span> ${esc(x.ga.join(', '))}` : ''}${x.ga.length && x.fikk.length ? '<br>' : ''}${x.fikk.length ? `<span class="faint">Fikk</span> ${esc(x.fikk.join(', '))}` : ''}</div>`).join('')}</div>` : ''}
    </section>`;
  }
  // Phone: the open row is a sheet.
  const sheetC = l => `<div class="grabber"></div>
      <header class="gp-ph">${av(l)}<div class="grow"><h3>${esc(l.name)}</h3><div class="small muted">${esc(l.rel)}${l.private ? ' · <span class="gp-lk"><i data-lucide="lock"></i> Skjult for Ola</span>' : ''}</div></div>
        <button class="icon-btn" data-act="close" aria-label="Lukk"><i data-lucide="x"></i></button></header>
      <div class="gp-csrow">${budMini(l)}<div class="gp-rs">${stepper(l)}</div></div>
      <div class="gp-pbody">${ideasC(l)}${noteC(l)}${pastSecC(l)}</div>`;
  function rowC(l) {
    const open = S.open.has(l.id) && !phone();
    return `<article class="card gp-ri ${open ? 'open' : ''}" data-row="${l.id}">
      <div class="gp-rr" data-act="expand" data-id="${l.id}" tabindex="0" aria-expanded="${open}">
        <i data-lucide="chevron-right" class="chev"></i>
        <span class="gp-rav">${av(l)}</span>
        <div class="gp-rn"><div class="title">${esc(l.name)}${lock(l)}</div><div class="sub">${esc(l.rel)}</div></div>
        <div class="gp-rg">${giftInline(l)}</div>
        <div class="gp-rb">${budMini(l)}</div>
        <div class="gp-rs">${stepper(l)}</div>
      </div>
      ${open ? `<div class="gp-rx c">
        <div class="gp-rx-col">${ideasC(l)}</div>
        <div class="gp-rx-col">${noteC(l)}${pastSecC(l)}</div>
      </div>` : ''}
    </article>`;
  }

  // ── Empty list: nobody is on it until you put them there ─────────────────
  function empty() {
    const n = ALL.filter(l => l.prev).length + PREV_EXTRA.length;
    return `<section class="card gp-empty">
      <span class="icon-tile"><i data-lucide="list-plus"></i></span>
      <h2>Hvem skal få gave til jul i år?</h2>
      ${V === 'c' ? '' : '<p>Listen er din, og ingen kommer på den av seg selv. Start med dem dere ga til i fjor, eller skriv et navn.</p>'}
      <button class="btn btn-primary" data-act="tamed"><i data-lucide="list-plus"></i>Ta med fra Jul 2025 · ${n}</button>
      ${addRow()}
    </section>`;
  }

  // ── «Fått»: Christmas Eve, fast (A only) ─────────────────────────────────
  function allGivers() {
    const ls = S.lines.filter(l => !l.group);
    return [...ls, ...S.givers.filter(x => !ls.some(l => l.id === x.id))];
  }
  function fatt() {
    const givers = [...new Set(S.received.map(r => r.from))];
    const thanked = givers.filter(id => S.thanked.has(id)).length;
    const waiting = WAITING.filter(id => !givers.includes(id));
    const fra = S.fra && giver(S.fra);
    const chipOrder = [...(fra ? [fra] : []), ...waiting.map(giver), ...allGivers()].filter((x, i, a) => a.findIndex(y => y.id === x.id) === i);
    const ftRow = (r, show) => `<div class="row gp-ftr" data-row="${r.id}"><span class="t grow">${esc(r.what)}</span>${show === 'to' ? r.to.map(k => `<span class="gp-tochip">${famName(k)}</span>`).join('') : `<span class="small muted">fra ${esc(giver(r.from).short)}</span>`}<button class="icon-btn sm" data-act="ft-del" data-v="${r.id}" aria-label="Slett"><i data-lucide="trash-2"></i></button></div>`;
    const groups = S.ftBy === 'giver'
      ? givers.map(id => {
        const x = giver(id), items = S.received.filter(r => r.from === id), t = S.thanked.has(id);
        return `<section class="card gp-ftg" data-row="${id}"><header class="gp-ftg-head">${av(x, 'sm')}<div class="grow"><b>${esc(x.short)}</b><span class="xs faint">${items.length} ${items.length === 1 ? 'gave' : 'gaver'}</span></div>
          <button class="icon-btn sm" data-act="fra" data-v="${id}" title="Legg til mer fra ${esc(x.short)}" aria-label="Legg til mer"><i data-lucide="plus"></i></button>
          <button class="gp-thanks" data-act="thanks" data-v="${id}" aria-pressed="${t}"><i data-lucide="${t ? 'circle-check' : 'circle'}"></i>Takk sendt</button></header>
          <div class="rows">${items.map(r => ftRow(r, 'to')).join('')}</div></section>`;
      })
      : FAMILY.map(([k, label]) => {
        const items = S.received.filter(r => r.to.includes(k));
        return items.length ? `<section class="card gp-ftg"><header class="gp-ftg-head"><div class="grow"><b>${k === 'oss' ? 'Oss to' : label}</b><span class="xs faint">${items.length} ${items.length === 1 ? 'gave' : 'gaver'}</span></div></header><div class="rows">${items.map(r => ftRow(r, 'from')).join('')}</div></section>` : '';
      });
    return `<div class="gp-ft">
      <section class="card gp-fte" aria-label="Registrer gave">
        <div class="gp-fte-grid">
          <div class="f-fra"><label for="ft-fra">Fra</label>
            <div class="gp-fra-in hide-phone">${fra ? `<span class="gp-fra-sel">${av(fra, 'xs')}<span class="grow">${esc(fra.short)}</span><button type="button" data-act="fra-clear" title="Bytt giver (Esc)" aria-label="Bytt giver"><i data-lucide="x"></i></button></span>` : ''}<input class="gp-input lg" id="ft-fra" placeholder="Hvem er gaven fra?" autocomplete="off" ${fra ? 'hidden' : ''}></div>
            <div class="gp-fra-chips only-phone">${chipOrder.map(x => `<button class="chip" data-act="fra" data-v="${x.id}" aria-pressed="${S.fra === x.id}">${av(x, 'xs')}${esc(x.short)}</button>`).join('')}<button class="chip plain" data-act="fra-new"><i data-lucide="plus"></i>Annen</button></div>
          </div>
          <div class="f-hva"><label for="ft-hva">Hva</label><div class="gp-inwrap"><input class="gp-input lg" id="ft-hva" placeholder="Hva fikk dere?" autocomplete="off" enterkeyhint="send"><button class="icon-btn" type="button" title="Ta bilde av gaven" aria-label="Ta bilde"><i data-lucide="camera"></i></button><button class="gp-send only-phone" data-act="ft-add" aria-label="Legg til"><i data-lucide="arrow-up"></i></button></div></div>
          <button class="btn btn-primary f-go hide-phone" data-act="ft-add"><i data-lucide="corner-down-left"></i>Legg til</button>
          <div class="f-til"><label>Til</label><div class="gp-til">${FAMILY.map(([k, label], i) => `<button type="button" class="gp-tilc" data-act="til" data-v="${k}" aria-pressed="${S.til.has(k)}" title="Alt+${i + 1}">${label}</button>`).join('')}</div></div>
        </div>
        ${waiting.length ? `<div class="gp-wait hide-phone"><span class="xs faint">Ga dere noe i fjor, ikke registrert ennå:</span>${waiting.map(id => `<button class="chip" data-act="fra" data-v="${id}">${av(giver(id), 'xs')}${esc(giver(id).short)}</button>`).join('')}</div>` : ''}
        <p class="gp-kbd hide-phone"><kbd>Enter</kbd> lagrer, og du står i «Hva» igjen · «Fra» og «Til» blir stående til du bytter · <kbd>Alt</kbd>+<kbd>1</kbd>–<kbd>5</kbd> velger «Til» · <kbd>Esc</kbd> bytter giver</p>
      </section>
      <div class="gp-ft-head">
        <h2>Fått til jul</h2><span class="tag">${S.received.length} gaver fra ${givers.length}</span><span class="tag ${thanked === givers.length ? 'ok' : ''}"><i data-lucide="mail-check"></i>Takk sendt til ${thanked} av ${givers.length}</span>
        <span class="spacer"></span>
        <div class="segmented gp-seg-sm"><button aria-pressed="${S.ftBy === 'giver'}" data-act="ftby" data-v="giver">Per giver</button><button aria-pressed="${S.ftBy === 'til'}" data-act="ftby" data-v="til">Per mottaker</button></div>
      </div>
      <div class="gp-ftlist">${groups.join('')}</div>
      <p class="gp-ft-next"><i data-lucide="history"></i><span>Neste jul står dette i kolonnen «Fått fra i fjor», og i historikken til hver giver. «Takk sendt» gjelder alt fra samme giver.</span></p>
    </div>`;
  }

  // ── C «Fått»: like the note on the phone. A heading, then «Giver: gave, gave» ──
  function fattC() {
    const pairs = ftPairs();
    const ln = (p, label) => {
      const on = S.ty.has(p.key);
      return `<div class="gp-nl ${on ? 'ty' : ''}" data-row="${p.key}"><span class="w"><b>${esc(label)}:</b> ${p.items.map(r => esc(r.what)).join(', ')}</span>
        <button class="gp-ty" data-act="ty" data-v="${p.key}" aria-pressed="${on}" title="${on ? 'Takk er sendt' : 'Merk: takk sendt'}"><i data-lucide="${on ? 'circle-check' : 'circle'}"></i><span>takk sendt</span></button>
        <button class="gp-nldel" data-act="ftc-del" data-v="${p.key}" title="Slett linjen" aria-label="Slett linjen"><i data-lucide="x"></i></button></div>`;
    };
    const field = (attr, id, ph) => `<form class="gp-ftf" data-form="ftc" ${attr}><input class="gp-ftin" id="${id}" placeholder="${ph}" autocomplete="off" autocapitalize="sentences" enterkeyhint="done"></form>`;
    let secs;
    if (S.ftc === 'til') {
      secs = FT_TIL.map(([k, label], i) => `<section class="gp-nsec"><h3>${label}</h3>${pairs.filter(p => p.to === k).map(p => ln(p, gName(p.from))).join('')}
        ${field(`data-to="${k}"`, `ftc-t-${k}`, i ? 'Giver: gave, gave' : 'Mormor og morfar: sokker, 500 kr')}</section>`);
    } else {
      const ids = [...new Set([...pairs.map(p => p.from), ...S.ftExtra])];
      secs = ids.map(id => `<section class="gp-nsec"><h3>${esc(gName(id))}</h3>${pairs.filter(p => p.from === id).map(p => ln(p, tilName(p.to))).join('')}
        ${field(`data-from="${id}"`, `ftc-g-${id}`, 'Til hvem: gave, gave')}</section>`);
      secs.push(`<section class="gp-nsec"><h3 class="faint">Ny giver</h3>${field('data-new="1"', 'ftc-new', 'Navn på giveren')}</section>`);
    }
    return `<div class="card gp-notes"><div class="gp-ncols">${secs.join('')}</div></div>`;
  }
  const normName = s => s.toLowerCase().replace(/\s+og\s+|\s*&\s*/g, ' & ').replace(/\s+/g, ' ').trim();
  const giverNames = x => [x.short, x.name, ALIAS[x.id]].filter(Boolean).map(normName);
  function matchGivers(text) {
    const q = normName(text);
    if (!q) return [];
    const all = allGivers();
    return [...all.filter(x => giverNames(x).some(s => s === q)), ...all.filter(x => giverNames(x).some(s => s.startsWith(q) || s.includes(' ' + q)))].filter((x, i, a) => a.indexOf(x) === i);
  }
  function parseTil(text) {
    const ks = text.toLowerCase().split(/\s+og\s+|\s*&\s*|\s*,\s*/).map(w => w.trim()).filter(Boolean).map(w => w === 'oss' || w === 'begge' ? 'oss' : (FT_TIL.find(([k, label]) => k === w || label.toLowerCase() === w) || [])[0]);
    if (!ks.length || ks.some(k => !k)) return null;
    const set = new Set(ks);
    if (set.has('kari') && set.has('ola')) { set.delete('kari'); set.delete('ola'); set.add('oss'); }
    return [...set];
  }
  function ftcSubmit(form, inp) {
    const text = inp.value.trim();
    if (form.dataset.new) {
      const x = matchGivers(text)[0] || newGiver(text);
      if (!S.ftExtra.includes(x.id)) S.ftExtra.push(x.id);
      inp.value = '';
      render();
      focusId(`ftc-g-${x.id}`);
      return;
    }
    const i = text.indexOf(':');
    if (i < 0) {
      if (form.dataset.to && popKey === 'ftg' && ftgList.length) { fillGiver(inp, ftgList[0]); return; }
      toast(form.dataset.to ? 'Skriv giveren, kolon og gavene: «Mormor: sokker, bok»' : 'Skriv hvem, kolon og gavene: «Ella: sokker»');
      return;
    }
    const who = text.slice(0, i).trim(), items = text.slice(i + 1).split(',').map(s => s.trim()).filter(Boolean);
    if (!who || !items.length) return;
    let from, to;
    if (form.dataset.to) { from = (matchGivers(who)[0] || newGiver(who)).id; to = [form.dataset.to]; }
    else { from = form.dataset.from; to = parseTil(who); if (!to) { toast(`Fant ikke «${who}». Skriv Ella, Emil, Kari, Ola eller oss`); return; } }
    snapshot();
    items.forEach((what, j) => S.received.unshift({ id: 'r' + Date.now() + j, from, what, to }));
    S.ftExtra = S.ftExtra.filter(id => id !== from);
    inp.value = '';
    closePop();
    render();
    focusId(inp.id);
    to.forEach(k => flash(from + '|' + k));
    toast(`${gName(from)}: ${items.join(', ')} til ${andList(to.map(tilName))}`, true);
  }
  function newGiver(name) {
    const short = name.replace(/^\w/, c => c.toUpperCase());
    const x = { id: 'x' + Date.now(), short, av: [[initials(short), hue(short)]] };
    S.givers.push(x);
    return x;
  }
  let ftgList = [];
  function fillGiver(inp, x) {
    inp.value = (x ? gName(x.id) : inp.value.trim()) + ': ';
    closePop();
    inp.focus();
  }
  function suggestFtGiver(inp) {
    const v = inp.value;
    if (!v.trim() || v.includes(':')) { if (popKey === 'ftg') closePop(); return; }
    ftgList = matchGivers(v).slice(0, 5);
    openPop(inp, `<div class="menu-label">Fra</div>${ftgList.map((x, i) => `<button data-act="ftg-pick" data-v="${i}">${av(x, 'xs')}<span class="grow">${esc(gName(x.id))}</span>${ALIAS[x.id] ? `<span class="xs faint">${esc(ALIAS[x.id].toLowerCase())}</span>` : ''}</button>`).join('')}${ftgList.length ? '<hr>' : ''}<button data-act="ftg-pick" data-v="new"><i data-lucide="user-plus"></i><span class="grow">Ny giver: «${esc(v.trim())}»</span></button>`, 'ftg');
  }

  // ── «Ta med fra Jul 2025» ───────────────────────────────────────────────
  function tamedHtml() {
    const on = new Set(S.lines.map(l => l.id));
    const last = [...ALL.filter(l => l.prev), ...PREV_EXTRA];
    const gaveUs = ALL.filter(l => !l.prev && l.last);
    const row = (l, what, why) => {
      const here = on.has(l.id);
      return `<label class="gp-tmrow ${here ? 'here' : ''}"><input type="checkbox" data-chg="pick" value="${l.id}" ${here || S.pick.has(l.id) ? 'checked' : ''} ${here ? 'disabled' : ''}>
        ${av(l, 'sm')}<span class="grow"><b>${esc(l.name)}</b><span class="xs faint">${esc(l.rel)}</span></span>
        <span class="gp-tmwhat">${what}${why ? `<span class="why">${esc(why)}</span>` : ''}</span>${here ? '<span class="tag">På listen</span>' : ''}</label>`;
    };
    const n = [...S.pick].filter(id => !on.has(id)).length;
    const ideas = Object.keys(PREV_IDEAS).filter(id => S.pick.has(id) && !on.has(id)).length;
    return `<div class="grabber"></div>
      <h3>Ta med fra Jul 2025</h3>
      <p class="gp-tmlead">Hvem skal stå på listen i år? De du krysser av, kommer med, med budsjettet fra i fjor. Alt kan endres etterpå.</p>
      <div class="gp-tmlist">
        <div class="gp-tmh"><b>Dere ga gave til</b><span class="xs faint">${last.length}</span><button class="link" data-act="tm-all">Velg alle</button></div>
        ${last.map(l => row(l, `Fikk ${esc(l.prev.gift)} · ${kr(l.prev.cost)}`, l.why)).join('')}
        ${gaveUs.length ? `<div class="gp-tmh"><b>Ga dere noe, men sto ikke på listen</b></div>${gaveUs.map(l => row(l, `Ga dere ${esc(l.last.toLowerCase())}`)).join('')}` : ''}
      </div>
      <label class="gp-tmopt"><input type="checkbox" data-chg="tm-budget" ${S.tmBudget ? 'checked' : ''}>Ta med budsjettene fra i fjor</label>
      <label class="gp-tmopt"><input type="checkbox" data-chg="tm-ideas" ${S.tmIdeas ? 'checked' : ''}>Ta med idéer som ikke ble brukt i fjor${ideas ? ` (${ideas})` : ''}</label>
      <div class="gp-tmfoot"><button class="btn" data-act="tm-close">Avbryt</button><button class="btn btn-primary" data-act="tm-ok" ${n ? '' : 'disabled'}>${n ? `Ta med ${n}` : 'Alle er på listen'}</button></div>`;
  }
  function openTamed() {
    const on = new Set(S.lines.map(l => l.id));
    S.pick = new Set(ALL.filter(l => l.prev && !on.has(l.id)).map(l => l.id));
    closePop();
    dlg.dataset.kind = 'tamed';
    dlg.setAttribute('aria-label', 'Ta med fra Jul 2025');
    dlg.innerHTML = tamedHtml();
    dlg.classList.add('open');
    icons();
  }
  function tamedOk() {
    snapshot();
    const order = [...ALL, ...PREV_EXTRA];
    const idx = l => { const i = order.findIndex(o => o.id === l.id); return i < 0 ? 999 : i; };
    const add = [...S.pick].filter(id => !line(id)).map(id => {
      const src = order.find(o => o.id === id);
      const l = JSON.parse(JSON.stringify(src));
      l.gifts = S.tmIdeas && PREV_IDEAS[id] ? [g(...PREV_IDEAS[id])] : [];
      l.budget = S.tmBudget && src.prev ? src.prev.budget : null;
      l.comment = '';
      delete l.why;
      return l;
    });
    S.lines = [...S.lines, ...add].sort((a, b) => idx(a) - idx(b));
    dlg.classList.remove('open');
    render();
    toast(`${add.length} mottakere er lagt til fra Jul 2025`, true);
  }

  // ── Popover menus ────────────────────────────────────────────────────────
  const pop = document.createElement('div');
  pop.className = 'menu gp-pop';
  pop.hidden = true;
  let popKey = null, popAnchor = null, nameList = [], fraList = [];
  function openPop(anchor, html, key) {
    pop.innerHTML = html;
    pop.hidden = false;
    popKey = key;
    popAnchor = anchor;
    icons();
    const r = anchor.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    let top = r.bottom + 6;
    if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    pop.style.top = top + 'px';
  }
  const closePop = () => { pop.hidden = true; popKey = null; popAnchor = null; };
  function stMenu(l) {
    if (!chosen(l).length) return `<div class="menu-label">Velg en idé først</div><button data-act="ideas" data-id="${l.id}"><i data-lucide="lightbulb"></i>${l.gifts.length ? 'Vis idéene' : 'Legg til en idé'}</button>`;
    const s = status(l);
    return `<div class="menu-label">Status for ${esc(l.short)}</div>${STEPS.map(k => `<button data-act="setst" data-id="${l.id}" data-v="${k}"><span class="status ${STEP[k][1]}">${STEP[k][0]}</span>${k === s ? '<i data-lucide="check" class="end"></i>' : ''}</button>`).join('')}<hr><button data-act="unchoose-all" data-id="${l.id}"><i data-lucide="undo-2"></i>Angre valget av gave</button>`;
  }
  const fgiveMenu = f => `<div class="menu-label">Gi «${esc(f.t)}» til</div>${S.lines.map(l => {
    const on = l.gifts.some(x => x.f === f.id);
    return `<button data-act="fassign" data-f="${f.id}" data-id="${l.id}" aria-pressed="${on}"><i data-lucide="${on ? 'square-check' : 'square'}"></i><span class="grow">${esc(l.name)}</span></button>`;
  }).join('')}`;
  const occMenu = () => `<div class="menu-label">Kommer</div>
    <button data-act="occ-pick"><i data-lucide="snowflake"></i><span class="grow">Jul 2026</span><i data-lucide="check" class="end"></i></button>
    <button data-act="occ-pick"><i data-lucide="cake"></i><span class="grow">Ella fyller 9</span><span class="xs faint">2. april</span></button>
    <button data-act="occ-pick"><i data-lucide="cake"></i><span class="grow">Emil fyller 6</span><span class="xs faint">9. juni</span></button>
    <hr><div class="menu-label">Tidligere</div>
    <button data-act="occ-pick"><i data-lucide="snowflake"></i><span class="grow">Jul 2025</span><span class="xs faint">14 mottakere</span></button>
    <button data-act="occ-pick"><i data-lucide="snowflake"></i><span class="grow">Jul 2024</span><span class="xs faint">12 mottakere</span></button>
    <hr><button data-act="occ-pick"><i data-lucide="plus"></i>Ny anledning</button>`;
  // C: the rare things live here.
  const moreMenuC = () => `<button data-act="tamed"><i data-lucide="list-plus"></i>Ta med fra Jul 2025</button>
    <button data-act="felles-open"><i data-lucide="lightbulb"></i><span class="grow">Felles idéer</span><span class="xs faint">${S.felles.length}</span></button>
    ${S.override != null ? '<button data-act="override-clear"><i data-lucide="sigma"></i>Bruk summen av mottakerne</button>' : '<button data-act="override"><i data-lucide="wallet"></i>Sett felles budsjett</button>'}
    <hr><button data-act="csv"><i data-lucide="download"></i>Last ned som CSV (Excel)</button><button data-act="occ-pick"><i data-lucide="printer"></i>Skriv ut handleliste</button><button data-act="occ-pick"><i data-lucide="settings-2"></i>Endre anledningen</button>`;
  const fpickMenu = l => `<div class="menu-label">Fra felles idéer</div>${S.felles.filter(f => !l.gifts.some(x => x.f === f.id)).map(f => `<button data-act="fadd" data-f="${f.id}" data-id="${l.id}"><i data-lucide="plus"></i><span class="grow">${esc(f.t)}</span>${f.price ? `<span class="xs faint">ca. ${kr(f.price)}</span>` : ''}</button>`).join('')}<hr><button data-act="felles-open"><i data-lucide="settings-2"></i>Endre felles idéer</button>`;
  function fellesDlg() {
    return `<div class="grabber"></div>
      <h3>Felles idéer</h3>
      <form class="gp-fdadd" data-form="felles"><input class="gp-input" id="gp-felles-new" placeholder="Ny felles idé" autocomplete="off"></form>
      <div class="gp-tmlist">${S.felles.map(f => {
        const to = givenTo(f);
        return `<div class="gp-fdrow"><div class="grow"><b>${esc(f.t)}</b><span class="xs faint">${[f.shop, f.price ? 'ca. ' + kr(f.price) : ''].filter(Boolean).map(esc).join(' · ')}${to.length ? ` · til ${esc(andList(to.map(l => l.short)))}` : ''}</span></div>
          <button class="btn btn-sm" data-act="fgive" data-f="${f.id}">Gi til…</button></div>`;
      }).join('')}</div>
      <div class="gp-tmfoot"><button class="btn" data-act="tm-close">Lukk</button></div>`;
  }
  function openFelles() {
    closePop();
    dlg.dataset.kind = 'felles';
    dlg.setAttribute('aria-label', 'Felles idéer');
    dlg.innerHTML = fellesDlg();
    dlg.classList.add('open');
    icons();
  }
  const moreMenu = () => V === 'c' ? moreMenuC() : `<button data-act="csv"><i data-lucide="download"></i>Last ned som CSV (Excel)</button><button data-act="occ-pick"><i data-lucide="printer"></i>Skriv ut handleliste</button><button data-act="occ-pick"><i data-lucide="settings-2"></i>Endre anledningen</button>`;
  function suggestNames(inp) {
    const q = inp.value.trim().toLowerCase();
    if (!q) { closePop(); return; }
    const part = q.split('&').pop().trim();
    const taken = new Set(S.lines.map(l => l.name));
    nameList = [...ALL, ...PREV_EXTRA, ...CONTACTS].filter((c, i, a) => !taken.has(c.name) && a.findIndex(d => d.name === c.name) === i && c.name.toLowerCase().includes(part)).slice(0, 6);
    openPop(inp, `<div class="menu-label">${nameList.length ? 'Personer, husstander og grupper' : 'Ingen treff'}</div>${nameList.map((c, i) => `<button data-act="pick-name" data-v="${i}">${av(c, 'xs')}<span class="grow">${esc(c.name)}</span><span class="xs faint">${esc(c.rel)}</span></button>`).join('')}<hr><button data-act="pick-name" data-v="new"><i data-lucide="user-plus"></i><span class="grow">Ny: «${esc(inp.value.trim())}»${q.includes('&') ? ' som én mottaker' : ''}</span></button>`, 'names');
  }
  function suggestGivers(inp) {
    const q = inp.value.trim().toLowerCase();
    fraList = allGivers().filter(x => x.short.toLowerCase().includes(q) || (x.name || '').toLowerCase().includes(q)).slice(0, 8);
    openPop(inp, `<div class="menu-label">Fra</div>${fraList.map((x, i) => `<button data-act="pick-fra" data-v="${i}">${av(x, 'xs')}<span class="grow">${esc(x.name || x.short)}</span></button>`).join('')}${q ? `<hr><button data-act="pick-fra" data-v="new"><i data-lucide="user-plus"></i>Ny giver: «${esc(inp.value.trim())}»</button>` : ''}`, 'fra');
  }

  // ── Toast with «Angre» ───────────────────────────────────────────────────
  const toastEl = document.createElement('div');
  toastEl.className = 'gp-toast';
  toastEl.setAttribute('role', 'status');
  let toastT, snap = null;
  function toast(msg, undo) {
    toastEl.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-act="undo">Angre</button>' : ''}`;
    toastEl.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('on'), 5000);
  }
  const snapshot = () => { snap = JSON.stringify({ lines: S.lines, felles: S.felles, received: S.received, thanked: [...S.thanked], ty: [...S.ty], override: S.override }); };
  function undo() {
    if (!snap) return;
    const o = JSON.parse(snap);
    Object.assign(S, { lines: o.lines, felles: o.felles, received: o.received, thanked: new Set(o.thanked), ty: new Set(o.ty), override: o.override });
    snap = null;
    toastEl.classList.remove('on');
    render();
  }
  const flash = id => requestAnimationFrame(() => $$(`[data-row="${CSS.escape(id)}"]`).forEach(el => { el.classList.remove('gp-flash'); void el.offsetWidth; el.classList.add('gp-flash'); }));
  const focusId = id => requestAnimationFrame(() => document.getElementById(id)?.focus());

  // ── Dialog ───────────────────────────────────────────────────────────────
  const dlg = document.createElement('div');
  dlg.className = 'sheet gp-dlg';
  dlg.setAttribute('role', 'dialog');
  dlg.setAttribute('aria-label', 'Ta med fra Jul 2025');
  const dlgScrim = document.createElement('div');
  dlgScrim.className = 'scrim';
  let dock = null;

  // ── Draw ─────────────────────────────────────────────────────────────────
  function render() {
    const act = document.activeElement, keep = act && act.id, val = act && act.value;
    const dScroll = $('.gp-dbody .gp-twrap')?.scrollTop, bScroll = $('.gp-b .gp-twrap')?.scrollTop, pScroll = $('.gp-pbody')?.scrollTop;
    $('#gp-head').innerHTML = head();
    $('#gp-body').innerHTML = S.mode === 'fatt' ? (V === 'c' ? fattC() : fatt()) : V === 'a' ? bodyA() : V === 'b' ? bodyB() : bodyC();
    if (dlg.classList.contains('open') && dlg.dataset.kind === 'felles') dlg.innerHTML = fellesDlg();
    if (dock) {
      const st = S.mode === 'fatt' ? 'hidden' : S.dock;
      dock.dataset.state = st;
      dock.innerHTML = st === 'hidden' ? '' : dockHtml();
      document.documentElement.dataset.gpDock = st;
      document.documentElement.style.setProperty('--gp-dock-h', S.dockH + 'px');
    }
    if (dScroll) $('.gp-dbody .gp-twrap').scrollTop = dScroll;
    if (bScroll) $('.gp-b .gp-twrap').scrollTop = bScroll;
    if (pScroll && $('.gp-pbody')) $('.gp-pbody').scrollTop = pScroll;
    icons();
    if (keep) {
      const el = document.getElementById(keep);
      if (el && el !== act && !el.hidden) { el.focus(); if (val != null && 'value' in el) el.value = val; }
    }
  }

  // ── Changing things ──────────────────────────────────────────────────────
  function openIdeas(l, from) {
    const grid = from && from.closest('[data-grid]');
    if (V === 'c') { if (phone()) S.open.clear(); S.open.add(l.id); render(); focusId(`idea-c-${l.id}`); }
    else if (grid && !phone()) { S.open.add(l.id); render(); focusId(`idea-${grid.dataset.grid}-${l.id}`); }
    else { S.sel = l.id; render(); if (!l.gifts.length) focusId(`idea-p-${l.id}`); }
  }
  // Sets the chosen gifts' step. «advance» only moves gifts that are behind.
  function setStatus(l, v, onlyUp) {
    const ch = chosen(l);
    if (!ch.length) return;
    snapshot();
    const wasPaid = PAID.includes(status(l));
    ch.forEach(x => { if (!onlyUp || STEPS.indexOf(x.st) < STEPS.indexOf(v)) x.st = v; });
    render();
    flash(l.id);
    const c = cost(l);
    toast(`${l.short}: ${STEP[v][0]}${!wasPaid && PAID.includes(v) && c ? `. ${kr(c)} teller nå i «Brukt»` : ''}`, true);
    const noPrice = PAID.includes(v) && ch.find(x => x.price == null);
    if (noPrice) {
      const cell = $(`[data-edit="cost"][data-id="${l.id}"]`) || $(`[data-edit="price"][data-gid="${noPrice.id}"]`);
      if (cell && cell.offsetParent) startEdit(cell);
    }
  }
  function advance(l, from) {
    const s = status(l);
    if (s === 'none' || s === 'pick') { openIdeas(l, from); return; }
    const i = STEPS.indexOf(s);
    if (i < STEPS.length - 1) setStatus(l, STEPS[i + 1], true);
  }
  function addIdea(l, text, inp) {
    snapshot();
    let x;
    if (/^https?:\/\//i.test(text)) {
      // In the app this is GET /api/gifts/products/scrape: title, picture and price from the shop.
      let host = 'nettbutikk', title = 'Produkt fra lenken';
      try {
        const u = new URL(text);
        host = u.hostname.replace(/^www\./, '');
        const seg = u.pathname.split('/').filter(Boolean).pop();
        if (seg) title = decodeURIComponent(seg).replace(/[-_]+/g, ' ').replace(/\.\w+$/, '').replace(/^\w/, c => c.toUpperCase());
      } catch { /* not a URL after all */ }
      x = g(title, { shop: host, ph: 'beach' });
    } else x = g(text);
    l.gifts.push(x);
    inp.value = '';
    render();
    flash(l.id);
    toast(`Ny idé til ${l.short}: ${x.t}`, true);
  }
  const initials = s => s.split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const hue = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  function addRecipient(text, inp, src) {
    if (!text && !src) return;
    if (!src && nameList.length && !text.includes('&') && nameList[0].name.toLowerCase().startsWith(text.toLowerCase())) src = nameList[0];
    snapshot();
    let l;
    if (src) {
      l = JSON.parse(JSON.stringify(src));
      l.id = src.id || 'c-' + hue(src.name);
      l.gifts = [];
      l.budget = src.prev ? src.prev.budget : null;
      l.comment = '';
      l.last = src.last || '';
      delete l.why;
    } else {
      const parts = text.split('&').map(s => s.trim()).filter(Boolean);
      l = { id: 'n' + Date.now(), name: parts.join(' & '), short: parts.map(p => p.split(' ')[0]).join(' & '), rel: parts.length > 1 ? `Ny · ${parts.length} personer` : 'Ny', av: parts.slice(0, 2).map(p => [initials(p), hue(p)]), budget: null, gifts: [], comment: '', last: '' };
    }
    S.lines.push(l);
    const grid = inp.closest('[data-grid]');
    inp.value = '';
    nameList = [];
    closePop();
    if (!grid && V === 'c') { if (phone()) S.open.clear(); S.open.add(l.id); }
    if (!grid && V !== 'c') S.sel = l.id;
    render();
    flash(l.id);
    toast(`${l.name} er lagt til${l.budget ? ` med budsjett ${kr(l.budget)}` : ''}`, true);
    if (grid) { const cell = $(`[data-grid="${grid.dataset.grid}"] [data-edit="budget"][data-id="${l.id}"]`); if (cell) startEdit(cell); }
    else focusId(`idea-${V === 'c' ? 'c' : 'p'}-${l.id}`);
  }
  function pickFra(x) {
    if (!S.givers.some(y => y.id === x.id) && !S.lines.some(y => y.id === x.id)) S.givers.push(x);
    S.fra = x.id;
    closePop();
    render();
    focusId('ft-hva');
  }
  function ftAdd() {
    const hva = $('#ft-hva'), what = hva ? hva.value.trim() : '';
    if (!S.fra) { toast('Velg hvem gaven er fra først'); (phone() ? hva : $('#ft-fra'))?.focus(); return; }
    if (!what) { hva.focus(); return; }
    snapshot();
    const r = { id: 'r' + Date.now(), from: S.fra, what, to: S.til.size ? [...S.til] : ['oss'] };
    S.received.unshift(r);
    hva.value = '';
    render();
    focusId('ft-hva');
    flash(r.id);
    toast(`${what} fra ${giver(S.fra).short} til ${andList(r.to.map(famName))}`, true);
  }
  function toggleTil(k) {
    if (S.til.has(k)) S.til.delete(k); else S.til.add(k);
    if (k === 'oss' && S.til.has('oss')) { S.til.delete('kari'); S.til.delete('ola'); }
    if ((k === 'kari' || k === 'ola') && S.til.has(k)) S.til.delete('oss');
    render();
    focusId('ft-hva');
  }
  function csv() {
    const rows = [['Til', 'Budsjett', 'Gave', 'Butikk', 'Kostnad', 'Status', 'Fått fra i fjor', 'Kommentar', 'Idéer']];
    S.lines.forEach(l => {
      const c = chosen(l);
      rows.push([l.name, l.budget ?? '', c.map(x => x.t).join(' + '), c.map(x => x.shop).filter(Boolean).join(' + '), cost(l) || '', STEP[status(l)][0], l.last || '', l.comment || '', loose(l).map(x => x.t).join('; ')]);
    });
    const text = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' }));
    a.download = 'gaveplan-jul-2026.csv';
    a.click();
  }

  // ── Editing in place: click, type, Enter (down) or Tab (right), Esc ──────
  const NUMERIC = ['budget', 'cost', 'price', 'total'];
  function getVal(edit, id, gid) {
    const l = id && line(id);
    switch (edit) {
      case 'budget': return l.budget ?? '';
      case 'cost': return chosen(l)[0]?.price ?? '';
      case 'price': return l.gifts.find(x => x.id === gid)?.price ?? '';
      case 'gift': return chosen(l)[0]?.t ?? '';
      case 'comment': return l.comment || '';
      case 'note': return l.note || '';
      case 'total': return S.override ?? '';
    }
    return '';
  }
  // Returns a message for the toast, or null.
  function apply(edit, id, gid, v) {
    const n = v === '' ? null : Number(v.replace(/[^\d]/g, '')) || null;
    const l = id && line(id);
    switch (edit) {
      case 'budget': l.budget = n; break;
      case 'total': S.override = n; break;
      case 'comment': l.comment = v; break;
      case 'note': l.note = v; break;
      case 'price': l.gifts.find(x => x.id === gid).price = n; break;
      case 'gift': { const x = chosen(l)[0]; if (x) { if (v) x.t = v; } else if (v) l.gifts.push(g(v, { ch: true })); break; }
      case 'cost': {
        const x = chosen(l)[0];
        x.price = n;
        if (n && x.st === 'idea') { x.st = 'bought'; return `${l.short}: satt til Kjøpt, siden kostnaden er fylt inn`; }
        break;
      }
    }
    return null;
  }
  let idleRender = 0;
  function startEdit(el) {
    const { edit, id, gid } = el.dataset;
    const grid = el.closest('[data-grid]')?.dataset.grid;
    const val = String(getVal(edit, id, gid));
    const isNum = NUMERIC.includes(edit);
    el.classList.add('editing');
    el.innerHTML = `<input class="cell-input${isNum ? ' num' : ''}" ${isNum ? 'inputmode="numeric"' : ''} value="${esc(val)}" aria-label="Endre">`;
    const inp = el.querySelector('input');
    inp.focus();
    inp.select();
    let done = false;
    // Enter, Tab: save, draw everything, go on. Blur (a click elsewhere): save quietly and draw
    // a moment later, so the click still lands where it was aimed.
    const finish = (save, move, quiet) => {
      if (done) return;
      done = true;
      const v = inp.value.trim();
      let msg = null;
      if (save && v !== val) { snapshot(); msg = apply(edit, id, gid, v); }
      if (quiet) {
        el.classList.remove('editing');
        el.textContent = isNum ? (v ? num(Number(v.replace(/[^\d]/g, '')) || 0) : '') : v;
        $('#gp-head').innerHTML = head();
        icons();
        clearTimeout(idleRender);
        idleRender = setTimeout(() => { if (!$('.editing')) render(); }, 350);
      } else {
        render();
        if (save && v !== val && id) flash(id);
      }
      if (msg) toast(msg, true);
      if (move && grid) moveEdit(grid, edit, id, gid, move);
    };
    inp.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); finish(true, grid ? (ev.shiftKey ? 'up' : 'down') : null); }
      else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finish(false); }
      else if (ev.key === 'Tab' && grid) { ev.preventDefault(); ev.stopPropagation(); finish(true, ev.shiftKey ? 'prev' : 'next'); }
    });
    inp.addEventListener('blur', () => finish(true, null, true));
  }
  function moveEdit(grid, edit, id, gid, move) {
    let target;
    if (move === 'down' || move === 'up') {
      const col = $$(`[data-grid="${grid}"] tbody tr.gp-tr [data-edit="${edit}"]`);
      const i = col.findIndex(c => c.dataset.id === id);
      target = col[i + (move === 'down' ? 1 : -1)];
    } else {
      const all = $$(`[data-grid="${grid}"] tbody [data-edit]`);
      const i = all.findIndex(c => c.dataset.edit === edit && c.dataset.id === id && (c.dataset.gid || '') === (gid || ''));
      target = all[i + (move === 'next' ? 1 : -1)];
    }
    if (target) { target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); startEdit(target); }
  }

  // ── Events ───────────────────────────────────────────────────────────────
  document.addEventListener('click', e => {
    if (!pop.hidden && !pop.contains(e.target) && e.target !== popAnchor) closePop();
    const ed = e.target.closest('[data-edit]');
    const act = e.target.closest('[data-act]');
    if (ed && !(act && ed.contains(act) && act !== ed)) { if (!ed.classList.contains('editing')) startEdit(ed); return; }
    if (!act) return;
    const { id, gid, v, f } = act.dataset;
    const l = id && line(id);
    switch (act.dataset.act) {
      case 'select':
        if (V === 'c' && act.closest('[data-grid]')) {
          // From the grid: open the row on the page and show it.
          S.open.add(id);
          if (S.dock === 'full') S.dock = 'open';
          render();
          requestAnimationFrame(() => $(`.gp-ri[data-row="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
          break;
        }
        if (V === 'c') { S.open.has(id) ? S.open.delete(id) : S.open.add(id); }
        else S.sel = S.sel === id && !act.closest('[data-grid]') ? null : id;
        if (V === 'a' && S.dock === 'full' && act.closest('[data-grid]')) S.dock = 'open';
        render();
        break;
      case 'close': S.sel = null; if (V === 'c') S.open.clear(); render(); break;
      case 'advance': advance(l, act); break;
      case 'stmenu': openPop(act, stMenu(l), 'st'); break;
      case 'setst': closePop(); setStatus(l, v, false); break;
      case 'unchoose-all': closePop(); snapshot(); chosen(l).forEach(x => { x.ch = false; x.st = 'idea'; }); render(); flash(id); toast(`${l.short}: valget er angret, idéene er der fortsatt`, true); break;
      case 'ideas': closePop(); openIdeas(l, act); break;
      case 'toggle': S.open.has(id) ? S.open.delete(id) : S.open.add(id); render(); break;
      case 'expand':
        if (V === 'c' && phone()) S.open = new Set(S.open.has(id) ? [] : [id]);
        else S.open.has(id) ? S.open.delete(id) : S.open.add(id);
        render();
        break;
      case 'choose': {
        const x = l.gifts.find(y => y.id === gid), had = chosen(l).length;
        snapshot(); x.ch = true; x.st = 'idea'; render(); flash(id);
        toast(had ? `${x.t} er valgt i tillegg` : `${x.t} er valgt som gave til ${l.short}`, true);
        break;
      }
      case 'unchoose': { const x = l.gifts.find(y => y.id === gid); snapshot(); x.ch = false; x.st = 'idea'; render(); flash(id); break; }
      case 'fgive': openPop(act, fgiveMenu(S.felles.find(x => x.id === f)), 'fg'); break;
      case 'fassign': {
        const fi = S.felles.find(x => x.id === f), has = l.gifts.find(x => x.f === f);
        snapshot();
        if (has) l.gifts = l.gifts.filter(x => x !== has);
        else l.gifts.push(g(fi.t, { shop: fi.shop, price: fi.price, src: 'felles', f }));
        render();
        flash(id);
        pop.innerHTML = fgiveMenu(fi);
        icons();
        break;
      }
      case 'fadd': { const fi = S.felles.find(x => x.id === f); closePop(); snapshot(); l.gifts.push(g(fi.t, { shop: fi.shop, price: fi.price, src: 'felles', f })); render(); flash(id); break; }
      case 'hist': S.hist = v; render(); break;
      case 'filter': S.filter = v; render(); break;
      case 'showdone': S.showDone = true; render(); break;
      case 'mode': S.mode = v; S.sel = null; closePop(); render(); if (v === 'fatt' && V === 'a') focusId(S.fra ? 'ft-hva' : 'ft-fra'); break;
      case 'occ': openPop(act, occMenu(), 'occ'); break;
      case 'occ-pick': closePop(); toast('Utkast: bare Jul 2026 er tegnet'); break;
      case 'more': openPop(act, moreMenu(), 'more'); break;
      case 'tamed': openTamed(); break;
      case 'tm-all': { const on = new Set(S.lines.map(x => x.id)); [...ALL.filter(x => x.prev), ...PREV_EXTRA].forEach(x => { if (!on.has(x.id)) S.pick.add(x.id); }); dlg.innerHTML = tamedHtml(); icons(); break; }
      case 'tm-close': dlg.classList.remove('open'); break;
      case 'tm-ok': tamedOk(); break;
      case 'override': { closePop(); const el = $('[data-edit="total"]'); if (el) startEdit(el); break; }
      case 'override-clear': closePop(); snapshot(); S.override = null; render(); break;
      case 'dock': S.dock = S.dock === 'bar' ? 'open' : 'bar'; render(); break;
      case 'dock-full': S.dock = S.dock === 'full' ? 'open' : 'full'; render(); break;
      case 'csv': closePop(); csv(); break;
      case 'undo': undo(); break;
      case 'til': toggleTil(v); break;
      case 'fra': pickFra(giver(v)); break;
      case 'fra-new': { const name = prompt('Hvem er gaven fra?'); if (name) pickFra({ id: 'x' + Date.now(), short: name, av: [[initials(name), hue(name)]] }); break; }
      case 'fra-clear': S.fra = null; render(); focusId('ft-fra'); break;
      case 'pick-fra': { const inp = $('#ft-fra'); pickFra(v === 'new' ? { id: 'x' + Date.now(), short: inp.value.trim(), av: [[initials(inp.value), hue(inp.value)]] } : fraList[+v]); break; }
      case 'pick-name': { const inp = popAnchor; if (inp) addRecipient(inp.value.trim(), inp, v === 'new' ? null : nameList[+v]); break; }
      case 'ft-add': ftAdd(); break;
      case 'ft-del': snapshot(); S.received = S.received.filter(r => r.id !== v); render(); toast('Gaven er slettet', true); break;
      case 'thanks': S.thanked.has(v) ? S.thanked.delete(v) : S.thanked.add(v); render(); break;
      case 'ftby': S.ftBy = v; render(); break;
      // C
      case 'fpick': openPop(act, fpickMenu(l), 'fp'); break;
      case 'felles-open': openFelles(); break;
      case 'past': S.past.has(id) ? S.past.delete(id) : S.past.add(id); render(); break;
      case 'sort': {
        const cur = S.sort && S.sort[0] === v ? S.sort[1] : 0;
        S.sort = cur === 0 ? [v, 1] : cur === 1 ? [v, -1] : null;
        render();
        break;
      }
      case 'sort-clear': S.sort = null; render(); break;
      case 'gst': S.gst = v; render(); break;
      case 'ftc': S.ftc = v; closePop(); render(); break;
      case 'ty': S.ty.has(v) ? S.ty.delete(v) : S.ty.add(v); render(); break;
      case 'ftc-del': {
        const [from, k] = v.split('|');
        snapshot();
        S.received = S.received.flatMap(r => {
          if (r.from !== from || !toKeys(r).includes(k)) return [r];
          const rest = toKeys(r).filter(x => x !== k);
          return rest.length ? [{ ...r, to: rest }] : [];
        });
        render();
        toast(`Linjen er slettet`, true);
        break;
      }
      case 'ftg-pick': { const inp = popAnchor; if (inp) fillGiver(inp, v === 'new' ? null : ftgList[+v]); break; }
    }
  });
  document.addEventListener('submit', e => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    const inp = form.querySelector('input'), text = inp.value.trim();
    if (!text) return;
    if (form.dataset.form === 'idea') addIdea(line(form.dataset.id), text, inp);
    if (form.dataset.form === 'ftc') ftcSubmit(form, inp);
    if (form.dataset.form === 'felles') {
      snapshot();
      S.felles.push({ id: 'f' + Date.now(), t: text, shop: '', price: null });
      inp.value = '';
      render();
      toast(`«${text}» er lagt til i felles idéer`, true);
    }
  });
  document.addEventListener('input', e => {
    if (e.target.classList.contains('gp-addname')) suggestNames(e.target);
    if (e.target.id === 'ft-fra') suggestGivers(e.target);
    if (e.target.id === 'gp-gq') { S.gq = e.target.value; render(); }
    if (e.target.classList.contains('gp-ftin') && e.target.closest('[data-to]')) suggestFtGiver(e.target);
  });
  document.addEventListener('focusin', e => { if (e.target.id === 'ft-fra') suggestGivers(e.target); });
  document.addEventListener('change', e => {
    const k = e.target.dataset.chg;
    if (!k) return;
    if (k === 'pick') { if (e.target.checked) S.pick.add(e.target.value); else S.pick.delete(e.target.value); }
    if (k === 'tm-budget') S.tmBudget = e.target.checked;
    if (k === 'tm-ideas') S.tmIdeas = e.target.checked;
    const sc = $('.gp-tmlist', dlg)?.scrollTop;
    dlg.innerHTML = tamedHtml();
    icons();
    if (sc) $('.gp-tmlist', dlg).scrollTop = sc;
  });
  document.addEventListener('keydown', e => {
    const t = e.target;
    if (t.classList && t.classList.contains('gp-addname') && e.key === 'Enter') { e.preventDefault(); addRecipient(t.value.trim(), t); return; }
    if (t.id === 'ft-fra' && e.key === 'Enter') {
      e.preventDefault();
      const text = t.value.trim();
      if (fraList.length && (text === '' || fraList[0].short.toLowerCase().includes(text.toLowerCase()))) pickFra(fraList[0]);
      else if (text) pickFra({ id: 'x' + Date.now(), short: text, av: [[initials(text), hue(text)]] });
      return;
    }
    if (t.id === 'ft-hva' && e.key === 'Enter') { e.preventDefault(); ftAdd(); return; }
    if (t.id === 'ft-hva' && e.key === 'Escape') { S.fra = null; render(); focusId('ft-fra'); return; }
    if (S.mode === 'fatt' && e.altKey && /^[1-5]$/.test(e.key)) { e.preventDefault(); toggleTil(FAMILY[+e.key - 1][0]); return; }
    if ((e.key === 'Enter' || e.key === ' ') && t.matches && t.matches('.gp-arow, .gp-rr')) { e.preventDefault(); t.click(); return; }
    if (e.key === 'Escape') {
      if (!pop.hidden) { closePop(); return; }
      if (dlg.classList.contains('open')) { dlg.classList.remove('open'); return; }
      if (S.dock === 'full') { S.dock = 'open'; render(); return; }
      if (S.sel) { S.sel = null; render(); }
      if (V === 'c' && phone() && S.open.size) { S.open.clear(); render(); }
    }
  });
  // Drag the top edge of the open dock to change its height.
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('[data-grip]')) return;
    e.preventDefault();
    const move = ev => {
      S.dockH = Math.max(160, Math.min(innerHeight - 160, innerHeight - ev.clientY - 44));
      document.documentElement.style.setProperty('--gp-dock-h', S.dockH + 'px');
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  });
  addEventListener('resize', () => { if (!pop.hidden) closePop(); });

  document.addEventListener('proto-ready', () => {
    $('#gp-variants').innerHTML = strip();
    if (V === 'a' || V === 'c') { dock = document.createElement('div'); dock.className = 'gp-dock'; document.body.append(dock); }
    if (V === 'c') matchMedia('(max-width: 767px)').addEventListener('change', () => { closePop(); render(); });
    document.body.append(pop, toastEl, dlg, dlgScrim);
    render();
    if (Q.has('tamed')) openTamed();
  });
})();
