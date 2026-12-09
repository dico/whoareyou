// Reads the person on the profile page the owner is looking at (LinkedIn or Facebook), in
// their own browser, where they are signed in. Runs inside the tab via
// chrome.scripting.executeScript({ func }), so each function must stay self-contained: no
// imports, no outside variables, only the page's own `document` and `location`. Nothing is
// clicked, opened or scrolled: only what is on the screen now is read. The test
// (test/extract-profile.test.mjs) runs them the same way in Chromium.
//
// Both return the same shape, which WhoareYou's «Hent fra profil» (/contacts/import) checks
// field by field:
//
//   { v: 1, kind: 'profile', source: 'linkedin' | 'facebook', url, name, headline, photo_url,
//     location, hometown, birthday: { day, month, year } | null,
//     jobs: [{ company, title, start: { year, month } | null, end, current }],
//     education: [{ school, degree, start_year, end_year }],
//     family: [{ name, relation, url }], family_count }

/**
 * LinkedIn, a profile (linkedin.com/in/<slug>/) or one of its lists (/details/experience/,
 * /details/education/). Each text is in the page twice (<span aria-hidden="true"> for the eye
 * and a visually-hidden copy for screen readers): the aria-hidden one is read. Sections are
 * found by their anchor id (#experience, #education) or their heading, items by their <li>.
 */
