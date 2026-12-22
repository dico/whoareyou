// The family portal for guests (/portal, docs/portal.md): signing in with e-mail and password,
// a share link (the token after # is taken out of the address), everyone's feed and one
// person's, a post from everyone's feed, a post and its comments, writing a comment, the
// phone's bottom bar, signing out, and what the guest's rights open or close (no writing,
// Ønskelister with wishes of their own, Slektstre). The portal's API is faked; nothing of the
// main app's login is asked for.
import type { Page } from '@playwright/test';
import { test, expect, FAKE_TOKEN } from './fixtures.ts';

test.use({ signedIn: false });

const GUEST = { uuid: 'g-vigdis', display_name: 'Bestemor Vigdis' };
const ELLA = { uuid: 'p-ella', first_name: 'Ella', last_name: 'Nordby', avatar: null };
const JONAS = { uuid: 'p-jonas', first_name: 'Jonas', last_name: 'Nordby', avatar: null };

const POST = {
  uuid: 'post-1',
  body: 'Første skoledag!',
  post_date: '2026-12-01T08:00:00.000Z',
  about: ELLA,
  contacts: [],
  media: [],
  reaction_count: 1,
  reacted: false,
  reaction_names: ['Kari'],
  comment_count: 1,
  author: { name: 'Kari Nordby', avatar: null },
  is_own: false
};

// About Jonas, older, with a long line of hearts: on a phone it must not widen the page
const JONAS_POST = {
  ...POST,
  uuid: 'post-2',
  body: 'Jonas på ski',
  post_date: '2026-11-20T08:00:00.000Z',
  about: JONAS,
  reaction_count: 6,
  reaction_names: ['Kari', 'Ola', 'Bestemor Vigdis', 'Bestefar Arnfinn', 'Tante Ingeborg', 'Ella'],
  comment_count: 0
};

type Sent = { method: string; path: string; body: unknown };

type Rights = {
  can_post: boolean;
  see_wishlists: boolean;
  edit_own_wishes: boolean;
  see_tree: boolean;
};
/** A new guest's rights: posts and comments, nothing more. */
const WRITER: Rights = {
  can_post: true,
  see_wishlists: false,
  edit_own_wishes: false,
  see_tree: false
};
const EVERYTHING: Rights = {
  can_post: true,
  see_wishlists: true,
  edit_own_wishes: true,
  see_tree: true
};

const VIGDIS = { uuid: 'p-vigdis', first_name: 'Vigdis', last_name: 'Nordby', avatar: null };
const KARI = { uuid: 'p-kari', first_name: 'Kari', last_name: 'Nordby', avatar: null };
const ARNFINN = { uuid: 'p-arnfinn', first_name: 'Arnfinn', last_name: 'Nordby', avatar: null };

type Wish = {
  id: number;
  title: string;
  description: string | null;
  notes: string | null;
  url: string | null;
  price: string | null;
  image: string | null;
};

