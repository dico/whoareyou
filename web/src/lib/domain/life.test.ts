import { describe, expect, it } from 'vitest';
import { activeReminders, lifeEventTitle, placeMilestones, reminderWhen } from './life.ts';

describe('life events among the posts', () => {
  const m = (date: string) => ({ date });
  const posts = ['2026-12-04T15:00:00.000Z', '2026-06-01T10:00:00.000Z'];

  it('puts each above the first post that is older, the same day first', () => {
    const placed = placeMilestones(
      posts,
      [m('2026-12-04'), m('2026-08-01'), m('2027-01-01')],
      true
    );
    expect(placed.before).toEqual([[m('2027-01-01'), m('2026-12-04')], [m('2026-08-01')]]);
    expect(placed.after).toEqual([]);
  });

  it('shows those older than every post only when the timeline is all there', () => {
    expect(placeMilestones(posts, [m('2020-05-01')], false).after).toEqual([]);
    expect(placeMilestones(posts, [m('2020-05-01')], true).after).toEqual([m('2020-05-01')]);
    // No posts at all: all of them, newest first.
    expect(placeMilestones([], [m('2020-05-01'), m('2024-01-01')], true).after).toEqual([
      m('2024-01-01'),
      m('2020-05-01')
    ]);
  });

  it('says what happened and with whom', () => {
    expect(lifeEventTitle({ type: 'new_job', people: [] })).toBe('Ny jobb');
    const mia = { uuid: 'm', first_name: 'Mia', last_name: null };
    const jakob = { uuid: 'j', first_name: 'Jakob', last_name: null };
    expect(lifeEventTitle({ type: 'moved', people: [mia, jakob] })).toBe(
      'Flyttet sammen med Mia og Jakob'
    );
    expect(lifeEventTitle({ type: 'Konfirmert', people: [] })).toBe('Konfirmert');
  });
});

describe('reminders on the page', () => {
  const r = (id: number, next_date: string) => ({ id, title: 'R', next_date, is_recurring: false });

  it('shows those due within a week and those overdue by a month at most', () => {
    const all = [
      r(1, '2026-10-01'),
      r(2, '2026-11-20'),
      r(3, '2026-12-05'),
      r(4, '2026-12-12'),
      r(5, '2026-12-13')
    ];
    expect(activeReminders(all, '2026-12-05').map((x) => x.id)).toEqual([2, 3, 4]);
  });

  it('says when', () => {
    expect(reminderWhen('2026-12-05', '2026-12-05')).toBe('i dag');
    expect(reminderWhen('2026-12-06', '2026-12-05')).toBe('i morgen');
    expect(reminderWhen('2026-12-09', '2026-12-05')).toBe('om 4 dager');
    expect(reminderWhen('2026-12-01', '2026-12-05')).toBe('for 4 dager siden');
  });
});
