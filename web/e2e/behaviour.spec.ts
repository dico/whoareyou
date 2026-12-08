// How the shared pieces behave: keyboard, focus, closing, and what happens without a login.
import { fakeApi, setSignedIn, test, expect } from './fixtures.ts';

test.describe('Sheet', () => {
  test('Escape closes it and gives focus back to the button that opened it', async ({ page }) => {
    await page.goto('/v2/_ui');
    const opener = page.getByRole('button', { name: 'Åpne ark' });
    await opener.click();
    const sheet = page.getByRole('dialog', { name: 'Rediger Kari' });
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test('a click on the backdrop closes it, a click inside does not', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/v2/_ui');
    await page.getByRole('button', { name: 'Åpne ark' }).click();
    const sheet = page.getByRole('dialog', { name: 'Rediger Kari' });
    await sheet.getByLabel('Fornavn').click();
    await expect(sheet).toBeVisible();
    await page.mouse.click(10, 10);
    await expect(sheet).toBeHidden();
  });

  test('Escape in an open picker closes the picker, not the sheet', async ({ page }) => {
    await page.goto('/v2/_ui');
    await page.getByRole('button', { name: 'Åpne ark' }).click();
    const sheet = page.getByRole('dialog', { name: 'Rediger Kari' });
    await sheet.getByRole('combobox', { name: 'Legg til forelder' }).fill('o');
    await expect(page.getByRole('listbox').last()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox').last()).toBeHidden();
    await expect(sheet).toBeVisible();
  });
});

test.describe('Menu', () => {
  test('arrow keys move, Enter picks, focus returns to the trigger', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/v2/_ui');
    const trigger = page.getByRole('button', { name: 'Meny' });
    await trigger.click();
    const menu = page.getByRole('menu', { name: 'Valg for Jonas' });
    await expect(menu.getByRole('menuitem', { name: 'Rediger' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitem', { name: 'Legg til relasjon' })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(menu.getByRole('menuitem', { name: 'Slett' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('shows the same choices in a sheet on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto('/v2/_ui');
    await page.getByRole('button', { name: 'Meny' }).click();
    const sheet = page.getByRole('dialog', { name: 'Valg for Jonas' });
    await expect(sheet.getByRole('button', { name: 'Kopier lenke' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Kopier lenke' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: 'Lenke kopiert' })).toBeVisible();
  });
});

test('ConfirmDialog: Cancel has the focus for a dangerous action, and the answer is used', async ({
  page
}) => {
  await page.goto('/v2/_ui');
  await page.getByRole('button', { name: 'Slett …' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Slette Jonas Berg?' });
  await expect(dialog.getByRole('button', { name: 'Avbryt' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Slett' }).click();
  await expect(dialog).toBeHidden();
  const receipt = page.getByRole('status').filter({ hasText: 'Jonas Berg er slettet' });
  await expect(receipt.getByRole('button', { name: 'Angre' })).toBeVisible();
});

test('Combobox: the first match is active, ↓ moves, Enter picks, the choice becomes a chip', async ({
  page
}) => {
  await page.goto('/v2/_ui');
  const input = page.getByRole('combobox', { name: 'Personer i innlegget' });
  await input.fill('o');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(input).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Tøm: Jonas Berg' })).toBeVisible();
});

test('Search: Ctrl K opens it, results are grouped, Enter opens the active one', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/_ui');
  await expect(page.getByRole('heading', { name: 'Stilguide' })).toBeVisible();
  await page.keyboard.press('Control+k');
  const box = page.getByRole('combobox', { name: 'Søk etter personer, grupper og innlegg' });
  await expect(box).toBeFocused();
  await expect(page.getByText('Skriv minst to tegn.')).toBeVisible();
  await box.fill('jon');
  await expect(page.getByRole('group', { name: 'Personer' }).getByRole('option')).toHaveCount(2);
  await expect(page.getByRole('group', { name: 'Grupper' }).getByRole('option')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/v2\/contacts\/c2$/);
  // The person page; the fake API has no profile for c2.
  await expect(page.getByRole('heading', { level: 1, name: 'Fant ikke personen' })).toBeVisible();
});

test.describe('without a login', () => {
  test.use({ signedIn: false });

  test('pages show the sign-in screen; the style guide still works', async ({ page }) => {
    await page.goto('/v2/');
    await expect(page.getByRole('heading', { level: 1, name: 'Logg inn' })).toBeVisible();
    await expect(page.getByLabel('E-post')).toBeVisible();

    await page.goto('/v2/_ui');
    await expect(page.getByRole('heading', { name: 'Stilguide' })).toBeVisible();
  });

  test('signing in in another tab brings the page back without a reload', async ({ page }) => {
    await page.goto('/v2/');
    await expect(page.getByRole('heading', { level: 1, name: 'Logg inn' })).toBeVisible();
    const other = await page.context().newPage();
    await other.goto('/v2/_ui');
    // The other tab signs in: the browser has the cookie, and the tab says so (lib/api/auth.ts).
    setSignedIn(page.context(), true);
    await other.evaluate(() => new BroadcastChannel('way-auth').postMessage('signed-in'));
    await expect(page.getByRole('heading', { level: 1, name: 'Logg inn' })).toBeHidden();
    await expect(page.getByRole('heading', { level: 1, name: /, Kari$/ })).toBeVisible();
  });
});

test.describe('signed in', () => {
  test('nothing about the login is kept in the page storage', async ({ page }) => {
    await page.goto('/v2/');
    await expect(page.getByRole('heading', { level: 1, name: /, Kari$/ })).toBeVisible();
    const kept = await page.evaluate(() => [
      ...Object.keys(localStorage),
      ...Object.keys(sessionStorage)
    ]);
    expect(kept.filter((key) => /token/i.test(key))).toEqual([]);
  });

  test('signing out in another tab shows the sign-in screen here', async ({ page }) => {
    await page.goto('/v2/');
    await expect(page.getByRole('heading', { level: 1, name: /, Kari$/ })).toBeVisible();
    const other = await page.context().newPage();
    await fakeApi(other);
    await other.goto('/v2/_ui');
    // The other tab signs out: the cookie is gone, and the tab says so (lib/api/auth.ts).
    setSignedIn(page.context(), false);
    await other.evaluate(() => new BroadcastChannel('way-auth').postMessage('signed-out'));
    await expect(page.getByRole('heading', { level: 1, name: 'Logg inn' })).toBeVisible();
  });
});
