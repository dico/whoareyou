// Who gets a notification of which type, decided from the user's own rules
// (docs/conventions.md, One place per thing). Pure: service.ts loads the rule, the per-person
// override and whether the person is close, and this decides. Unit tested in
// test/unit/notification-rules.test.ts.
//
// Three layers, as in v1:
//   1. A per-person override (`always` / `never`) wins.
//   2. Otherwise the type's rule (`scope`) for this user.
//   3. Some scopes look at more: «Nære» asks closeness.ts, the post scopes
//      look at who wrote the post.

/** Each type, its scopes and the default for users who never changed it. */
export const NOTIFICATION_TYPES = {
  // Birthdays and anniversaries default to the people close to you, so nobody
  // is pinged about every colleague and neighbour the family has added.
  birthday: { scopes: ['none', 'favorites', 'all'], defaultScope: 'favorites' },
  anniversary: { scopes: ['none', 'favorites', 'all'], defaultScope: 'favorites' },
  reminder: { scopes: ['none', 'all'], defaultScope: 'all' },
  memory: { scopes: ['none', 'all'], defaultScope: 'all' },
  family_post: { scopes: ['none', 'family', 'guests', 'both'], defaultScope: 'both' },
  family_comment: { scopes: ['none', 'my_posts', 'all_posts'], defaultScope: 'all_posts' }
} as const satisfies Record<string, { scopes: readonly string[]; defaultScope: string }>;

export type NotificationType = keyof typeof NOTIFICATION_TYPES;

/**
 * The scope that means «Nære»: family and the people and groups you follow
 * (domain/contacts/closeness.ts). Stored as 'favorites', v1's name, so no data
 * changes; v1's favourite is v2's «Følg», which is part of it.
 */
export const CLOSE_SCOPE = 'favorites';

export type Pref = {
  readonly scope: string;
  readonly deliver_app: boolean;
  readonly deliver_email: boolean;
  readonly deliver_push: boolean;
};

export type Override = 'always' | 'never';

export function isNotificationType(type: string): type is NotificationType {
  return Object.hasOwn(NOTIFICATION_TYPES, type);
}

export function isValidScope(type: string, scope: string): boolean {
  return isNotificationType(type) && (NOTIFICATION_TYPES[type].scopes as readonly string[]).includes(scope);
}

/** The rule for a user who never changed it: in the app and as push, not by e-mail. */
export function defaultPref(type: string): Pref {
  return {
    scope: isNotificationType(type) ? NOTIFICATION_TYPES[type].defaultScope : 'all',
    deliver_app: true,
    deliver_email: false,
    deliver_push: true
  };
}

export type Facts = {
  /** The user who would get it. */
  readonly userId: number;
  readonly pref: Pref;
  /** The user's override for the person it is about, if any. */
  readonly override: Override | null;
  /** Whether it is about someone (a contact id was given). */
  readonly aboutSomeone: boolean;
  /** Whether that person is close to the user. Only needed for the «Nære» scope. */
  readonly close: boolean;
  readonly authorUserId: number | null;
  readonly authorIsGuest: boolean;
  readonly postAuthorUserId: number | null;
};

export type Channels = {
  readonly deliver_app: boolean;
  readonly deliver_email: boolean;
  readonly deliver_push: boolean;
};

export type Decision = ({ readonly fire: true } & Channels) | { readonly fire: false; readonly reason: string };

/** Whether `decide` will look at `close`, so the service only works it out when it matters. */
export function needsCloseness(pref: Pref, override: Override | null, aboutSomeone: boolean): boolean {
  return pref.scope === CLOSE_SCOPE && override === null && aboutSomeone;
}

export function decide(f: Facts): Decision {
  const channels: Channels = {
    deliver_app: f.pref.deliver_app,
    deliver_email: f.pref.deliver_email,
    deliver_push: f.pref.deliver_push
  };
  // 1. A per-person override wins (v1 order: before the self check).
  if (f.override === 'never') return { fire: false, reason: 'override_never' };
  if (f.override === 'always') return { fire: true, ...channels };

  // 2. The type's rule.
  const { scope } = f.pref;
  if (scope === 'none') return { fire: false, reason: 'scope_none' };

  // 3. What the scope looks at.
  if (scope === CLOSE_SCOPE) {
    if (!f.aboutSomeone) return { fire: false, reason: 'no_contact_for_close' };
    if (!f.close) return { fire: false, reason: 'not_close' };
  }
  if (scope === 'family' && f.authorIsGuest) return { fire: false, reason: 'scope_family_only' };
  if (scope === 'guests' && !f.authorIsGuest) return { fire: false, reason: 'scope_guests_only' };
  if (scope === 'my_posts' && f.postAuthorUserId !== null && f.postAuthorUserId !== f.userId) {
    return { fire: false, reason: 'scope_my_posts_only' };
  }

  // Never about the user's own actions.
  if (f.authorUserId !== null && f.authorUserId === f.userId) return { fire: false, reason: 'self_action' };

  return { fire: true, ...channels };
}
