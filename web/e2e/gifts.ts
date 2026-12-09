// The gift pages' API, faked: Christmas 2026 planned on 5 December, with someone in each
// state, Jonas's history (what he got and from whom, his wishlist), the family's lists, the
// links that share them and the page such a link shows without a login.
import type { Page, Route } from '@playwright/test';
import { ME } from './fixtures.ts';

const person = (uuid: string, first_name: string, last_name: string | null = null) => ({
  uuid,
  first_name,
  last_name,
  avatar: null
});
const contact = (uuid: string, first_name: string, last_name: string | null = null) => ({
  type: 'contact' as const,
  ...person(uuid, first_name, last_name)
});

const KARI = contact('p-kari', 'Kari', 'Nordby');
const OLA = contact('p-ola', 'Ola', 'Nordby');
const JONAS = person('p-jonas', 'Jonas', 'Berg');

export const CHRISTMAS = {
  uuid: 'e-jul26',
  name: 'Jul 2026',
  event_type: 'christmas',
  date: '2026-12-24',
  directions: 'both',
  honorees: [],
  budget: '9000.00' as string | null
};
const LAST_CHRISTMAS = {
  ...CHRISTMAS,
  uuid: 'e-jul25',
  name: 'Jul 2025',
  date: '2025-12-24',
  budget: null
};
const ELLA_BIRTHDAY = {
  uuid: 'e-ella26',
  name: 'Ella 8 år',
  event_type: 'birthday',
  date: '2026-04-02',
  directions: 'incoming',
  honorees: [person('p-ella', 'Ella', 'Nordby')],
  budget: null
};

function gift(uuid: string, title: string, extra: object = {}) {
  return {
    uuid,
    title,
    status: 'idea',
    order_type: 'outgoing',
    price: null,
    image: null,
    product_uuid: null,
    event_uuid: CHRISTMAS.uuid,
    from_wishlist: false,
    ours: true,
    notes: null,
    visibility: 'shared',
    givers: [KARI, OLA],
    recipients: [],
    chosen: false,
    giver_name: null,
    shop: null,
    ...extra
  };
}

const STEP_ORDER = ['idea', 'reserved', 'purchased', 'wrapped', 'given'];

/** The plan's row for one person (draft 03c), from the v1-shaped entry. */
function recipientOf(e: {
  person: ReturnType<typeof person>;
  gifts: ReturnType<typeof gift>[];
  wishes: number;
}) {
  const gifts = e.gifts.map((g) => ({ ...g, chosen: g.status !== 'idea' || g.chosen }));
  const chosen = gifts.filter((g) => g.chosen);
  const spent = chosen
    .filter((g) => g.status !== 'idea')
    .reduce((sum, g) => sum + Number(g.price ?? 0), 0);
  const step = chosen.length
    ? (STEP_ORDER[Math.min(...chosen.map((g) => STEP_ORDER.indexOf(g.status)))] ?? 'idea')
    : gifts.length
      ? 'pick'
      : 'none';
  return {
    key: `v:c:${e.person.uuid}`,
    uuid: null,
    label: null,
    members: [{ type: 'contact', ...e.person, notes: null }],
    context: null,
    budget: null,
    comment: null,
    gifts,
    status: step,
    spent,
    planned: 0,
    wishes: e.wishes,
    hidden_from: null,
    past: []
  };
}

function entry(p: ReturnType<typeof person>, state: string, extra: object = {}) {
  return { person: p, state, gifts: [], last: null, wishes: 0, ...extra };
}