/** The portal's API, answering like routes/portal.js and keeping what is sent. */
async function fakePortal(
  page: Page,
  { signedIn, rights = WRITER }: { signedIn: boolean; rights?: Rights }
) {
  const state = { signedIn, sent: [] as Sent[] };
  const own: Wish[] = [];
  const ellaWishes: Wish[] = [
    {
      id: 1,
      title: 'Sykkel',
      description: 'Rød',
      notes: 'Rød',
      url: null,
      price: '2500',
      image: null
    }
  ];
  const comments = [
    {
      id: 1,
      body: 'Så stor hun er blitt',
      created_at: '2026-12-01T09:00:00.000Z',
      author: 'Kari',
      avatar: null,
      is_own: false
    }
  ];
  const posts = [{ ...POST }];
  const signedInAnswer = { token: FAKE_TOKEN, guest: GUEST };
  const notSignedIn = { status: 401, json: { error: 'Not signed in', code: 'unauthorized' } };

  await page.route(
    (url) => url.pathname.startsWith('/api/portal/'),
    async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace('/api/portal', '');
      const method = request.method();
      const body: unknown = request.postData() ? request.postDataJSON() : undefined;
      state.sent.push({ method, path, body });

      if (path === '/auth/refresh') {
        return state.signedIn
          ? route.fulfill({ json: signedInAnswer })
          : route.fulfill(notSignedIn);
      }
      if (path === '/auth/login') {
        const { email, password } = body as { email: string; password: string };
        if (email !== 'vigdis@example.com' || password !== 'hemmelig') {
          return route.fulfill({ status: 401, json: { error: 'Invalid credentials' } });
        }
        state.signedIn = true;
        return route.fulfill({ json: signedInAnswer });
      }
      if (path === '/auth/link') {
        if ((body as { token: string }).token !== 'tok-abc') {
          return route.fulfill({ status: 401, json: { error: 'Invalid or expired link' } });
        }
        state.signedIn = true;
        return route.fulfill({ json: signedInAnswer });
      }
      if (path === '/auth/logout') {
        state.signedIn = false;
        return route.fulfill({ status: 204 });
      }
      if (!state.signedIn) return route.fulfill(notSignedIn);
      if (path === '/me') return route.fulfill({ json: { guest: GUEST, rights } });
      if (path === '/wishlists') {
        if (!rights.see_wishlists && !rights.edit_own_wishes) {
          return route.fulfill({ status: 403, json: { error: 'Not allowed', code: 'forbidden' } });
        }
        return route.fulfill({
          json: {
            people: [
              { ...VIGDIS, own: true, editable: true, items: own },
              { ...ELLA, own: false, editable: false, items: ellaWishes }
            ]
          }
        });
      }
      if (path === '/wishes' && method === 'POST') {
        const v = body as { title: string; notes: string | null; url: string | null };
        own.push({
          id: 10 + own.length,
          title: v.title,
          description: v.notes,
          notes: v.notes,
          url: v.url,
          price: null,
          image: null
        });
        return route.fulfill({ status: 201, json: { id: 9 + own.length } });
      }
      if (path.startsWith('/wishes/') && method === 'PUT') {
        const wish = own.find((w) => `/wishes/${w.id}` === path);
        if (wish) Object.assign(wish, body);
        return route.fulfill({ json: { message: 'Wish updated' } });
      }
      if (path === '/tree') {
        if (!rights.see_tree) {
          return route.fulfill({ status: 403, json: { error: 'Not allowed', code: 'forbidden' } });
        }
        return route.fulfill({
          json: {
            center: [ELLA.uuid, JONAS.uuid],
            people: [ARNFINN, ELLA, JONAS, KARI],
            relationships: [
              { a: ELLA.uuid, b: KARI.uuid, type: 'parent' },
              { a: JONAS.uuid, b: KARI.uuid, type: 'parent' },
              { a: KARI.uuid, b: ARNFINN.uuid, type: 'parent' }
            ]
          }
        });
      }
      if (path === '/contacts') return route.fulfill({ json: { contacts: [ELLA, JONAS] } });
      if (path === '/notification-prefs') {
        return route.fulfill({
          json: {
            enabled: true,
            has_email: true,
            prefs: { new_post: true, new_comment: false }
          }
        });
      }
      if (path === '/timeline') {
        return route.fulfill({ json: { posts: [...posts, JONAS_POST], hasMore: false } });
      }
      if (path === `/contacts/${ELLA.uuid}/timeline`) {
        return route.fulfill({ json: { posts, hasMore: false } });
      }
      if (path === `/contacts/${JONAS.uuid}/timeline`) {
        return route.fulfill({ json: { posts: [JONAS_POST], hasMore: false } });
      }
      if (path === `/contacts/${JONAS.uuid}/gallery`)
        return route.fulfill({ json: { images: [] } });
      if (path === '/posts' && method === 'POST') {
        return route.fulfill({ status: 201, json: { post: { uuid: 'post-new', id: 9 } } });
      }
      if (path === `/posts/${POST.uuid}/comments` && method === 'POST') {
        comments.push({
          id: comments.length + 1,
          body: (body as { body: string }).body,
          created_at: '2026-12-05T11:00:00.000Z',
          author: GUEST.display_name,
          avatar: null,
          is_own: true
        });
        posts[0] = { ...POST, comment_count: comments.length };
        return route.fulfill({ status: 201, json: { message: 'Comment added' } });
      }
      if (path === `/posts/${POST.uuid}/comments`) return route.fulfill({ json: { comments } });
      return route.fulfill({ status: 404, json: { error: 'Not found', code: 'not_found' } });
    }
  );
  return state;
}

