// An occasion's gifts as rows, for «Last ned CSV» and «Skriv ut» in the occasion's ⋯
// (GiftPlanner, GiftPrint). One row per gift: what the family gives (Gitt), with a row for a
// recipient who has nothing yet, and what it got (Fått). The date is the occasion's: a gift
// that came early or late still belongs to it. What the server leaves out for the caller (the
// surprises for them) is not here either; gifts for the household that are blurred on the
// screen (Secret) stay hidden as «Skjult gave» until they are shown with «Vis».
import type { GiftPlanning, PlanRecipient } from '#contracts';
import { t } from '#lib/i18n/i18n.svelte.ts';
import { toCsv } from '#lib/ui/data-table.ts';
import { formatLongDate } from '#lib/ui/format.ts';
import { giftTitle, giverLabel, membersName, recipientName } from './gift-plan.ts';
import { statusLabel } from './gifts.ts';

export type ExportRow = {
  direction: 'given' | 'received';
  to: string;
  from: string;
  gift: string;
  status: string;
  /** Kroner, as a number for the CSV and formatted for print. */
  price: number | null;
  /** Hidden on the screen: the gift is written as «Skjult gave». */
  secret: boolean;
};

/**
 * The rows. `veiled(r)`: the recipient's gifts are blurred now (Secret, not shown with «Vis»).
 */
export function exportRows(plan: GiftPlanning, veiled: (r: PlanRecipient) => boolean): ExportRow[] {
  const occasion = plan.occasion?.uuid;
  const rows: ExportRow[] = [];
  for (const r of plan.recipients) {
    const to = recipientName(r);
    const secret = Boolean(r.hidden_from) && veiled(r);
    const gifts = r.gifts.filter((g) => g.event_uuid === occasion);
    if (!gifts.length) {
      rows.push({
        direction: 'given',
        to,
        from: '',
        gift: '',
        status: '',
        price: null,
        secret: false
      });
      continue;
    }
    for (const g of gifts) {
      rows.push({
        direction: 'given',
        to,
        from: membersName(g.givers),
        gift: secret ? t('gifts.export.hidden') : giftTitle(g),
        status: statusLabel(g.status),
        price: secret || g.price === null ? null : Number(g.price),
        secret
      });
    }
  }
  for (const g of plan.received) {
    rows.push({
      direction: 'received',
      to: membersName(g.recipients),
      from: giverLabel(g),
      gift: giftTitle(g),
      status: '',
      price: g.price === null ? null : Number(g.price),
      secret: false
    });
  }
  return rows;
}

/** The occasion's day as the export writes it, or empty. */
export function exportDate(plan: GiftPlanning): string {
  return plan.occasion?.date ? formatLongDate(new Date(`${plan.occasion.date}T12:00:00`)) : '';
}

/** CSV that Excel opens right in Norwegian (semicolons, a byte order mark). */
export function exportCsv(plan: GiftPlanning, rows: readonly ExportRow[]): string {
  const name = plan.occasion?.name ?? '';
  const date = plan.occasion?.date ?? '';
  return toCsv(
    [
      t('gifts.export.occasion'),
      t('gifts.export.date'),
      t('gifts.export.direction'),
      t('gifts.export.to'),
      t('gifts.export.from'),
      t('gifts.export.gift'),
      t('gifts.export.status'),
      t('gifts.export.price')
    ],
    rows.map((r) => [
      name,
      date,
      r.direction === 'given' ? t('gifts.planner.given') : t('gifts.planner.received'),
      r.to,
      r.from,
      r.gift,
      r.status,
      r.price === null ? '' : String(r.price)
    ])
  );
}

/** Saves the CSV as «Jul 2026.csv». */
export function downloadCsv(fileName: string, csv: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = `${fileName.replace(/[\\/:*?"<>|]+/g, '-')}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