export const PLANNING = {
  occasion: CHRISTMAS,
  occasions: [CHRISTMAS, ELLA_BIRTHDAY, LAST_CHRISTMAS],
  people: [
    entry(person('p-mats', 'Mats', 'Berg'), 'missing', {
      last: { title: 'Kaffekvern', date: '2025-12-24' },
      wishes: 3
    }),
    entry(person('p-sara', 'Sara', 'Berg'), 'missing', {
      last: { title: 'Gavekort, Ark', date: '2025-12-24' }
    }),
    entry(person('p-per', 'Per', 'Nordby'), 'missing', {
      last: { title: 'Hodelykt', date: '2024-12-24' },
      wishes: 1
    }),
    entry(JONAS, 'idea', {
      gifts: [
        gift('g-grotten', 'Lego Minecraft Grotten', {
          from_wishlist: true,
          recipients: [contact('p-jonas', 'Jonas', 'Berg')]
        })
      ],
      wishes: 2
    }),
    entry(person('p-ingrid', 'Ingrid', 'Nordby'), 'idea', {
      gifts: [gift('g-strikk', 'Strikkesett for barn')]
    }),
    entry(person('p-aud', 'Aud', 'Nordby'), 'ready', {
      gifts: [gift('g-kokebok', 'Kokebok: Norsk jul', { status: 'purchased', price: '399.00' })]
    }),
    entry(person('p-leif', 'Leif', 'Nordby'), 'ready', {
      gifts: [gift('g-sokker', 'Ullsokker', { status: 'wrapped', price: '249.00' })]
    })
  ],
  received: [],
  totals: { people: 7, ready: 2, ideas: 2, missing: 3, spent: 648 },
  recipients: [] as ReturnType<typeof recipientOf>[],
  shared_ideas: [],
  family: [
    { ...person('p-kari', 'Kari', 'Nordby'), adult: true },
    { ...person('p-ola', 'Ola', 'Nordby'), adult: true }
  ],
  previous: LAST_CHRISTMAS,
  money: { budget: 0, spent: 648, planned: 0 }
};
PLANNING.recipients = PLANNING.people.map(recipientOf);

const from = (...givers: object[]) => ({ givers, ours: false });

export const JONAS_HISTORY = {
  person: {
    ...JONAS,
    birth_day: 14,
    birth_month: 3,
    birth_year: 2016,
    context: { kind: 'relation', type: 'nephew_niece' }
  },
  received: [
    {
      occasion: { uuid: 'e-jul25', name: 'Jul 2025', event_type: 'christmas' },
      date: '2025-12-24',
      gifts: [
        gift('h1', 'Lego Technic Monster Jam', {
          status: 'given',
          price: '449.00',
          product_uuid: 'pr-technic',
          event_uuid: 'e-jul25'
        }),
        gift('h2', 'Pysjamas med dinosaurer', {
          status: 'given',
          ...from(contact('p-aud', 'Aud'), contact('p-leif', 'Leif'))
        }),
        gift('h3', 'Store dinosaurleksikon', {
          status: 'given',
          ...from(contact('p-mats', 'Mats'), contact('p-sara', 'Sara'))
        }),
        gift('h4', 'Penger', {
          status: 'given',
          price: '300.00',
          ...from(contact('p-hanne', 'Gudmor Hanne'))
        })
      ]
    },
    {
      occasion: { uuid: 'e-jonas25', name: 'Bursdag, 9 år', event_type: 'birthday' },
      date: '2025-03-14',
      gifts: [
        gift('h5', 'Hodelykt og sovepose', { status: 'given', price: '890.00' }),
        gift('h6', 'Penger', {
          status: 'given',
          price: '500.00',
          ...from(contact('p-aud', 'Aud'), contact('p-leif', 'Leif'))
        })
      ]
    },
    {
      occasion: { uuid: 'e-jul24', name: 'Jul 2024', event_type: 'christmas' },
      date: '2024-12-24',
      gifts: [
        gift('h7', 'Lego City Brannstasjon', { status: 'given', price: '599.00' }),
        gift('h8', 'Lue og votter', {
          status: 'given',
          ...from(contact('p-aud', 'Aud'), contact('p-leif', 'Leif'))
        })
      ]
    }
  ],
  given: [],
  planned: [],
  wishes: [
    {
      id: 1,
      wishlist_uuid: 'w-jonas',
      title: 'Lego Minecraft Grotten',
      notes: null,
      priority: 0,
      image: null,
      product_uuid: 'pr-grotten',
      price: '899.00',
      chosen: 'g-grotten',
      similar: null
    },
    {
      id: 2,
      wishlist_uuid: 'w-jonas',
      title: 'Akebrett',
      notes: 'Lagt til av Line',
      priority: 0,
      image: null,
      product_uuid: null,
      price: null,
      chosen: null,
      similar: null
    },
    {
      id: 3,
      wishlist_uuid: 'w-jonas',
      title: 'Dinosaur-puslespill',
      notes: null,
      priority: 0,
      image: null,
      product_uuid: null,
      price: null,
      chosen: null,
      similar: { title: 'Store dinosaurleksikon', occasion: 'jul 2025', date: '2025-12-24' }
    }
  ],
  insight: { repeated: { word: 'Lego', times: 3, event_type: 'christmas' }, open_wishes: 2 },
  count: 31,
  since: 2017,
  occasion: { kind: 'christmas', name: null, date: '2026-12-24', days: 19 }
};

