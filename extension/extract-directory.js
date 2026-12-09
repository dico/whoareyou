// «Finn adresse og telefon»: reads the hits on a phone directory's search page (1881,
// Gule Sider, 180, 1850) as they are shown in the owner's own browser: each person's name,
// street address and the phone numbers written out in full. Nothing is clicked, opened or
// fetched: a number the page hides («Vis telefon», «46 66 02 …») is left out. Run by
// chrome.scripting.executeScript({ func }), so it must be self-contained.
//
// The directories change their markup, so it goes by what the text says: a line that is an
// address («Trongseterveien 29, 7105 Stadsbygd») marks a hit, and the box around it (up to
// where the next hit's address begins) holds the name and the numbers.

export function extractDirectory() {
  const MAX = 200;
  const clean = (s) =>
    String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX);

  const host = location.hostname.replace(/^(www\.|m\.)/, '').toLowerCase();
  const source =
    host === '1881.no'
      ? '1881'
      : host === 'gulesider.no'
        ? 'gulesider'
        : host === '180.no'
          ? '180'
          : host === '1850.no'
            ? '1850'
            : null;

  // What was searched for: ?query= (1881), ?q= (1850), ?w= (180), /harald+andresen/personer
  // (Gule Sider), else the search field
  const params = new URLSearchParams(location.search);
  let query = params.get('query') ?? params.get('q') ?? params.get('w') ?? '';
  if (!query && source === 'gulesider') {
    try {
      query = decodeURIComponent(location.pathname.split('/').filter(Boolean)[0] ?? '');
    } catch {
      query = '';
    }
  }
  if (!query) {
    const field = document.querySelector('input[type="search"], input[name="query"], input[name="q"], input[type="text"]');
    query = field?.value ?? '';
  }
  query = clean(query.replace(/[+-]/g, ' ')) || null;

  const shown = (el) => el.getClientRects().length > 0;
  const outside = (el) =>
    Boolean(el.closest('header, footer, nav, aside, [role="banner"], [role="navigation"], [role="contentinfo"]'));

  // «Trongseterveien 29, 7105 Stadsbygd», «Myrveien 11 D, 1397 Nesøya», maybe «(Indre Fosen, …)»
  const ADDRESS = /^([^,]{2,80}?)\s*,\s*(\d{4})\s+([^\d,()]{2,60}?)(?:\s*\([^)]*\))?$/u;
  const PHONE = /^(?:\+47\s*)?((?:\d\s?){8})$/;
  const phoneOf = (text) => {
    const m = PHONE.exec(clean(text));
    return m ? m[1].replace(/\s/g, '') : null;
  };
  const pretty = (digits) =>
    /^[49]/.test(digits)
      ? `${digits.slice(0, 3)} ${digits.slice(3, 5)} ${digits.slice(5)}`
      : `${digits.slice(0, 2)} ${digits.slice(2, 4)} ${digits.slice(4, 6)} ${digits.slice(6)}`;

  // The innermost element that holds a whole address
  const addresses = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (el.children.length > 6) continue;
    const text = clean(el.textContent);
    if (!text || text.length > 140 || !ADDRESS.test(text)) continue;
    if ([...el.children].some((c) => clean(c.textContent) === text)) continue;
    if (addresses.some((a) => a.contains(el) || el.contains(a))) continue;
    if (outside(el) || !shown(el)) continue;
    // One line as it shows: not a whole card whose lines run together in its text
    if ((el.innerText ?? '').trim().includes('\n')) continue;
    addresses.push(el);
  }

  const NAME = /^[\p{L}][\p{L}\s.'’-]{1,79}$/u;
  const ACTION =
    /^(kart|mer|mer…|mer\.\.\.|veibeskrivelse|vis telefon|ring|send melding|infoside|hjemmeside|oops!?|vis flere|send blomster|personvern)\b/i;

  const hits = [];
  for (const address of addresses) {
    // Out to the largest box with no other hit's address in it
    let card = address;
    while (
      card.parentElement &&
      card.parentElement !== document.body &&
      !addresses.some((a) => a !== address && card.parentElement.contains(a))
    ) {
      card = card.parentElement;
    }
    const [, street, postal_code, city] = ADDRESS.exec(clean(address.textContent));

    // The name: a heading, else the first line that reads as a name
    const heading = [...card.querySelectorAll('h1, h2, h3, h4, [role="heading"]')].find(
      (h) => shown(h) && NAME.test(clean(h.textContent))
    );
    let nameEl = heading ?? null;
    if (!nameEl) {
      for (const el of card.querySelectorAll('a, span, div, p, strong, b')) {
        const text = clean(el.textContent);
        if (!text || [...el.children].some((c) => clean(c.textContent) === text)) continue;
        if (!NAME.test(text) || ACTION.test(text) || !shown(el)) continue;
        nameEl = el;
        break;
      }
    }
    const name = nameEl ? clean(nameEl.textContent) : '';
    if (!name) continue;

    // Numbers: tel: links, and lines that are a whole number (not «46 66 02 …»)
    const phones = new Set();
    for (const a of card.querySelectorAll('a[href^="tel:"]')) {
      const digits = phoneOf(decodeURIComponent(a.getAttribute('href').slice(4)));
      if (digits) phones.add(digits);
    }
    for (const el of card.querySelectorAll('a, button, span, div, p')) {
      if (el.children.length > 3 || !shown(el)) continue;
      const digits = phoneOf(el.textContent);
      if (digits) phones.add(digits);
    }

    const link = nameEl?.closest('a[href]') ?? nameEl?.querySelector('a[href]');
    let url = null;
    try {
      const u = link ? new URL(link.getAttribute('href'), location.href) : null;
      if (u && u.hostname === location.hostname && u.protocol === 'https:') url = u.href;
    } catch {
      url = null;
    }

    const key = `${name}|${street}|${postal_code}`.toLowerCase();
    if (hits.some((h) => h.key === key)) continue;
    hits.push({
      key,
      name,
      address: { street: clean(street), postal_code, city: clean(city) },
      phones: [...phones].slice(0, 5).map(pretty),
      url
    });
    if (hits.length >= 40) break;
  }

  return {
    v: 1,
    kind: 'directory',
    source,
    url: location.href,
    query,
    hits: hits.map(({ key, ...hit }) => hit)
  };
}
