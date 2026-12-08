// DataTable on the style guide (lib/ui/DataTable.svelte): sorting, the column filter with
// «(Tom)», «N mangler», choosing columns, and filling in cells from the keyboard.
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';

const section = (page: Page) => page.locator('[data-section="table"]');
const grid = (page: Page) => page.getByRole('grid', { name: 'Klasseliste' });
/** The cell in a person's row under a column. */
const cellOf = (page: Page, name: string, column: string) =>
  grid(page).locator(`tbody tr:has(td:first-child:has-text("${name}")) td[data-label="${column}"]`);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/_ui');
  await section(page).scrollIntoViewIfNeeded();
});

test('sorts, filters on empty cells, and counts what is missing', async ({ page }) => {
  const table = grid(page);
  const names = table.locator('tbody td:first-child');
  await expect(section(page).getByText('5 rader')).toBeVisible();
  const phoneHeader = table.getByRole('columnheader', { name: /Telefon/ });
  await expect(phoneHeader).toContainText('2 mangler');

  // Age, youngest first; the one without a year last both ways
  await table.getByRole('button', { name: 'Alder', exact: true }).click();
  await expect(names).toHaveText([
    'Jonas Berg',
    'Emil Strand',
    'Ella Nordby',
    'Sofie Dahl',
    'Ingrid Lie'
  ]);
  await table.getByRole('button', { name: 'Alder', exact: true }).click();
  await expect(names.first()).toHaveText('Ella Nordby');
  await expect(names.last()).toHaveText('Ingrid Lie');
  await table.getByRole('button', { name: 'Alder', exact: true }).click();
  await expect(names.first()).toHaveText('Ella Nordby');

  // «2 mangler» shows those without a phone
  await phoneHeader.getByRole('button', { name: '2 mangler' }).click();
  await expect(names).toHaveText(['Jonas Berg', 'Sofie Dahl']);
  await expect(section(page).getByText('2 av 5')).toBeVisible();
  await section(page).getByRole('button', { name: 'Tøm: Telefon: (Tom)' }).click();
  await expect(names).toHaveCount(5);

  // The check list in the header, counted among the rows the other filters let through
  await table.getByRole('button', { name: 'Filtrer Sted' }).click();
  const box = page.getByRole('dialog', { name: 'Filtrer Sted' });
  await expect(box.locator('label')).toHaveText([
    /\(Alle\)/,
    /\(Tom\)\s*1/,
    /Malvik\s*1/,
    /Oppdal\s*1/,
    /Trondheim\s*2/
  ]);
  await box.getByRole('checkbox', { name: /Trondheim/ }).uncheck();
  await expect(names).toHaveText(['Jonas Berg', 'Ingrid Lie', 'Emil Strand']);
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  await section(page).getByRole('button', { name: 'Nullstill' }).click();
  await expect(names).toHaveCount(5);
});

test('fills in cells from the keyboard, and says why a cell is locked', async ({ page }) => {
  const table = grid(page);
  await section(page).getByRole('button', { name: 'Rediger i tabellen' }).click();
  await expect(section(page).getByText(/Enter og Tab lagrer/)).toBeVisible();

  // A click opens the cell; Enter saves and moves down
  await cellOf(page, 'Jonas Berg', 'Telefon').click();
  const input = table.getByRole('textbox', { name: 'Telefon' });
  await input.fill('977 77 777');
  await input.press('Enter');
  await expect(cellOf(page, 'Jonas Berg', 'Telefon')).toHaveText('977 77 777');
  await expect(cellOf(page, 'Ingrid Lie', 'Telefon')).toBeFocused();

  // Typing starts on a cell; Tab saves and moves right
  await page.keyboard.press('ArrowDown');
  await expect(cellOf(page, 'Sofie Dahl', 'Telefon')).toBeFocused();
  await page.keyboard.type('988 88 888');
  await page.keyboard.press('Tab');
  await expect(cellOf(page, 'Sofie Dahl', 'Telefon')).toHaveText('988 88 888');
  await expect(cellOf(page, 'Sofie Dahl', 'Foresatte · telefon')).toBeFocused();

  // A parent's number in the same row; Escape leaves it as it was
  await page.keyboard.press('Enter');
  await table.getByRole('textbox', { name: 'Foresatte · telefon, Line' }).fill('123');
  await page.keyboard.press('Escape');
  await expect(cellOf(page, 'Sofie Dahl', 'Foresatte · telefon')).toHaveText('Line: –');
  await page.keyboard.press('F2');
  await table.getByRole('textbox', { name: 'Foresatte · telefon, Line' }).fill('944 00 000');
  await page.keyboard.press('Enter');
  await expect(cellOf(page, 'Sofie Dahl', 'Foresatte · telefon')).toHaveText('Line: 944 00 000');

  // Grey cells say why
  await expect(cellOf(page, 'Ingrid Lie', 'Foresatte · telefon')).toHaveAttribute(
    'title',
    'Ingen foresatte registrert'
  );
  await expect(cellOf(page, 'Ella Nordby', 'Alder')).toHaveAttribute(
    'title',
    'Regnes ut fra fødselsåret'
  );
  await cellOf(page, 'Ella Nordby', 'Alder').click();
  await expect(table.getByRole('textbox')).toHaveCount(0);

  // A value that cannot be saved keeps the cell open with the reason
  await section(page).getByRole('button', { name: 'Kolonner' }).click();
  await page
    .getByRole('dialog', { name: 'Kolonner' })
    .getByRole('button', { name: 'Fødselsår' })
    .click();
  await page.keyboard.press('Escape');
  await cellOf(page, 'Ingrid Lie', 'Fødselsår').click();
  await table.getByRole('textbox', { name: 'Fødselsår' }).fill('snart');
  await page.keyboard.press('Enter');
  await expect(table.getByText('Skriv et årstall, f.eks. 2012')).toBeVisible();
  await table.getByRole('textbox', { name: 'Fødselsår' }).fill('2014');
  await page.keyboard.press('Enter');
  await expect(cellOf(page, 'Ingrid Lie', 'Fødselsår')).toHaveText('2014');
  await expect(cellOf(page, 'Ingrid Lie', 'Alder')).toHaveText('12');
});

test('chooses, orders and hides columns', async ({ page }) => {
  const headers = grid(page).locator('thead th .sort');
  await expect(headers).toHaveText(['Navn', 'Alder', 'Telefon', 'Foresatte · telefon', 'Sted']);
  await section(page).getByRole('button', { name: 'Kolonner' }).click();
  const chooser = page.getByRole('dialog', { name: 'Kolonner' });
  await chooser.getByRole('button', { name: 'Skjul Alder' }).click();
  await chooser.getByRole('button', { name: 'Flytt Sted' }).focus();
  await page.keyboard.press('ArrowUp');
  await expect(headers).toHaveText(['Navn', 'Telefon', 'Sted', 'Foresatte · telefon']);
  await chooser.getByRole('button', { name: 'Alder', exact: true }).click();
  await expect(headers).toHaveText(['Navn', 'Telefon', 'Sted', 'Foresatte · telefon', 'Alder']);
});

test('one card per row on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await section(page).scrollIntoViewIfNeeded();
  await expect(grid(page).locator('thead')).toBeHidden();
  const ella = grid(page).locator('tbody tr').first();
  await expect(ella.locator('td[data-label="Telefon"]')).toHaveText('911 11 111');
  const box = await ella.boundingBox();
  expect(box?.width ?? 0).toBeLessThan(390);
});