/** Anyone else: a short history. */
function historyOf(uuid: string) {
  const found = PLANNING.people.find((p) => p.person.uuid === uuid);
  return {
    ...JONAS_HISTORY,
    person: { ...JONAS_HISTORY.person, ...(found?.person ?? person(uuid, uuid)), context: null },
    received: [],
    wishes: [],
    insight: { repeated: null, open_wishes: 0 },
    count: 0,
    since: null
  };
}

export const HOUSEHOLD = {
  members: [
    {
      uuid: 'u-kari',
      first_name: 'Kari',
      last_name: 'Nordby',
      linked_contact_uuid: 'p-kari',
      avatar: null
    },
    {
      uuid: 'u-ola',
      first_name: 'Ola',
      last_name: 'Nordby',
      linked_contact_uuid: 'p-ola',
      avatar: null
    }
  ]
};

export const EVENTS = {
  events: [CHRISTMAS, ELLA_BIRTHDAY, LAST_CHRISTMAS].map((e) => ({
    uuid: e.uuid,
    name: e.name,
    event_type: e.event_type,
    event_date: `${e.date}T00:00:00.000Z`,
    notes: null,
    directions: e.directions,
    created_at: '2026-01-01T12:00:00.000Z',
    gift_count: e === CHRISTMAS ? 5 : 12,
    honorees: e.honorees
  }))
};

export const PRODUCTS = {
  products: [
    ['pr-grotten', 'Lego Minecraft Grotten', '899.00'],
    ['pr-kokebok', 'Kokebok: Norsk jul', '399.00'],
    ['pr-sokker', 'Ullsokker', '249.00'],
    ['pr-kvern', 'Kaffekvern', '1290.00']
  ].map(([uuid, name, price]) => ({
    uuid,
    name,
    description: null,
    url: null,
    image_url: null,
    default_price: price,
    currency_code: 'NOK',
    created_at: '2026-01-01T12:00:00.000Z'
  }))
};

export const WISHLISTS = {
  wishlists: [
    ['w-kari', 'p-kari', 'Kari', 'Nordby', 2],
    ['w-jonas', 'p-jonas', 'Jonas', 'Berg', 3]
  ].map(([uuid, contact_uuid, first_name, last_name, item_count]) => ({
    uuid,
    name: 'Ønskeliste',
    is_default: true,
    visibility: 'shared',
    created_at: '2026-01-01T12:00:00.000Z',
    contact_uuid,
    first_name,
    last_name,
    item_count
  }))
};

function wishItem(id: number, title: string, extra: object = {}) {
  return {
    id,
    title,
    priority: 0,
    notes: null,
    is_fulfilled: false,
    product_uuid: null,
    product_url: null,
    product_image_url: null,
    default_price: null,
    product_description: null,
    ...extra
  };
}

export const WISHLIST_ITEMS: Record<string, object[]> = {
  'w-kari': [
    wishItem(10, 'Kaffekopper fra Figgjo', { default_price: '450.00' }),
    wishItem(11, 'Ullpledd', { notes: 'Grått eller blått' }),
    wishItem(12, 'Bok: Lur familiemat', { is_fulfilled: true })
  ],
  'w-jonas': JONAS_HISTORY.wishes.map((w) =>
    wishItem(w.id, w.title, { notes: w.notes, default_price: w.price })
  )
};

/** Links that show wishlists without a login: Kari's own, and Jonas and Kari together. */
const ref = (uuid: string, first_name: string, last_name: string | null) => ({
  uuid,
  first_name,
  last_name
});
export const SHARES = [
  {
    uuid: 's-kari',
    token: 'tok-kari',
    created_at: '2026-11-20T10:00:00.000Z',
    contacts: [ref('p-kari', 'Kari', 'Nordby')]
  },
  {
    uuid: 's-family',
    token: 'tok-family',
    created_at: '2026-12-01T18:30:00.000Z',
    contacts: [ref('p-jonas', 'Jonas', 'Berg'), ref('p-kari', 'Kari', 'Nordby')]
  }
];

/** What a link's page shows of each person: their open wishes, as the public API sends them. */
const PUBLIC_PEOPLE: Record<
  string,
  { first_name: string; last_name: string | null; items: object[] }