test.describe('the family portal', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
  });

  test('signs in with e-mail and password, and says so when they are wrong', async ({ page }) => {
    const state = await fakePortal(page, { signedIn: false });
    await page.goto('/portal/login');
    await expect(page.getByRole('heading', { name: 'Familieportalen' })).toBeVisible();

    await page.getByLabel('E-post').fill('vigdis@example.com');
    await page.getByLabel('Passord').fill('feil');
    await page.getByRole('button', { name: 'Logg inn' }).click();
    await expect(page.getByText('Feil e-post eller passord.')).toBeVisible();

    await page.getByLabel('Passord').fill('hemmelig');
    await page.getByRole('button', { name: 'Logg inn' }).click();
    await expect(page).toHaveURL(/\/portal$/);
    await expect(page.getByRole('heading', { name: 'Innlegg' })).toBeVisible();
    await expect(page.getByText('Første skoledag!')).toBeVisible();
    // The app's frame with the portal's own menu: nothing of the main app, no search, no
    // «Legg til», and no member login asked for
    const menu = page.getByRole('navigation').first();
    await expect(menu.getByRole('link')).toHaveText(['Innlegg', 'Bilder']);
    await expect(page.getByRole('link', { name: 'Bestemor Vigdis' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Søk/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Legg til', exact: true })).toHaveCount(0);
    expect(state.sent.some((s) => s.path === '/auth/login')).toBe(true);
  });

  test('a share link signs in, and its token leaves the address', async ({ page }) => {
    const asked: string[] = [];
    page.on('request', (r) => asked.push(new URL(r.url()).pathname));
    const state = await fakePortal(page, { signedIn: false });
    await page.goto('/portal/s#tok-abc');
    await expect(page).toHaveURL(/\/portal$/);
    await expect(page.getByText('Første skoledag!')).toBeVisible();
    expect(page.url()).not.toContain('tok-abc');
    expect(state.sent.find((s) => s.path === '/auth/link')?.body).toEqual({ token: 'tok-abc' });
    // The token went in a POST body, never in an address
    expect(asked.some((p) => p.includes('tok-abc'))).toBe(false);
    expect(asked.filter((p) => p.startsWith('/api/') && !p.startsWith('/api/portal/'))).toEqual([]);
  });

  test('a link that does not work says what to do', async ({ page }) => {
    await fakePortal(page, { signedIn: false });
    await page.goto('/portal/s#tok-old');
    await expect(
      page.getByRole('heading', { name: 'Denne lenken er ugyldig eller utløpt' })
    ).toBeVisible();
    expect(page.url()).not.toContain('tok-old');
    await page.getByRole('link', { name: 'Logg inn med e-post' }).click();
    await expect(page).toHaveURL(/\/portal\/login$/);
  });

  test('the feed: people, a post and its comments, and a comment of your own', async ({ page }) => {
    const state = await fakePortal(page, { signedIn: true });
    await page.goto('/portal');

    // Everyone at once by default: «Alle» first, the posts about both, newest first
    const people = page.getByRole('group', { name: 'Hvem vil du se?' });
    await expect(people.getByRole('button')).toHaveText(['Alle', 'Ella', 'Jonas']);
    await expect(people.getByRole('button', { name: 'Alle' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.locator('[data-post]')).toHaveCount(2);
    await expect(page.locator('[data-post]').first()).toHaveAttribute('data-post', 'post-1');
    expect(state.sent.some((s) => s.path === '/timeline')).toBe(true);

    // Writing from everyone's feed asks whom it is about
    await page.getByRole('button', { name: 'Skriv en hilsen' }).click();
    const sheet = page.getByRole('dialog', { name: 'Nytt innlegg' });
    await sheet.getByLabel('Tekst').fill('Klem fra bestemor');
    const share = sheet.getByRole('button', { name: 'Del', exact: true });
    await share.click();
    await expect(sheet.getByText('Velg hvem innlegget handler om.')).toBeVisible();
    await sheet.getByLabel('Om hvem?').selectOption({ label: 'Jonas Nordby' });
    await share.click();
    await expect(sheet).toBeHidden();
    expect(state.sent.find((s) => s.method === 'POST' && s.path === '/posts')?.body).toEqual({
      body: 'Klem fra bestemor',
      contact_uuid: JONAS.uuid,
      has_media: false
    });

    // One person: their own timeline
    await people.getByRole('button', { name: 'Ella' }).click();
    await expect(page.locator('[data-post]')).toHaveCount(1);
    const post = page.locator('[data-post="post-1"]');
    await expect(post).toContainText('Kari Nordby');
    await expect(post).toContainText('om Ella Nordby');
    await expect(post).toContainText('Kari liker dette');

    await post.getByRole('button', { name: '1 kommentar' }).click();
    await expect(post.getByText('Så stor hun er blitt')).toBeVisible();
    await post.getByRole('textbox', { name: 'Skriv en kommentar' }).fill('Så flink du er!');
    await post.getByRole('textbox', { name: 'Skriv en kommentar' }).press('Enter');
    await expect(post.getByText('Så flink du er!')).toBeVisible();
    await expect(post.getByRole('button', { name: '2 kommentarer' })).toBeVisible();
    expect(
      state.sent.find((s) => s.method === 'POST' && s.path === '/posts/post-1/comments')?.body
    ).toEqual({ body: 'Så flink du er!' });

    // Another person: their own timeline
    await people.getByRole('button', { name: 'Jonas' }).click();
    await expect(page.locator('[data-post]')).toHaveCount(1);
    await expect(page.locator('[data-post="post-2"]')).toContainText('Jonas på ski');

    // Bilder in the menu keeps the person chosen
    await page.getByRole('navigation').first().getByRole('link', { name: 'Bilder' }).click();
    await expect(page).toHaveURL(/\/portal\/photos$/);
    await expect(people.getByRole('button', { name: 'Jonas' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByText('Ingen bilder ennå')).toBeVisible();
  });

  test('on a phone: the menu at the bottom, and nothing wider than the screen', async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await fakePortal(page, { signedIn: true });
    await page.goto('/portal');
    await expect(page.getByText('Jonas på ski')).toBeVisible();
    const bar = page.getByRole('navigation', { name: 'Hovedmeny' });
    await expect(bar.getByRole('link')).toHaveText(['Innlegg', 'Bilder']);
    await expect(bar).toBeInViewport();
    const width = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      screen: document.documentElement.clientWidth
    }));
    expect(width.page).toBeLessThanOrEqual(width.screen);
  });

  test('signs out after asking, and a signed-out guest lands on the sign-in', async ({ page }) => {
    const state = await fakePortal(page, { signedIn: true });
    await page.goto('/portal');
    await expect(page.getByText('Første skoledag!')).toBeVisible();

    // «Logg ut» is on the guest's own page, behind their name
    await page.getByRole('link', { name: 'Bestemor Vigdis' }).first().click();
    await expect(page).toHaveURL(/\/portal\/me$/);
    await expect(page.getByRole('button', { name: 'Varsler på e-post' })).toBeVisible();
    await page.getByRole('button', { name: 'Logg ut' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Logge ut?' });
    await dialog.getByRole('button', { name: 'Logg ut' }).click();
    await expect(page).toHaveURL(/\/portal\/login$/);
    expect(state.sent.some((s) => s.path === '/auth/logout')).toBe(true);

    await page.goto('/portal');
    await expect(page).toHaveURL(/\/portal\/login$/);
  });

  test('a guest who may not write reads posts and comments, without a field', async ({ page }) => {
    await fakePortal(page, { signedIn: true, rights: { ...WRITER, can_post: false } });
    await page.goto('/portal');
    const post = page.locator('[data-post="post-1"]');
    await expect(post).toBeVisible();
    await expect(page.getByRole('button', { name: 'Skriv en hilsen' })).toHaveCount(0);
    await post.getByRole('button', { name: '1 kommentar' }).click();
    await expect(post.getByText('Så stor hun er blitt')).toBeVisible();
    await expect(post.getByRole('textbox', { name: 'Skriv en kommentar' })).toHaveCount(0);
    // A page the guest may not use is not in the menu, and says so when opened
    await expect(page.getByRole('navigation').first().getByRole('link')).toHaveText([
      'Innlegg',
      'Bilder'
    ]);
    await page.goto('/portal/wishlists');
    await expect(
      page.getByRole('heading', { name: 'Denne siden er ikke slått på for deg' })
    ).toBeVisible();
  });

  test('Ønskelister: the people’s lists, and wishes of their own', async ({ page }) => {
    const state = await fakePortal(page, { signedIn: true, rights: EVERYTHING });
    await page.goto('/portal');
    const menu = page.getByRole('navigation').first();
    await expect(menu.getByRole('link')).toHaveText([
      'Innlegg',
      'Bilder',
      'Ønskelister',
      'Slektstre'
    ]);
    await menu.getByRole('link', { name: 'Ønskelister' }).click();
    await expect(page).toHaveURL(/\/portal\/wishlists$/);

    const ella = page.getByRole('region', { name: 'Ella Nordby' });
    await expect(ella.getByRole('heading', { name: 'Sykkel' })).toBeVisible();
    await expect(ella.getByRole('button', { name: /Endre/ })).toHaveCount(0);

    const mine = page.getByRole('region', { name: 'Vigdis Nordby' });
    await expect(mine.getByText('Ingen ønsker ennå')).toBeVisible();
    await mine.getByRole('button', { name: 'Legg til ønske' }).click();
    const sheet = page.getByRole('dialog', { name: 'Nytt ønske' });
    await sheet.getByRole('button', { name: 'Lagre' }).click();
    await expect(sheet.getByText('Skriv hva du ønsker deg.')).toBeVisible();
    await sheet.getByLabel('Hva ønsker du deg?').fill('Strikkepinner');
    await sheet.getByLabel('Mer om ønsket').fill('Nummer 4');
    await sheet.getByLabel('Lenke til butikken').fill('garn.no/pinner');
    await sheet.getByRole('button', { name: 'Lagre' }).click();
    await expect(sheet).toBeHidden();
    expect(state.sent.find((s) => s.method === 'POST' && s.path === '/wishes')?.body).toEqual({
      title: 'Strikkepinner',
      notes: 'Nummer 4',
      url: 'garn.no/pinner',
      list_name: 'Ønskeliste'
    });
    await expect(mine.getByRole('heading', { name: 'Strikkepinner' })).toBeVisible();

    await mine.getByRole('button', { name: 'Endre «Strikkepinner»' }).click();
    const edit = page.getByRole('dialog', { name: 'Endre ønsket' });
    await expect(edit.getByLabel('Hva ønsker du deg?')).toHaveValue('Strikkepinner');
    await edit.getByLabel('Hva ønsker du deg?').fill('Rundpinner');
    await edit.getByRole('button', { name: 'Lagre' }).click();
    await expect(edit).toBeHidden();
    expect(state.sent.find((s) => s.method === 'PUT' && s.path === '/wishes/10')?.body).toEqual({
      title: 'Rundpinner',
      notes: 'Nummer 4',
      url: 'garn.no/pinner'
    });
  });

  test('Slektstre: the person and their closest family, to look at', async ({ page }) => {
    await fakePortal(page, { signedIn: true, rights: EVERYTHING });
    await page.goto('/portal/tree');
    await expect(page.getByRole('heading', { name: 'Slektstre' })).toBeVisible();
    const people = page.getByRole('group', { name: 'Hvem vil du se?' });
    await expect(people.getByRole('button')).toHaveText(['Ella', 'Jonas']);
    const tree = page.getByRole('group', { name: 'Slektstreet rundt Ella' });
    await expect(tree).toBeVisible();
    for (const name of ['Ella Nordby', 'Jonas Nordby', 'Kari Nordby', 'Arnfinn Nordby']) {
      await expect(tree.getByText(name)).toBeVisible();
    }
  });
});
