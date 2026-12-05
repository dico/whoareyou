// Who gets a notification: domain/notifications/rules.ts.
import { describe, expect, it } from 'vitest';
import {
  CLOSE_SCOPE,
  decide,
  defaultPref,
  isValidScope,
  needsCloseness,
  type Facts
} from '../../src/domain/notifications/rules.ts';

const facts = (over: Partial<Facts> = {}): Facts => ({
  userId: 1,
  pref: defaultPref('family_post'),
  override: null,
  aboutSomeone: false,
  close: false,
  authorUserId: null,
  authorIsGuest: false,
  postAuthorUserId: null,
  ...over
});

const withScope = (type: string, scope: string) => ({ ...defaultPref(type), scope });

describe('notification rules', () => {
  it('defaults: «Nære» for birthdays and anniversaries, everything else on; app and push, no e-mail', () => {
    expect(defaultPref('birthday')).toEqual({
      scope: CLOSE_SCOPE,
      deliver_app: true,
      deliver_email: false,
      deliver_push: true
    });
    expect(defaultPref('anniversary').scope).toBe(CLOSE_SCOPE);
    expect(defaultPref('family_post').scope).toBe('both');
    expect(defaultPref('family_comment').scope).toBe('all_posts');
  });

  it('knows which scopes each type allows', () => {
    expect(isValidScope('birthday', 'favorites')).toBe(true);
    expect(isValidScope('reminder', 'favorites')).toBe(false);
    expect(isValidScope('family_post', 'guests')).toBe(true);
    expect(isValidScope('nope', 'all')).toBe(false);
  });

  it('«Nære» asks whether the person is close, and needs a person', () => {
    const pref = withScope('birthday', CLOSE_SCOPE);
    expect(decide(facts({ pref, aboutSomeone: true, close: true }))).toMatchObject({ fire: true });
    expect(decide(facts({ pref, aboutSomeone: true, close: false }))).toEqual({
      fire: false,
      reason: 'not_close'
    });
    expect(decide(facts({ pref, aboutSomeone: false }))).toMatchObject({ fire: false });
  });

  it('only works out closeness when the answer depends on it', () => {
    const close = withScope('birthday', CLOSE_SCOPE);
    expect(needsCloseness(close, null, true)).toBe(true);
    expect(needsCloseness(close, 'always', true)).toBe(false);
    expect(needsCloseness(close, null, false)).toBe(false);
    expect(needsCloseness(withScope('birthday', 'all'), null, true)).toBe(false);
  });

  it('an override wins over the rule', () => {
    const none = withScope('birthday', 'none');
    expect(decide(facts({ pref: none, override: 'always' }))).toMatchObject({ fire: true });
    expect(decide(facts({ pref: withScope('birthday', 'all'), override: 'never' }))).toEqual({
      fire: false,
      reason: 'override_never'
    });
  });

  it('"none" turns a type off', () => {
    expect(decide(facts({ pref: withScope('memory', 'none') }))).toEqual({
      fire: false,
      reason: 'scope_none'
    });
  });

  it('post scopes look at who wrote it', () => {
    const family = withScope('family_post', 'family');
    const guests = withScope('family_post', 'guests');
    expect(decide(facts({ pref: family, authorIsGuest: true })).fire).toBe(false);
    expect(decide(facts({ pref: family, authorUserId: 2 })).fire).toBe(true);
    expect(decide(facts({ pref: guests, authorUserId: 2 })).fire).toBe(false);
    expect(decide(facts({ pref: guests, authorIsGuest: true })).fire).toBe(true);
    const mine = withScope('family_comment', 'my_posts');
    expect(decide(facts({ pref: mine, postAuthorUserId: 2 })).fire).toBe(false);
    expect(decide(facts({ pref: mine, postAuthorUserId: 1 })).fire).toBe(true);
  });

  it('never about your own actions', () => {
    expect(decide(facts({ authorUserId: 1 }))).toEqual({ fire: false, reason: 'self_action' });
  });

  it('passes the channels on', () => {
    const pref = { ...defaultPref('reminder'), deliver_email: true, deliver_push: false };
    expect(decide(facts({ pref }))).toEqual({
      fire: true,
      deliver_app: true,
      deliver_email: true,
      deliver_push: false
    });
  });
});