> = {
  'p-kari': {
    first_name: 'Kari',
    last_name: 'Nordby',
    items: [
      publicWish(10, 'Kaffekopper fra Figgjo', {
        description: 'Hvite, gjerne fire',
        url: 'https://www.figgjo.no/',
        price: '450.00',
        image: true
      }),
      publicWish(11, 'Ullpledd', { description: 'Grått eller blått' }),
      publicWish(13, 'Kokebok: Mat fra Vestlandet', {
        url: 'https://www.ark.no/',
        price: '399.00',
        image: true
      })
    ]
  },
  'p-jonas': {
    first_name: 'Jonas',
    last_name: 'Berg',
    items: [
      publicWish(1, 'Lego Minecraft Grotten', {
        url: 'https://www.lekia.no/',
        price: '899.00',
        image: true
      }),
      publicWish(2, 'Akebrett', { description: 'Rødt, hvis de finnes' }),
      publicWish(3, 'Dinosaur-puslespill')
    ]
  }
};

function publicWish(
  id: number,
  title: string,
  extra: { description?: string; url?: string; price?: string; image?: boolean } = {}
) {
  return {
    id,
    title,
    description: extra.description ?? null,
    url: extra.url ?? null,
    price: extra.price ?? null,
    image: extra.image ?? false
  };
}

/** GET /api/public/wishlists/:token for the people a link covers; pictures go through the API. */
function publicPage(token: string, contacts: readonly { uuid: string }[]) {
  const people = contacts.flatMap((c) => {
    const p = PUBLIC_PEOPLE[c.uuid];
    return p ? [p] : [];
  });
  const base = `/api/public/wishlists/${token}/image`;
  return {
    people: people.map((p, index) => ({
      first_name: p.first_name,
      last_name: p.last_name,
      avatar: p.first_name === 'Kari' ? `${base}?avatar=${index}` : null,
      items: p.items.map((item) => {
        const { image, ...rest } = item as ReturnType<typeof publicWish>;
        return { ...rest, image: image ? `${base}?item=${rest.id}` : null };
      })
    }))
  };
}

/** The colours of a wish's picture, by its id (an avatar is the last pair). */
const PICTURES: [string, string][] = [
  ['#f3d6b3', '#b9733f'],
  ['#dfe9f3', '#7d9bb8'],
  ['#e7c6cf', '#9c5a6e'],
  ['#d7e6d2', '#5f8a57']
];

