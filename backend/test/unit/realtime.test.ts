import { afterEach, describe, expect, it } from 'vitest';
import type { RealtimeMessage } from '../../src/contracts.ts';
import { eventFor, publish } from '../../src/events/bus.ts';
import {
  addConnection,
  connectionCount,
  keysFor,
  subscribeRealtime
} from '../../src/events/subscribers/realtime.ts';
import { areaOf } from '../../src/events/v1-bridge.ts';
import { systemCtx } from '../../src/platform/ctx.ts';

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const fn of cleanup.splice(0)) fn();
});

function listen(tenantId: number) {
  const got: RealtimeMessage[] = [];
  cleanup.push(addConnection(tenantId, (m) => got.push(m)));
  return got;
}

describe('realtime subscriber', () => {
  it('sends the type and query keys to connections in the same tenant only', async () => {
    cleanup.push(subscribeRealtime());
    const family = listen(1);
    const otherDevice = listen(1);
    const stranger = listen(2);

    await publish(eventFor(systemCtx(1), 'v1.changed', { area: 'contacts' }));

    const expected = [{ type: 'v1.changed', keys: [['contacts']] }];
    expect(family).toEqual(expected);
    expect(otherDevice).toEqual(expected);
    expect(stranger).toEqual([]);
  });

  it('says which browser tab made the change, so that tab can skip its own echo', async () => {
    cleanup.push(subscribeRealtime());
    const family = listen(1);

    await publish(eventFor({ ...systemCtx(1), tab: 'tab-1' }, 'contact.updated', { uuid: 'u' }));

    expect(family).toEqual([{ type: 'contact.updated', keys: [['contacts']], tab: 'tab-1' }]);
  });

  it('also refreshes screens that show data from the changed area', () => {
    const keys = (area: string) => keysFor(eventFor(systemCtx(1), 'v1.changed', { area }));
    expect(keys('relationships')).toEqual([['relationships'], ['contacts']]);
    expect(keys('posts')).toEqual([['posts'], ['contacts']]);
    expect(keys('gifts')).toEqual([['gifts'], ['contacts', 'upcoming']]);
    expect(keys('life-events')).toEqual([['life-events'], ['contacts', 'upcoming']]);
    expect(keys('reminders')).toEqual([['reminders']]);
  });

  it('refreshes people for the events from domain/contacts, relationships and addresses', () => {
    const ctx = systemCtx(1);
    expect(keysFor(eventFor(ctx, 'contact.updated', { uuid: 'u' }))).toEqual([['contacts']]);
    expect(keysFor(eventFor(ctx, 'relationship.changed', { uuids: ['a', 'b'] }))).toEqual([
      ['contacts'],
      ['relationships']
    ]);
    expect(keysFor(eventFor(ctx, 'address.changed', { addressId: 1, uuids: ['a'] }))).toEqual([
      ['contacts'],
      ['addresses']
    ]);
  });

  it('sends notification and account changes to that user only', async () => {
    cleanup.push(subscribeRealtime());
    const mine: RealtimeMessage[] = [];
    const myOtherDevice: RealtimeMessage[] = [];
    const someoneElse: RealtimeMessage[] = [];
    cleanup.push(addConnection(1, (m) => mine.push(m), 7));
    cleanup.push(addConnection(1, (m) => myOtherDevice.push(m), 7));
    cleanup.push(addConnection(1, (m) => someoneElse.push(m), 8));

    await publish(eventFor(systemCtx(1), 'notification.changed', { userId: 7 }));
    await publish(eventFor(systemCtx(1), 'account.changed', { userId: 7 }));

    const expected = [
      { type: 'notification.changed', keys: [['notifications'], ['contacts', 'upcoming']] },
      { type: 'account.changed', keys: [['me'], ['account']] }
    ];
    expect(mine).toEqual(expected);
    expect(myOtherDevice).toEqual(expected);
    expect(someoneElse).toEqual([]);
  });

  it('refreshes the group list and pages, which live under people, for domain/groups', () => {
    expect(keysFor(eventFor(systemCtx(1), 'group.changed', { uuid: 'g' }))).toEqual([
      ['contacts'],
      ['companies']
    ]);
  });

  it('refreshes gifts and people after a changed gift, without saying whose (the surprise rule)', () => {
    const ctx = systemCtx(1);
    expect(keysFor(eventFor(ctx, 'gift.order.changed', { uuids: ['g'], contacts: ['a', 'b'] }))).toEqual([
      ['gifts'],
      ['contacts']
    ]);
    expect(keysFor(eventFor(ctx, 'gift.event.changed', { uuid: 'e' }))).toEqual([['gifts'], ['contacts']]);
    expect(keysFor(eventFor(ctx, 'gift.wishlist.changed', { uuid: 'w', contact: 'a' }))).toEqual([['gifts']]);
  });

  it('refreshes the Infoskjerm screens', () => {
    expect(keysFor(eventFor(systemCtx(1), 'signage.changed', { uuid: 's' }))).toEqual([['signage']]);
  });

  it('forgets a connection when it closes', () => {
    const before = connectionCount();
    const remove = addConnection(3, () => {});
    expect(connectionCount()).toBe(before + 1);
    remove();
    expect(connectionCount()).toBe(before);
  });
});

describe('v1 bridge', () => {
  it('uses the first path segment after /api as the area', () => {
    expect(areaOf('/api/contacts/abc/fields')).toBe('contacts');
    expect(areaOf('/api/life-events?x=1')).toBe('life-events');
    expect(areaOf('/api/gifts/orders/1')).toBe('gifts');
  });

  it('ignores sessions, guests, public links and reports (POST to read)', () => {
    for (const url of [
      '/api/auth/refresh',
      '/api/portal/x',
      '/api/public/wishlists/t',
      '/api/events',
      '/api/reports/contacts',
      // «Hent fra profil» asks who has these links with a POST: an event from it looped
      '/api/contacts/by-links'
    ]) {
      expect(areaOf(url)).toBeNull();
    }
  });

  it('refreshes posts, and people (last mentioned), for the events from domain/posts', () => {
    const ctx = systemCtx(1);
    expect(keysFor(eventFor(ctx, 'post.created', { uuid: 'p' }))).toEqual([['posts'], ['contacts']]);
    expect(keysFor(eventFor(ctx, 'post.updated', { uuid: 'p', audienceChanged: false }))).toEqual([
      ['posts'],
      ['contacts']
    ]);
    expect(keysFor(eventFor(ctx, 'comment.created', { postUuid: 'p', commentId: 1 }))).toEqual([['posts']]);
  });
});
