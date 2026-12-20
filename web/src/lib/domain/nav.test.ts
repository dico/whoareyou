import { describe, expect, it } from 'vitest';
import { ADD_ACTIONS, NAV, inBottomBar, isCurrent, isPublicPath, v2Href, v2Path } from './nav.ts';

const item = (path: string) => {
  const found = NAV.find((n) => n.path === path);
  if (!found) throw new Error(`no nav item ${path}`);
  return found;
};

describe('isCurrent', () => {
  it('matches Hjem only on the root', () => {
    expect(isCurrent(item('/'), '/')).toBe(true);
    expect(isCurrent(item('/'), '/contacts')).toBe(false);
  });

  it('matches sub-pages of a section', () => {
    expect(isCurrent(item('/contacts'), '/contacts/0b5e')).toBe(true);
    expect(isCurrent(item('/gifts'), '/gifts/planning')).toBe(true);
  });

  it('does not match a section that only shares a prefix', () => {
    expect(isCurrent(item('/map'), '/mapping')).toBe(false);
  });
});

describe('the bottom bar', () => {
  const bar = (day: string) =>
    NAV.filter((item) => inBottomBar(item, new Date(`${day}T12:00:00`))).map((item) => item.path);

  it('has Minner for most of the year', () => {
    expect(bar('2026-06-15')).toEqual(['/', '/contacts', '/memories']);
    expect(bar('2026-10-31')).toEqual(['/', '/contacts', '/memories']);
    expect(bar('2027-01-01')).toEqual(['/', '/contacts', '/memories']);
  });

  it('has Gaver instead of Minner in November and December', () => {
    expect(bar('2026-11-01')).toEqual(['/', '/contacts', '/gifts']);
    expect(bar('2026-12-31')).toEqual(['/', '/contacts', '/gifts']);
  });
});

describe('v2Href', () => {
  it('keeps the query after the path, at the root (no /v2 any more)', () => {
    expect(v2Href('/?compose=post')).toBe('/?compose=post');
    expect(v2Href('/contacts')).toBe('/contacts');
    expect(v2Path('/contacts/0b5e')).toBe('/contacts/0b5e');
  });

  it('opens the composer from the + sheet for posts and photos', () => {
    const post = ADD_ACTIONS.find((a) => a.label === 'shell.add.post');
    expect(post).toMatchObject({ v2: '/?compose=post' });
  });

  it('opens the gift sheet on Planlegging from the + sheet', () => {
    const gift = ADD_ACTIONS.find((a) => a.label === 'shell.add.gift');
    expect(gift).toMatchObject({ v2: '/gifts?add=gift' });
  });

  it('opens a person, a reminder and a life event where you are, none in v1', () => {
    expect(ADD_ACTIONS.filter((a) => 'sheet' in a).map((a) => 'sheet' in a && a.sheet)).toEqual([
      'person',
      'reminder',
      'event'
    ]);
    expect(ADD_ACTIONS.every((a) => 'v2' in a || 'sheet' in a)).toBe(true);
  });
});

describe('isPublicPath', () => {
  it('is a shared wishlist, the TV screen or the family portal, and nothing else', () => {
    expect(isPublicPath('/w/ab12')).toBe(true);
    expect(isPublicPath('/signage/abc123')).toBe(true);
    expect(isPublicPath('/portal')).toBe(true);
    expect(isPublicPath('/portal/login')).toBe(true);
    expect(isPublicPath('/portals')).toBe(false);
    expect(isPublicPath('/settings/portal')).toBe(false);
    expect(isPublicPath('/settings/signage')).toBe(false);
    expect(isPublicPath('/w')).toBe(false);
    expect(isPublicPath('/gifts/wishlists')).toBe(false);
    expect(isPublicPath('/')).toBe(false);
  });
});
