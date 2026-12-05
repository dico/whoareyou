// Who hears about new posts and comments, by source (events/subscribers/notifications.ts).
// The API tests in test/api/post-notifications.test.ts show each rule end to end.
import { describe, expect, it } from 'vitest';
import { RULES } from '../../src/events/subscribers/notifications.ts';

describe('notification rules for posts and comments', () => {
  it('the app, API tokens and the portal notify; import and timed jobs do not', () => {
    expect(Object.entries(RULES).map(([source, r]) => [source, r.notify])).toEqual([
      ['ui', true],
      ['api-token', true],
      ['portal', true],
      ['import', false],
      ['system', false]
    ]);
  });

  it('posts from the portal count as from a guest, and guests do not get them by digest', () => {
    expect(RULES.portal).toEqual({ notify: true, fromGuest: true, guestDigest: false });
    expect(RULES.ui.fromGuest).toBe(false);
    expect(RULES.ui.guestDigest).toBe(true);
  });
});