function drawPicture(route: Route) {
  const url = new URL(route.request().url());
  const item = Number(url.searchParams.get('item') ?? -1);
  const [from, to] = PICTURES[item >= 0 ? item % 3 : 3] ?? ['#d8d2c8', '#8a8070'];
  const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="200" height="200" fill="url(#g)"/><circle cx="140" cy="60" r="26" fill="#fff" fill-opacity="0.5"/></svg>`;
  return route.fulfill({ contentType: 'image/svg+xml', body });
}

/** What the test sent: gifts saved, by method and path. */
export type Sent = { method: string; path: string; body: unknown }[];

/**
 * Fakes /api/gifts, /api/auth/household and the shared links' page (/api/public/wishlists);
 * writes are kept in `sent`, and share links made, changed or stopped stick for the test.
 * The eye on an occasion starts at «Vis» (the tests read the gifts); `firstTime` leaves it
 * as a new device has it («Uskarpt»), for gift-level.spec.ts.
 */
export async function fakeGifts(page: Page, sent: Sent = [], { firstTime = false } = {}) {
  if (!firstTime)
    await page.addInitScript((key) => {
      // «Vis» is kept only while fresh: a time far ahead is fresh whatever the page's clock says.
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify({ level: 'show', at: 8.64e15 }));
    }, `way2-gift-level:${ME.user.uuid}`);
  const shares = structuredClone(SHARES);
  await page.route(
    (url) =>
      url.pathname.startsWith('/api/gifts') ||
      url.pathname.startsWith('/api/public/wishlists/') ||
      url.pathname === '/api/auth/household',
    async (route: Route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();
      const path = url.pathname;
      const shared = /^\/api\/public\/wishlists\/([^/]+)(\/image)?$/.exec(path);
      if (shared) {
        const share = shares.find((s) => s.token === shared[1]);
        if (!share) return route.fulfill({ status: 404, json: { error: 'Not found' } });
        if (shared[2]) return drawPicture(route);
        return route.fulfill({ json: publicPage(share.token, share.contacts) });
      }
      const link = /^\/api\/gifts\/wishlist-shares(?:\/([^/]+))?$/.exec(path);
      if (link && method !== 'GET') {
        const body = route.request().postDataJSON() as { contact_uuids?: string[] } | null;
        sent.push({ method, path, body });
        const people = (body?.contact_uuids ?? []).map((uuid) => {
          const w = WISHLISTS.wishlists.find((x) => x.contact_uuid === uuid);
          const m = HOUSEHOLD.members.find((x) => x.linked_contact_uuid === uuid);
          if (m) return { uuid, first_name: m.first_name, last_name: m.last_name };
          return {
            uuid,
            first_name: String(w?.first_name ?? ''),
            last_name: String(w?.last_name ?? '')
          };
        });
        if (method === 'POST') {
          shares.push({
            uuid: 's-new',
            token: 'tok-new',
            created_at: '2026-12-05T11:00:00.000Z',
            contacts: people
          });
          return route.fulfill({ status: 201, json: { uuid: 's-new', token: 'tok-new' } });
        }
        const target = shares.find((s) => s.uuid === link[1]);
        if (!target) return route.fulfill({ status: 404, json: { error: 'Not found' } });
        if (method === 'PUT') target.contacts = people;
        else shares.splice(shares.indexOf(target), 1);
        return route.fulfill({ json: { message: 'ok' } });
      }
      if (link) return route.fulfill({ json: { shares } });
      if (method !== 'GET') {
        const raw = route.request().postData();
        let body: unknown = raw;
        try {
          body = raw ? JSON.parse(raw) : null;
        } catch {
          // A form with a picture.
        }
        sent.push({ method, path, body });
        if (method === 'POST' && path === '/api/gifts/orders') {
          return route.fulfill({ status: 201, json: { uuid: 'g-new' } });
        }
        if (method === 'POST' && /^\/api\/gifts\/events\/[^/]+\/received$/.test(path)) {
          return route.fulfill({ status: 201, json: { uuids: ['g-got'], linked: false } });
        }
        if (method === 'POST' && /^\/api\/gifts\/events\/[^/]+\/recipients$/.test(path)) {
          return route.fulfill({ status: 201, json: { uuids: ['r-new'] } });
        }
        if (method === 'POST' && path === '/api/gifts/products') {
          return route.fulfill({
            status: 201,
            json: {
              product: {
                uuid: 'pr-new',
                name: 'Ny',
                default_price: null,
                url: null,
                image_url: null
              }
            }
          });
        }
        if (method === 'POST' && /^\/api\/gifts\/products\/[^/]+\/image$/.test(path)) {
          return route.fulfill({ json: { image_url: '/uploads/products/pr-new/product_1.webp' } });
        }
        if (
          method === 'POST' &&
          (path === '/api/gifts/events' || path === '/api/gifts/wishlists')
        ) {
          return route.fulfill({ status: 201, json: { uuid: 'new-uuid' } });
        }
        if (method === 'POST' && path.endsWith('/items')) {
          return route.fulfill({ status: 201, json: { id: 99 } });
        }
        return route.fulfill({ json: { message: 'ok' } });
      }
      if (path === '/api/auth/household') return route.fulfill({ json: HOUSEHOLD });
      if (path === '/api/gifts/planning') {
        // The plan of the occasion asked for (the same people), or the next one.
        const occasion = PLANNING.occasions.find((o) => o.uuid === url.searchParams.get('event'));
        return route.fulfill({ json: occasion ? { ...PLANNING, occasion } : PLANNING });
      }
      if (path === '/api/gifts/events') return route.fulfill({ json: EVENTS });
      if (path === '/api/gifts/products') {
        const q = (url.searchParams.get('search') ?? '').toLowerCase();
        return route.fulfill({
          json: { products: PRODUCTS.products.filter((p) => p.name.toLowerCase().includes(q)) }
        });
      }
      if (path === '/api/gifts/wishlists') return route.fulfill({ json: WISHLISTS });
      const history = /^\/api\/gifts\/history\/([^/]+)$/.exec(path);
      if (history) {
        const uuid = history[1] ?? '';
        return route.fulfill({ json: uuid === 'p-jonas' ? JONAS_HISTORY : historyOf(uuid) });
      }
      const list = /^\/api\/gifts\/wishlists\/([^/]+)$/.exec(path);
      if (list) {
        const uuid = list[1] ?? '';
        const w = WISHLISTS.wishlists.find((x) => x.uuid === uuid);
        return route.fulfill({
          json: {
            wishlist: {
              uuid,
              name: 'Ønskeliste',
              contact_uuid: w?.contact_uuid ?? '',
              first_name: w?.first_name ?? '',
              last_name: w?.last_name ?? null
            },
            items: WISHLIST_ITEMS[uuid] ?? []
          }
        });
      }
      return route.fulfill({ status: 404, json: { error: 'Not found', code: 'not_found' } });
    }
  );
}