export function extractLinkedIn() {
  const MAX = 300;
  const clean = (s) =>
    String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX);

  const web = (u) => {
    if (!u || typeof u !== 'string' || u.startsWith('data:')) return null;
    try {
      const url = new URL(u.trim(), location.href);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
    } catch {
      return null;
    }
  };

  const MONTHS = {
    jan: 1, feb: 2, mar: 3, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9,
    okt: 10, oct: 10, nov: 11, des: 12, dec: 12
  };
  const NOW = /^(nå|nåtid|i dag|nåværende|present|today|now)$/i;

  // «jan. 2020», «2015», «Present» → { year, month } | 'now' | null
  const point = (text) => {
    const s = clean(text).toLowerCase().replace(/\./g, '');
    if (NOW.test(s)) return 'now';
    const m = /^(?:([a-zæøå]+)\s+)?(\d{4})$/.exec(s);
    if (!m) return null;
    const year = Number(m[2]);
    if (year < 1900 || year > 2100) return null;
    const month = m[1] ? (MONTHS[m[1].slice(0, 3)] ?? null) : null;
    if (m[1] && !month) return null;
    return { year, month };
  };

  // «aug. 2018 – des. 2019 · 1 år 5 mnd», «Jan 2020 - Present · 5 yrs», «2015 – 2019»
  const range = (line) => {
    const main = clean(line).split('·')[0].trim();
    if (!/\d{4}/.test(main)) return null;
    const parts = main.split(/\s*[–—]\s*|\s+-\s+|(?<=\d)-(?=\d)/).filter(Boolean);
    if (parts.length < 1 || parts.length > 2) return null;
    const start = point(parts[0]);
    if (!start || start === 'now') return null;
    if (parts.length === 1) return { start, end: null, current: true, single: true };
    const end = point(parts[1]);
    if (!end) return null;
    return end === 'now' ? { start, end: null, current: true } : { start, end, current: false };
  };
  const isDate = (line) => range(line) !== null;
  // A job with one month only («apr. 2022») began and ended then: an ongoing one says «– Nåtid»
  const jobTime = (line) => {
    const when = range(line);
    return when?.single ? { start: when.start, end: when.start, current: false } : when;
  };

  // The texts of an item, without those of the items inside it.
  const linesOf = (item) => {
    const spans = [...item.querySelectorAll('span[aria-hidden="true"]')].filter(
      (s) => s.closest('li') === item && !s.parentElement?.closest('span[aria-hidden="true"]')
    );
    let lines;
    if (spans.length) {
      lines = spans.map((s) => clean(s.textContent));
    } else {
      const inner = new Set(
        [...item.querySelectorAll('li')].flatMap((li) => (li.innerText || '').split('\n').map(clean))
      );
      lines = (item.innerText || item.textContent || '')
        .split('\n')
        .map(clean)
        .filter((l) => !inner.has(l));
    }
    return lines.filter((l, i) => l && l !== lines[i - 1]);
  };

  // The items of a list, or the items inside one item (a company's roles)
  const childItems = (root) =>
    [...root.querySelectorAll('li')].filter((li) => {
      const up = li.parentElement?.closest('li') ?? null;
      return root.tagName === 'LI' ? up === root : !(up && root.contains(up));
    });

  const headingText = (h) => clean(h.querySelector('span[aria-hidden="true"]')?.textContent ?? h.textContent);

  const sectionOf = (id, words) => {
    const anchor = document.getElementById(id);
    if (anchor?.closest('section')) return anchor.closest('section');
    for (const s of document.querySelectorAll('section')) {
      const h = s.querySelector('h2, h1');
      if (h && words.test(headingText(h))) return s;
    }
    return null;
  };

  // «Fosen IKT · Heltid» → «Fosen IKT»; a line that is only the kind of job → null
  const KINDS =
    /^(heltid|deltid|selvstendig næringsdrivende|selvstendig|frilans|freelance|kontrakt|midlertidig|engasjement|lærling|praksisplass|internship|trainee|sesongarbeid|seasonal|full-time|part-time|self-employed|contract|apprenticeship|temporary)$/i;
  const companyOf = (line) => {
    const name = clean(String(line ?? '').split(' · ')[0]);
    return name && !KINDS.test(name) && !isDate(name) ? name : null;
  };

  const path = location.pathname;
  const details = /\/details\/(experience|education)/.exec(path)?.[1] ?? null;

  const jobs = [];
  const experience =
    details === 'education' ? null : sectionOf('experience', /^(erfaring|experience)$/i);
  if (experience) {
    for (const item of childItems(experience)) {
      const own = linesOf(item);
      if (!own.length) continue;
      const roles = childItems(item)
        .map((li) => linesOf(li))
        .filter((lines) => lines.some(isDate));
      if (roles.length && !own.some(isDate)) {
        // One company, several roles: the company on top, a role with its dates in each item
        const company = companyOf(own[0]);
        if (!company) continue;
        for (const lines of roles) {
          const when = jobTime(lines.find(isDate));
          jobs.push({
            company,
            title: clean(lines[0]) || null,
            start: when.start,
            end: when.end,
            current: when.current
          });
        }
      } else {
        const date = own.find(isDate);
        const company = companyOf(own.slice(1).find((l) => !isDate(l)));
        if (!company) continue;
        const when = date ? jobTime(date) : null;
        jobs.push({
          company,
          title: clean(own[0]) || null,
          start: when?.start ?? null,
          end: when?.end ?? null,
          current: when ? when.current : true
        });
      }
      if (jobs.length >= 30) break;
    }
  }

  const education = [];
  const schools =
    details === 'experience' ? null : sectionOf('education', /^(utdanning|utdannelse|education)$/i);
  if (schools) {
    for (const item of childItems(schools)) {
      const own = linesOf(item);
      const school = clean(own[0]);
      if (!school || isDate(school)) continue;
      const date = own.find(isDate);
      const degree = own
        .slice(1)
        .find((l) => !isDate(l) && !/^(karakter|grade|aktiviteter|activities|kompetanse|skills)\b/i.test(l));
      const when = date ? range(date) : null;
      const two = when && when.end;
      education.push({
        school,
        degree: degree ? clean(degree) : null,
        start_year: two ? when.start.year : null,
        end_year: two ? when.end.year : (when?.start.year ?? null)
      });
      if (education.length >= 30) break;
    }
  }

  // The name: the heading of the top card, or the page's title («(3) Ola Nordmann | LinkedIn»)
  const fromTitle = (text) => {
    const parts = clean(text)
      .replace(/^\(\d+\+?\)\s*/, '')
      .split(/\s+\|\s+/)
      .map(clean)
      .filter((p) => p && !/^linkedin$/i.test(p) && !/^(erfaring|experience|utdanning|utdannelse|education)$/i.test(p));
    return parts[0] ? clean(parts[0].split(/\s+[-–]\s+/)[0]) || null : null;
  };
  const meta = (k) =>
    document.querySelector(`meta[property="${k}"], meta[name="${k}"]`)?.getAttribute('content') ?? null;

  const main = document.querySelector('main') ?? document.body;
  const h1 = details ? null : main.querySelector('h1');
  const name = clean(h1?.textContent) || fromTitle(meta('og:title') ?? '') || fromTitle(document.title);
  const top = h1?.closest('section') ?? null;

  let headline = null;
  let place = null;
  if (top) {
    headline = clean(top.querySelector('[class*="text-body-medium"]')?.textContent) || null;
    const contact = top.querySelector(
      'a#top-card-text-details-contact-info, a[href*="/overlay/contact-info"]'
    );
    const row = contact?.closest('div');
    if (row) {
      for (const span of row.querySelectorAll('span')) {
        if (span.contains(contact) || span.querySelector('span')) continue;
        const text = clean(span.textContent);
        if (text && text !== '·' && !/kontaktinformasjon|contact info/i.test(text)) {
          place = text;
          break;
        }
      }
    }
    place ??=
      clean(top.querySelector('.text-body-small.inline.t-black--light.break-words')?.textContent) ||
      null;
  }

  // The photo: og:image when it is the person's own, else the picture in the top card. A
  // grey shape (static.licdn.com) for someone without a picture is no photo.
  const real = (u) => (u && !/static\.licdn\.com|ghost|placeholder/i.test(u) ? u : null);
  const og = web(meta('og:image'));
  let photo = og && /profile-displayphoto/i.test(og) ? real(og) : null;
  if (!photo && top) {
    const img =
      top.querySelector('img[class*="pv-top-card-profile-picture"]') ??
      [...top.querySelectorAll('img')].find(
        (i) => (name && clean(i.alt) === name) || /profile-displayphoto/i.test(i.getAttribute('src') ?? '')
      );
    photo = real(web(img?.getAttribute('src')));
  }

  // ── As it reads on the screen ───────────────────────────────────────────────
  // LinkedIn's newer pages have none of the marks above (no ids, <section>s, <li>s or doubled
  // texts), so when they gave nothing, the same is read from the text as it is shown: a
  // section is what follows its heading («Erfaring»), an item is the part of it around one
  // line of dates.
  const shown = (el) => el.getClientRects().length > 0;
  const linesIn = (el) =>
    (el.innerText || '')
      .split('\n')
      .map(clean)
      .filter((l, i, all) => l && l !== clean(all[i - 1] ?? ''));
  const away = (el) => Boolean(el.closest('[role="dialog"], nav, header, aside, footer'));
  const texts = new Map();
  const textOf = (el) => {
    if (!texts.has(el)) texts.set(el, clean(el.textContent));
    return texts.get(el);
  };
  let candidates = null;
  const innermost = (test) => {
    candidates ??= [...document.querySelectorAll('h1, h2, h3, h4, [role="heading"], p, span, div, a, time')];
    return candidates.filter(
      (el) =>
        test(textOf(el)) && ![...el.children].some((c) => test(textOf(c))) && shown(el) && !away(el)
    );
  };
  const SECTIONS =
    /^(om|about|aktivitet|activity|erfaring|experience|utdanning|utdannelse|education|kompetanse|ferdigheter|skills|anbefalinger|recommendations|interesser|interests|språk|languages|lisenser og sertifiseringer|licenses & certifications|frivillig arbeid|frivillig erfaring|volunteering|volunteer experience|prosjekter|projects|utmerkelser|honors & awards|publikasjoner|publications|kurs|courses|organisasjoner|organizations|fremhevet|featured|analyse|analytics|ressurser|resources|personer du kanskje kjenner|people you may know)$/i;
  const NOISE =
    /^(nåværende|current|vis alle\b.*|show all\b.*|se alle\b.*|see all\b.*|kompetanse:.*|skills:.*|.*\bferdigheter|.*\bskills|logo|…se mer|… see more|se mer|see more)$/i;
  const after = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  // The date lines of a section, in order, up to the next section's heading
  const sectionDates = (words) => {
    const head = innermost((t) => words.test(t))[0];
    if (!head) return null;
    const next = innermost((t) => SECTIONS.test(t) && !words.test(t)).find((h) => after(head, h));
    const dates = innermost(isDate).filter((d) => after(head, d) && (!next || after(d, next)));
    return dates.length ? { head, dates } : null;
  };
  const lca = (els) => {
    let box = els[0].parentElement;
    while (box && !els.every((e) => box.contains(e))) box = box.parentElement;
    return box;
  };
  // The item around each date: the largest part of the list that holds that date and no other
  const itemsOf = (head, dates) => {
    if (dates.length === 1) {
      let item = dates[0];
      while (item.parentElement && !item.parentElement.contains(head)) item = item.parentElement;
      return [{ el: item, dates }];
    }
    const list = lca(dates);
    return [...list.children]
      .map((el) => ({ el, dates: dates.filter((d) => el.contains(d)) }))
      .filter((i) => i.dates.length);
  };
  const itemLines = (el) => linesIn(el).filter((l) => !NOISE.test(l));

  const textJobs = (head, dates, company = null) => {
    const out = [];
    for (const item of itemsOf(head, dates)) {
      const lines = itemLines(item.el);
      if (new Set(item.dates.map(textOf)).size > 1) {
        // A company with several roles: the company on top, the roles under it
        out.push(...textJobs(item.el, item.dates, companyOf(lines[0])));
        continue;
      }
      const at = lines.findIndex(isDate);
      if (at < 1) continue;
      const when = jobTime(lines[at]);
      const own = at >= 2 ? companyOf(lines[1]) : null;
      const firm = own ?? company;
      if (!firm) continue;
      out.push({ company: firm, title: lines[0], start: when.start, end: when.end, current: when.current });
    }
    return out;
  };

  if (!jobs.length && details !== 'education') {
    const found = sectionDates(/^(erfaring|experience)$/i);
    if (found) jobs.push(...textJobs(found.head, found.dates).slice(0, 30));
  }
  if (!education.length && details !== 'experience') {
    const found = sectionDates(/^(utdanning|utdannelse|education)$/i);
    if (found) {
      for (const item of itemsOf(found.head, found.dates)) {
        const lines = itemLines(item.el);
        const at = lines.findIndex(isDate);
        if (at < 1) continue;
        const when = range(lines[at]);
        education.push({
          school: lines[0],
          degree: at >= 2 ? lines[1] : null,
          start_year: when.end ? when.start.year : null,
          end_year: when.end ? when.end.year : when.start.year
        });
      }
    }
  }

  // The top card: the name as the largest text with it, down to «Kontaktinformasjon»
  const CONTACT = /kontaktinformasjon|contact info/i;
  if (name && !details && (!headline || !place || !photo)) {
    const big = innermost((t) => t === name).sort(
      (a, b) => parseFloat(getComputedStyle(b).fontSize) - parseFloat(getComputedStyle(a).fontSize)
    )[0];
    let card = big?.parentElement ?? null;
    for (let i = 0; card && i < 12 && !linesIn(card).some((l) => CONTACT.test(l)); i++) card = card.parentElement;
    if (card && card !== document.body) {
      const lines = linesIn(card);
      const at = lines.indexOf(name);
      const contactAt = lines.findIndex((l) => CONTACT.test(l));
      const rest = lines
        .slice(at + 1, contactAt < 0 ? undefined : contactAt)
        .filter((l) => !/^[·•]$|^(·\s*)?(\d\.|1st|2nd|3rd|\d+th)$|^(han|hun|hen|he|she|they)\/|^(verifisert|verified)\b/i.test(l));
      headline ??= rest[0] ?? null;
      if (!place && contactAt >= 0) {
        const before = clean(lines[contactAt].split('·')[0]);
        place = before && !CONTACT.test(before) ? before : rest.length > 1 ? rest[rest.length - 1] : null;
      }
      if (!photo) {
        const img =
          [...(card.parentElement ?? card).querySelectorAll('img')].find(
            (i) => (clean(i.alt) && clean(i.alt).includes(name)) || /profile-displayphoto/i.test(i.getAttribute('src') ?? '')
          ) ?? null;
        photo = real(web(img?.getAttribute('src')));
      }
    }
  }

  // «Kontaktinformasjon», when that window is open: phone numbers, e-mail, birthday
  const phones = [];
  const emails = [];
  let birthday = null;
  const contactBox = [...document.querySelectorAll('[role="dialog"]')].find(
    (d) => shown(d) && CONTACT.test(clean(d.querySelector('h1, h2, h3, [role="heading"]')?.textContent ?? ''))
  );
  if (contactBox) {
    let label = null;
    for (const line of linesIn(contactBox)) {
      if (/^(telefon|telefonnummer|phone)$/i.test(line)) label = 'phone';
      else if (/^(e-post|epost|e-postadresse|email)$/i.test(line)) label = 'email';
      else if (/^(bursdag|fødselsdag|birthday)$/i.test(line)) label = 'birthday';
      else if (label === 'phone') {
        const m = /^(\+?[\d][\d\s().-]{4,24}?)\s*(?:\(([^)]{1,30})\))?$/.exec(line);
        if (m) phones.push({ value: clean(m[1]), label: m[2] ? clean(m[2]) : null });
        else label = null;
      } else if (label === 'email') {
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(line)) emails.push(line);
        else label = null;
      } else if (label === 'birthday') {
        let m = /^(\d{1,2})\.?\s+([a-zæøå]+)\.?(?:\s+(\d{4}))?$/i.exec(line);
        let day = m ? Number(m[1]) : null;
        let word = m?.[2];
        let year = m?.[3];
        if (!m && (m = /^([a-z]+)\s+(\d{1,2})(?:,\s*(\d{4}))?$/i.exec(line))) {
          day = Number(m[2]);
          word = m[1];
          year = m[3];
        }
        const month = word ? (MONTHS[word.toLowerCase().slice(0, 3)] ?? null) : null;
        if (month && day >= 1 && day <= 31) birthday = { day, month, year: year ? Number(year) : null };
        label = null;
      } else label = null;
    }
  }

  // The profile's own address, whatever list or overlay of it is open
  const slug = /^\/in\/([^/?#]+)/.exec(path)?.[1];
  const url = slug ? `https://www.linkedin.com/in/${slug}/` : location.href;

  return {
    v: 1,
    kind: 'profile',
    source: 'linkedin',
    url,
    name: name || null,
    headline,
    photo_url: photo,
    location: place,
    hometown: null,
    birthday,
    jobs,
    education,
    phones: phones.slice(0, 5),
    emails: emails.slice(0, 5),
    family: [],
    family_count: null
  };
}

/**
 * Facebook, a person's profile (facebook.com/<name>, profile.php?id=, and their /about pages).
 * Facebook's class names are made up anew all the time, so only text, roles, links and meta
 * tags are used: the rows of the intro («Personlig informasjon», «Om») as they read
 * («Bor her: …», «Fra …», «9. januar», «Gikk på …», «1996-kullet»), and the family from the
 * «Familiemedlemmer» window when it is open, or the family list on /about_family. Posts
 * (role="article") are never read.
 */
export function extractFacebook() {
  const MAX = 300;
  const clean = (s) =>
    String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX);

  const web = (u) => {
    if (!u || typeof u !== 'string' || u.startsWith('data:')) return null;
    try {
      const url = new URL(u.trim(), location.href);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
    } catch {
      return null;
    }
  };

  const RESERVED = new Set(
    (
      'groups events marketplace watch photo photos photo.php gaming reel reels stories story.php ' +
      'messages notifications settings help hashtag search pages bookmarks saved friends memories ' +
      'login share sharer sharer.php permalink.php ads business privacy policies fundraisers live ' +
      'media l.php home.php me find-friends composer dialog plugins legal'
    ).split(' ')
  );

  // A person's profile address, the same for every way Facebook links to it; null otherwise
  const profileUrl = (href) => {
    let u;
    try {
      u = new URL(href, location.href);
    } catch {
      return null;
    }
    if (!/^(www\.|m\.|web\.|mbasic\.)?facebook\.com$/i.test(u.hostname)) return null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (u.pathname === '/profile.php' || parts[0] === 'profile.php') {
      const id = u.searchParams.get('id');
      return id && /^\d{1,25}$/.test(id) ? `https://www.facebook.com/profile.php?id=${id}` : null;
    }
    if (parts[0] === 'people' && /^\d{1,25}$/.test(parts[2] ?? '')) {
      return `https://www.facebook.com/profile.php?id=${parts[2]}`;
    }
    const first = parts[0] ?? '';
    if (!/^[A-Za-z0-9.\-]{2,80}$/.test(first) || RESERVED.has(first.toLowerCase())) return null;
    return `https://www.facebook.com/${first}`;
  };

  const url = profileUrl(location.href) ?? location.href;

  const outside = (el) => Boolean(el.closest('[role="article"], [role="dialog"], [role="banner"], [role="navigation"]'));
  // Facebook keeps the pages it came from in the document, hidden: only what is on the screen.
  // An element with display: contents has no box of its own; what is in it may still show.
  const shown = (el) =>
    el.getClientRects().length > 0 ||
    (getComputedStyle(el).display === 'contents' && [...el.children].some(shown));
  const nameHeading = (box) =>
    [...box.querySelectorAll('h1')].find(
      (h) => shown(h) && !outside(h) && clean(h.textContent) && !/^facebook$/i.test(clean(h.textContent))
    ) ?? null;
  const mains = [...document.querySelectorAll('[role="main"]')].filter(shown);
  const root = mains.find((m) => nameHeading(m)) ?? mains[0] ?? document.body;

  // The name
  const meta = (k) =>
    document.querySelector(`meta[property="${k}"], meta[name="${k}"]`)?.getAttribute('content') ?? null;
  const fromTitle = (text) =>
    clean(
      clean(text)
        .replace(/^\(\d+\+?\)\s*/, '')
        .split(/\s+\|\s+/)[0]
    ).replace(/^facebook$/i, '') || null;
  const h1 = nameHeading(root) ?? nameHeading(document.body);
  const heading = h1 ? clean((h1.innerText || h1.textContent || '').split('\n')[0]) : '';
  // No heading (Facebook changes its markup): the name is the largest text in the profile
  const largest = () => {
    let best = '';
    let size = 0;
    for (const el of root.querySelectorAll('h1, h2, span, div, a, strong')) {
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const text = clean(el.textContent);
      if (!text || text.length > 80 || /\d/.test(text) || /^facebook$/i.test(text)) continue;
      if (outside(el) || !shown(el)) continue;
      const px = Number.parseFloat(getComputedStyle(el).fontSize) || 0;
      if (px > size) {
        size = px;
        best = text;
      }
    }
    return size >= 20 ? best : '';
  };
  const name =
    heading.replace(/\s*\([^)]*\)\s*$/, '').trim() ||
    fromTitle(meta('og:title') ?? '') ||
    fromTitle(document.title) ||
    largest().replace(/\s*\([^)]*\)\s*$/, '').trim();

  // The profile picture: og:image, or the largest round picture (an <svg><image>) in the header
  let photo = web(meta('og:image'));
  if (!photo) {
    let best = 0;
    for (const image of root.querySelectorAll('svg image')) {
      if (outside(image) || !shown(image)) continue;
      const href = image.getAttribute('xlink:href') ?? image.getAttribute('href');
      const size =
        Number.parseFloat(image.style?.width || image.getAttribute('width') || '0') ||
        image.getBoundingClientRect().width;
      if (href && size >= 100 && size > best) {
        const u = web(href);
        if (u) {
          photo = u;
          best = size;
        }
      }
    }
  }

  // The rows as they read: the innermost element that holds a whole line of text
  const rows = [];
  const taken = [];
  for (const el of root.querySelectorAll('span, div, a, li, h2, h3, h4, h5, h6')) {
    if (outside(el)) continue;
    const raw = clean(el.textContent);
    if (!raw || raw.length > 200) continue;
    if ([...el.children].some((c) => clean(c.textContent) === raw)) continue;
    if (taken.some((t) => t.contains(el))) continue;
    if (!shown(el)) continue;
    const seen = el.innerText ?? el.textContent ?? '';
    if (seen.trim().includes('\n')) continue;
    taken.push(el);
    rows.push({ text: raw, el });
  }

  const MONTHS = [
    ['januar', 'january'],
    ['februar', 'february'],
    ['mars', 'march'],
    ['april', 'april'],
    ['mai', 'may'],
    ['juni', 'june'],
    ['juli', 'july'],
    ['august', 'august'],
    ['september', 'september'],
    ['oktober', 'october'],
    ['november', 'november'],
    ['desember', 'december']
  ];
  const monthOf = (word) => {
    const w = String(word ?? '').toLowerCase().replace(/\.$/, '');
    if (w.length < 3) return null;
    const i = MONTHS.findIndex((names) => names.some((n) => n.startsWith(w)));
    return i < 0 ? null : i + 1;
  };
  const dayOf = (day, month, year) => {
    const d = Number(day);
    const y = year ? Number(year) : null;
    if (!month || !(d >= 1 && d <= 31)) return null;
    if (y !== null && (y < 1900 || y > new Date().getFullYear())) return null;
    return { day: d, month, year: y };
  };
  const BORN = '(?:(?:født|fødselsdag|bursdag|fødselsdato|born(?: on)?|birthday)[:\\s]+)?';
  const birthdayOf = (text) => {
    let m = new RegExp(`^${BORN}(\\d{1,2})\\.?\\s+([a-zæøå]+)\\.?(?:,?\\s+(\\d{4}))?$`, 'i').exec(text);
    if (m) return dayOf(m[1], monthOf(m[2]), m[3]);
    m = new RegExp(`^${BORN}([a-z]+)\\.?\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?$`, 'i').exec(text);
    if (m) return dayOf(m[2], monthOf(m[1]), m[3]);
    return null;
  };

  const linkText = (row, text) =>
    [...row.el.querySelectorAll('a')].some((a) => clean(a.textContent) === text) ||
    (row.el.tagName === 'A' && row.text === text);

  const HEADINGS =
    /^(personlig informasjon|personal details|intro|introduksjon|om|about|oversikt|overview|arbeid|work|jobb|arbeid og utdanning|work and education|utdannelse|utdanning|education|familie|family|familie og forhold|family and relationships|steder du har bodd|places lived|kontaktinformasjon og grunnleggende info|contact and basic info|detaljer|details)$/i;
  const MORE = /^(se mer|see more|vis mer|show more|se alle|see all)\b/i;
  const CLASS = /^(?:(\d{4})-kullet|kull(?:et)?\s+(\d{4})|avgangskull\s+(\d{4})|class of\s+(\d{4}))$/i;

  // «10. jan. 2015 til dags dato · 11 år», «mars 2010 – juni 2014», «2015 to present»
  const NOW_WORDS = /^(dags dato|i dag|nå|nåtid|present|now|today)$/i;
  const whenOf = (side) => {
    const text = clean(side).replace(/,/g, ' ');
    if (NOW_WORDS.test(text)) return 'now';
    const y = /\b(\d{4})\b/.exec(text);
    if (!y) return null;
    const year = Number(y[1]);
    if (year < 1900 || year > new Date().getFullYear() + 1) return null;
    const word = text.replace(/\b\d+\.?/g, ' ').trim().split(/\s+/)[0];
    return { year, month: word ? monthOf(word) : null };
  };
  const spanOf = (text) => {
    const parts = clean(text.split(/\s+[·•]\s+/)[0]).split(/\s+(?:til|to|until)\s+|\s*[–—-]\s*/i);
    if (parts.length !== 2) return null;
    const start = whenOf(parts[0]);
    const end = whenOf(parts[1]);
    if (!start || start === 'now' || !end) return null;
    return end === 'now' ? { start, end: null, current: true } : { start, end, current: false };
  };
  // The «Jobb» part of «Personlig informasjon»: the job's line, maybe what it is, then when
  const WORK = /^(jobb|arbeid|work)$/i;
  let inWork = false;
  let workLines = [];
  const workJob = () => {
    const first = workLines[0];
    workLines = [];
    if (!first) return null;
    const m = /^(?:(tidligere|former)\s+)?(.+?)\s+(?:hos|at|ved)\s+(.+)$/i.exec(first);
    return m
      ? { company: clean(m[3]), title: clean(m[2]), start: null, end: null, current: !m[1] }
      : { company: first, title: null, start: null, end: null, current: false };
  };

  let place = null;
  let hometown = null;
  let birthday = null;
  let familyCount = null;
  const jobs = [];
  const education = [];
  let lastSchoolRow = -1;

  rows.forEach((row, i) => {
    const text = row.text;
    let m;
    if (WORK.test(text)) {
      inWork = true;
      workLines = [];
      return;
    }
    if (inWork) {
      if (HEADINGS.test(text)) {
        const job = workJob();
        if (job) jobs.push(job);
        inWork = false;
      } else {
        const span = spanOf(text);
        if (span) {
          const job = workJob();
          if (job) jobs.push({ ...job, ...span });
          return;
        }
        if (!MORE.test(text) && !/^(?:jobber|arbeider|works|jobbet|arbeidet|worked)\b/i.test(text)) {
          if (workLines.length < 3) workLines.push(text);
          return;
        }
      }
    }
    if (!place && (m = /^(?:bor her|bor i|bor på|lives in|lives here)\s*:?\s+(.+)$/i.exec(text))) {
      place = clean(m[1]);
      return;
    }
    if (!hometown && (m = /^(?:fra|from)\s+(.+)$/i.exec(text)) && !/^(fra|from)\s+(og med|until)\b/i.test(text)) {
      hometown = clean(m[1]);
      return;
    }
    if ((m = /^(\d+)\s+(familiemedlem(?:mer)?|family members?)$/i.exec(text))) {
      familyCount = Number(m[1]);
      return;
    }
    if (!birthday) {
      const b = birthdayOf(text);
      if (b) {
        birthday = b;
        return;
      }
    }
    if (birthday && birthday.year === null && /^\d{4}$/.test(text) && /^(fødselsår|birth year)$/i.test(rows[i + 1]?.text ?? '')) {
      const year = Number(text);
      if (year >= 1900 && year <= new Date().getFullYear()) birthday = { ...birthday, year };
      return;
    }

    // Studies: «Studerte informatikk ved NTNU», «Gikk på Garnes VGS», «Studied at NTNU»
    if ((m = /^(?:studerer|studerte|studied|studies)\s+(.+?)\s+(?:ved|på|at)\s+(.+)$/i.exec(text))) {
      education.push({ school: clean(m[2]), degree: clean(m[1]), start_year: null, end_year: null });
      lastSchoolRow = i;
      return;
    }
    if ((m = /^(?:studerer ved|studerte ved|studerer på|studerte på|gikk på|går på|studies at|studied at|went to|goes to|attended)\s+(.+)$/i.exec(text))) {
      education.push({ school: clean(m[1]), degree: null, start_year: null, end_year: null });
      lastSchoolRow = i;
      return;
    }
    // «1996-kullet» under the school it belongs to
    if ((m = CLASS.exec(text))) {
      const year = Number(m[1] ?? m[2] ?? m[3] ?? m[4]);
      const before = rows[i - 1];
      if (lastSchoolRow === i - 1 && education.length) {
        education[education.length - 1].end_year = year;
      } else if (before && !HEADINGS.test(before.text) && !MORE.test(before.text)) {
        education.push({ school: before.text, degree: null, start_year: null, end_year: year });
      }
      return;
    }
    // A school straight under the heading «Utdannelse»
    if (/^(utdannelse|utdanning|education)$/i.test(rows[i - 1]?.text ?? '') && !HEADINGS.test(text) && !MORE.test(text)) {
      education.push({ school: text, degree: null, start_year: null, end_year: null });
      lastSchoolRow = i;
      return;
    }

    // Work: «Jobber hos Fosen IKT», «Jobbet hos …», «Daglig leder hos Firma AS», «Works at …»
    if ((m = /^(?:jobber|arbeider|works)\s+(?:hos|i|ved|på|at|for)\s+(.+)$/i.exec(text))) {
      jobs.push({ company: clean(m[1]), title: null, start: null, end: null, current: true });
      return;
    }
    if ((m = /^(?:jobbet|arbeidet|har jobbet|har arbeidet|worked)\s+(?:hos|i|ved|på|at|for)\s+(.+)$/i.exec(text))) {
      jobs.push({ company: clean(m[1]), title: null, start: null, end: null, current: false });
      return;
    }
    if ((m = /^(?:(tidligere|former)\s+)?(.+?)\s+(?:hos|at|ved)\s+(.+)$/i.exec(text)) && linkText(row, clean(m[3]))) {
      if (/^(bor|lives|studerte|studerer|studied|studies|gikk|går|went)\b/i.test(m[2])) return;
      jobs.push({ company: clean(m[3]), title: clean(m[2]), start: null, end: null, current: !m[1] });
    }
  });

  if (inWork) {
    const job = workJob();
    if (job) jobs.push(job);
  }

  // The family: the «Familiemedlemmer» window when it is open, else the list on /about_family
  const FAMILY = /^(familiemedlemmer|family members)$/i;
  const BUTTONS =
    /^(legg til venn|add friend|venner|friends|melding|message|send melding|følg|follow|lukk|close|bekreft|confirm|mer|more)$/i;
  const PARTNER =
    /^(gift med|forlovet med|samboer med|kjæreste med|i et forhold med|i et registrert partnerskap med|separert fra|skilt fra|married to|engaged to|in a relationship with|in a civil union with|in a domestic partnership with|separated from|divorced from)$/i;
  const PARTNER_START = new RegExp(`^${PARTNER.source.slice(1, -1)}\\s+`, 'i');
  const readFamily = (box) => {
    const found = [];
    const links = [...box.querySelectorAll('a[href]')].filter((a) => {
      const to = profileUrl(a.getAttribute('href'));
      return to && to !== url && clean(a.textContent) && !/\d/.test(clean(a.textContent));
    });
    const urls = new Set();
    for (const a of links) {
      const to = profileUrl(a.getAttribute('href'));
      if (urls.has(to)) continue;
      urls.add(to);
      const name = clean((a.innerText || a.textContent || '').split('\n')[0]);
      let row = a;
      while (row.parentElement && row.parentElement !== box) {
        const up = row.parentElement;
        const others = new Set(
          [...up.querySelectorAll('a[href]')]
            .filter((x) => clean(x.textContent))
            .map((x) => profileUrl(x.getAttribute('href')))
            .filter((u) => u && u !== url)
        );
        if (others.size > 1) break;
        row = up;
      }
      const buttons = new Set(
        [...row.querySelectorAll('button, [role="button"]')].map((b) => clean(b.textContent))
      );
      const lines = (row.innerText || row.textContent || '').split('\n').map(clean);
      // «Gift med Kari Nordby» / «Married to Kari Nordby»: the words before the name
      const partner = lines
        .map((l) => (l.endsWith(` ${name}`) ? l.slice(0, -name.length - 1).trim() : ''))
        .find((l) => PARTNER.test(l));
      const relation =
        partner ??
        lines.find(
          (l) =>
            l &&
            l !== name &&
            !buttons.has(l) &&
            !BUTTONS.test(l) &&
            !FAMILY.test(l) &&
            l.length <= 40 &&
            !/\d/.test(l)
        ) ??
        null;
      found.push({ name, relation, url: to });
      if (found.length >= 60) break;
    }
    return found;
  };

  // The window: «Familiemedlemmer» anywhere at its top, as a heading or not
  const familyTitle = (box) =>
    [...box.querySelectorAll('h1, h2, h3, h4, [role="heading"], span, div')].find(
      (h) => FAMILY.test(clean(h.textContent)) && shown(h)
    );
  let dialog = [...document.querySelectorAll('[role="dialog"]')].find(
    (d) => shown(d) && (FAMILY.test(clean(d.getAttribute('aria-label'))) || familyTitle(d))
  );
  // A window without role="dialog": the box around its title that holds the people
  if (!dialog) {
    const title = [...document.querySelectorAll('h1, h2, h3, h4, [role="heading"], span')].find(
      (h) => FAMILY.test(clean(h.textContent)) && !root.contains(h) && shown(h)
    );
    let box = title;
    for (let i = 0; box && i < 10; i++) {
      box = box.parentElement;
      if (box && box !== document.body && readFamily(box).length) break;
    }
    if (box && box !== document.body) dialog = box;
  }

  // In the window by its text: a name, then how they are related («Sønn», «Kusine»), also for
  // people with no profile link (children's names without an account)
  const RELATION =
    /^(mor|far|forelder|sønn|datter|barn|bror|søster|søsken|barnebarn|bestemor|bestefar|besteforelder|oldemor|oldefar|oldebarn|onkel|tante|nevø|niese|fetter|kusine|søskenbarn|svigermor|svigerfar|svigersønn|svigerdatter|svoger|svigerinne|svigerforelder|stemor|stefar|stesønn|stedatter|stebror|stesøster|halvbror|halvsøster|ektemann|ektefelle|kone|hustru|mann|partner|samboer|mother|father|parent|son|daughter|child|brother|sister|sibling|grandchild|grandson|granddaughter|grandmother|grandfather|grandparent|great-grandmother|great-grandfather|aunt|uncle|nephew|niece|cousin|mother-in-law|father-in-law|son-in-law|daughter-in-law|brother-in-law|sister-in-law|stepmother|stepfather|stepson|stepdaughter|stepbrother|stepsister|half-brother|half-sister|husband|wife|spouse)$/i;
  const readByText = (box) => {
    const lines = [];
    const seen = [];
    for (const el of box.querySelectorAll('span, div, a, h2, h3, h4')) {
      const text = clean(el.textContent);
      if (!text || text.length > 100) continue;
      if ([...el.children].some((c) => clean(c.textContent) === text)) continue;
      if (seen.some((t) => t.contains(el))) continue;
      if (!shown(el)) continue;
      if ((el.innerText ?? '').trim().includes('\n')) continue;
      seen.push(el);
      lines.push({ text, el });
    }
    const found = [];
    for (let i = 0; i + 1 < lines.length; i++) {
      const { text: who, el } = lines[i];
      const relation = lines[i + 1].text;
      if (!RELATION.test(relation) && !PARTNER.test(relation)) continue;
      if (RELATION.test(who) || FAMILY.test(who) || BUTTONS.test(who) || /\d/.test(who)) continue;
      // Their profile: a link on the name, or the one link in the box around both lines
      const own = (el.closest('a[href]') ?? el.querySelector('a[href]'))?.getAttribute('href');
      let to = own ? profileUrl(own) : null;
      if (!to) {
        let up = el.parentElement;
        while (up && up !== box && !up.contains(lines[i + 1].el)) up = up.parentElement;
        // Out from there to the first box with links: theirs if only one person's
        let urls = new Set();
        while (up && up !== box) {
          urls = new Set(
            [...up.querySelectorAll('a[href]')]
              .map((a) => profileUrl(a.getAttribute('href')))
              .filter((u) => u && u !== url)
          );
          if (urls.size) break;
          up = up.parentElement;
        }
        to = urls.size === 1 ? [...urls][0] : null;
      }
      if (to && to === url) continue;
      found.push({ name: who, relation, url: to });
      i++;
      if (found.length >= 60) break;
    }
    return found;
  };

  let family = [];
  if (dialog) {
    const byText = readByText(dialog);
    const byLink = readFamily(dialog);
    // Names with a relation first; those only the links found after them
    family = byText.length ? [...byText, ...byLink.filter((f) => !byText.some((b) => (b.url && b.url === f.url) || b.name === f.name))] : byLink;
  } else {
    const head = [...root.querySelectorAll('h2, h3, h4, span, [role="heading"]')].find(
      (h) => !outside(h) && FAMILY.test(clean(h.textContent))
    );
    let box = head;
    for (let i = 0; box && i < 8; i++) {
      box = box.parentElement;
      if (box && readFamily(box).length) break;
    }
    if (box && box !== root.parentElement) family = readFamily(box);
  }

  // «Gift med Kari Nordby» in the intro, when the family list does not have them already
  for (const [i, row] of rows.entries()) {
    // «Gift med Kari Nordby» on one line, or «Gift med» with the name on the line after it
    const alone = PARTNER.test(row.text) && rows[i + 1] ? rows[i + 1] : null;
    const words = alone ? [`${row.text} `, row.text] : PARTNER_START.exec(row.text);
    if (!words) continue;
    const rest = alone ? alone.text : clean(row.text.slice(words[0].length));
    const named = alone ?? row;
    // The name is the link right after «Gift med»; any text after it («Siden 1997») is not
    const link = [...named.el.querySelectorAll('a[href]'), named.el.closest('a[href]')].find((a) => {
      const text = a && clean(a.textContent);
      return text && rest.startsWith(text);
    });
    const who = link ? clean(link.textContent) : rest;
    if (!who || who.length > 150 || /\d/.test(who)) continue;
    const to = link ? profileUrl(link.getAttribute('href')) : null;
    if (to === url) continue;
    if (family.some((f) => (to && f.url === to) || f.name === who)) continue;
    family.unshift({ name: who, relation: clean(words[1]), url: to });
  }

  // «11 familiemedlemmer» as a link of its own, when the rows put it with other text
  if (familyCount === null) {
    for (const el of root.querySelectorAll('a, span')) {
      const m = /^(\d+)\s+(familiemedlem(?:mer)?|family members?)$/i.exec(clean(el.textContent));
      if (m && !outside(el)) {
        familyCount = Number(m[1]);
        break;
      }
    }
  }

  const uniq = (list, key) => {
    const seen = new Set();
    return list.filter((x) => {
      const k = key(x).toLowerCase();
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };

  return {
    v: 1,
    kind: 'profile',
    source: 'facebook',
    url,
    name: name || null,
    headline: null,
    photo_url: photo,
    location: place,
    hometown,
    birthday,
    jobs: uniq(jobs, (j) => `${j.company}|${j.title ?? ''}`).slice(0, 30),
    education: uniq(education, (e) => e.school).slice(0, 30),
    family,
    family_count: familyCount
  };
}
