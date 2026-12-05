import { describe, expect, it } from 'vitest';
import { describeNotification, groupByDay, notificationTarget } from './notifications.ts';

const n = (type: string, title: string, body: string | null = null) => ({ type, title, body });

describe('describeNotification', () => {
  it('puts each type into words', () => {
    expect(describeNotification(n('birthday', 'Ola Nordby', 'u1')).text).toBe(
      'Gratulér Ola Nordby med dagen!'
    );
    expect(describeNotification(n('anniversary', 'Ola', 'u1|married|12')).text).toBe(
      'Ola har bryllupsdag – 12 år'
    );
    expect(describeNotification(n('anniversary', 'Ola', 'u1|Seiltur|1')).text).toBe(
      'Ola: Seiltur for 1 år siden'
    );
    expect(describeNotification(n('memory', '5', '3|/uploads/t.webp|p1'))).toMatchObject({
      text: '3 minner fra 5 år siden',
      thumb: '/uploads/t.webp'
    });
    expect(describeNotification(n('family_post', 'Kari', 'p1||Første snøen')).text).toBe(
      'Kari: Første snøen'
    );
    expect(describeNotification(n('family_post', 'Kari', 'p1||')).text).toBe(
      'Kari la ut et innlegg'
    );
    expect(describeNotification(n('family_comment', 'Kari', 'p1|Så fint!')).text).toBe(
      'Kari kommenterte: Så fint!'
    );
    expect(describeNotification(n('reminder', 'Ring tannlegen', '')).text).toBe('Ring tannlegen');
  });

  it('has no picture when the post has none', () => {
    expect(describeNotification(n('family_post', 'Kari', 'p1||Hei')).thumb).toBeNull();
  });
});

describe('notificationTarget', () => {
  it('splits the path from the query', () => {
    expect(notificationTarget('/contacts/u1?post=p1')).toEqual({
      path: '/contacts/u1',
      search: '?post=p1'
    });
    expect(notificationTarget('/memories')).toEqual({ path: '/memories', search: '' });
  });

  it('leads nowhere outside the app', () => {
    expect(notificationTarget('https://example.com/x')).toBeNull();
    expect(notificationTarget('//example.com/x')).toBeNull();
    expect(notificationTarget(null)).toBeNull();
  });
});

describe('groupByDay', () => {
  it('groups by local day, newest first, and leaves out empty groups', () => {
    const now = new Date('2026-12-05T12:00:00+01:00');
    const items = [
      { id: 1, created_at: '2026-12-05T08:00:00+01:00' },
      { id: 2, created_at: '2026-12-03T08:00:00+01:00' },
      { id: 3, created_at: '2026-12-05T02:30:00+01:00' }
    ];
    expect(groupByDay(items, now)).toEqual([
      { day: 'today', items: [items[0], items[2]] },
      { day: 'earlier', items: [items[1]] }
    ]);
  });
});
