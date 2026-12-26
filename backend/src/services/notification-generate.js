import { db } from '../db.js';
import { tryCreateNotification } from '../utils/notification-prefs.js';
import { sendDigestsForTenant } from './notification-email.js';

/**
 * Who hears about a person: the household when the person is shared, only whoever added
 * them when private, and nobody when sensitive (a notification shows on a locked phone,
 * where sensitive mode means nothing). Nobody in the bin either.
 */
function audienceOf(users, person) {
  if (person.is_sensitive || person.deleted_at) return [];
  if (person.visibility === 'shared' || person.visibility === 'family') return users;
  return users.filter((u) => u.id === person.created_by);
}

/**
 * Generate date-driven notifications for all active users in a tenant:
 * birthdays, custom reminders, life-event anniversaries, and memory milestones.
 * Also kicks off the hourly-throttled email digest.
 *
 * Safe to call multiple times per day — each notification type has an
 * idempotency check (existing row for today).
 *
 * @param {number} tenantId
 * @returns {Promise<number>} number of new notifications created
 */
export async function generateNotificationsForTenant(tenantId) {
  const today = new Date();
  const todayStr = today.toISOString().split('T')[0];
  const todayMonth = today.getMonth();
  const todayDay = today.getDate();

  const users = await db('users')
    .where({ tenant_id: tenantId, is_active: true })
    .select('id');

  if (!users.length) return 0;

  let generated = 0;

  // 1. Birthday reminders
  const contacts = await db('contacts')
    .where({ tenant_id: tenantId })
    .whereNull('deleted_at')
    .whereNotNull('birth_day')
    .whereNotNull('birth_month')
    .whereNull('deceased_date') // no "Gratulér med dagen" for people who have passed away
    .select('id', 'uuid', 'first_name', 'last_name', 'birth_day', 'birth_month', 'birth_year',
      'visibility', 'is_sensitive', 'created_by');

  for (const contact of contacts) {
    if ((contact.birth_month - 1) === todayMonth && contact.birth_day === todayDay) {
      // "uuid|age" when the birth year is known ("Gratulér Veronica med 35-årsdagen!"),
      // else just the uuid. The LIKE below finds both.
      const age = contact.birth_year ? today.getFullYear() - contact.birth_year : 0;
      const body = age > 0 ? `${contact.uuid}|${age}` : `${contact.uuid}`;
      for (const user of audienceOf(users, contact)) {
        const existing = await db('notifications')
          .where({ user_id: user.id, tenant_id: tenantId, type: 'birthday' })
          .where('created_at', '>=', todayStr)
          .whereRaw('body LIKE ?', [`%${contact.uuid}%`])
          .first();
        if (existing) continue;
        const id = await tryCreateNotification(user.id, tenantId, 'birthday', {
          title: `${contact.first_name} ${contact.last_name || ''}`.trim(),
          body,
          link: `/contacts/${contact.uuid}`,
        }, { contactId: contact.id });
        if (id) generated++;
      }
    }
  }

  // 2. Custom reminders due today
  const dueReminders = await db('reminders')
    .where({ 'reminders.tenant_id': tenantId, 'reminders.is_completed': false })
    .where(function () {
      this.where(function () {
        this.where('is_recurring', false).where('reminder_date', todayStr);
      }).orWhere(function () {
        this.where('is_recurring', true)
          .whereRaw('MONTH(reminder_date) = ?', [todayMonth + 1])
          .whereRaw('DAY(reminder_date) = ?', [todayDay])
          .where(function () {
            // Done for this year only: ticked off for this year's occurrence
            this.whereNull('completed_year').orWhere('completed_year', '!=', Number(todayStr.slice(0, 4)));
          });
      });
    })
    .leftJoin('contacts', 'reminders.contact_id', 'contacts.id')
    .select(
      'reminders.*', 'contacts.uuid as contact_uuid', 'contacts.visibility as contact_visibility',
      'contacts.is_sensitive as contact_is_sensitive', 'contacts.created_by as contact_created_by',
      'contacts.deleted_at as contact_deleted_at'
    );

  for (const rem of dueReminders) {
    const reminderTitle = rem.title;
    const audience = rem.contact_id
      ? audienceOf(users, {
          visibility: rem.contact_visibility,
          is_sensitive: rem.contact_is_sensitive,
          created_by: rem.contact_created_by,
          deleted_at: rem.contact_deleted_at,
        })
      : users;
    for (const user of audience) {
      const existing = await db('notifications')
        .where({ user_id: user.id, tenant_id: tenantId, type: 'reminder' })
        .where('created_at', '>=', todayStr)
        .whereRaw('title = ?', [reminderTitle])
        .first();
      if (existing) continue;
      const id = await tryCreateNotification(user.id, tenantId, 'reminder', {
        title: reminderTitle,
        body: rem.contact_uuid || '',
        link: rem.contact_uuid ? `/contacts/${rem.contact_uuid}` : '/',
      }, { contactId: rem.contact_id || null });
      if (id) generated++;
    }
  }

  // 3. Life event anniversaries (remind_annually = true, month+day match)
  const anniversaries = await db('life_events')
    .join('life_event_types', 'life_events.event_type_id', 'life_event_types.id')
    .join('contacts', 'life_events.contact_id', 'contacts.id')
    .where({ 'life_events.tenant_id': tenantId, 'life_events.remind_annually': true })
    .whereRaw('MONTH(life_events.event_date) = ?', [todayMonth + 1])
    .whereRaw('DAY(life_events.event_date) = ?', [todayDay])
    .whereNull('contacts.deleted_at')
    .select(
      'life_events.id', 'life_events.event_date',
      'life_event_types.name as event_type',
      'contacts.id as contact_id', 'contacts.uuid as contact_uuid', 'contacts.first_name', 'contacts.last_name',
      'contacts.visibility', 'contacts.is_sensitive', 'contacts.created_by'
    );

  for (const ann of anniversaries) {
    const years = today.getFullYear() - new Date(ann.event_date).getFullYear();
    if (years < 1) continue; // happened this year — nothing to commemorate yet
    for (const user of audienceOf(users, ann)) {
      const existing = await db('notifications')
        .where({ user_id: user.id, tenant_id: tenantId, type: 'anniversary' })
        .where('created_at', '>=', todayStr)
        .whereRaw('body LIKE ?', [`%${ann.contact_uuid}%`])
        .first();
      if (existing) continue;
      const id = await tryCreateNotification(user.id, tenantId, 'anniversary', {
        title: `${ann.first_name} ${ann.last_name || ''}`.trim(),
        body: `${ann.contact_uuid}|${ann.event_type}|${years}`,
        link: `/contacts/${ann.contact_uuid}`,
      }, { contactId: ann.contact_id });
      if (id) generated++;
    }
  }

  // 4. Memory notifications — posts from the same MM-DD in previous years.
  //    Only fires on milestone anniversaries to avoid yearly noise.
  //    Excludes sensitive posts and sensitive contacts.
  const MEMORY_MILESTONES = new Set([1, 5, 10, 15, 20, 25, 30, 40, 50]);

  const memoryPosts = await db('posts')
    .where('posts.tenant_id', tenantId)
    .whereNull('posts.deleted_at')
    .whereIn('posts.visibility', ['shared', 'family'])
    .where('posts.is_sensitive', false)
    .whereRaw('MONTH(posts.post_date) = ?', [todayMonth + 1])
    .whereRaw('DAY(posts.post_date) = ?', [todayDay])
    .whereRaw('YEAR(posts.post_date) < ?', [today.getFullYear()])
    .whereNotExists(
      db('contacts')
        .whereRaw('contacts.id = posts.contact_id')
        .where('contacts.is_sensitive', true)
    )
    .whereNotExists(
      db('post_contacts')
        .join('contacts', 'post_contacts.contact_id', 'contacts.id')
        .whereRaw('post_contacts.post_id = posts.id')
        .where('contacts.is_sensitive', true)
    )
    .select('posts.id', 'posts.uuid', 'posts.post_date', 'posts.body')
    .orderBy('posts.post_date', 'asc');

  const milestonePosts = memoryPosts.filter(p => {
    const years = today.getFullYear() - new Date(p.post_date).getFullYear();
    return MEMORY_MILESTONES.has(years);
  });

  if (milestonePosts.length) {
    const postIds = milestonePosts.map(p => p.id);
    const media = await db('post_media')
      .whereIn('post_id', postIds)
      .where('file_type', 'like', 'image/%')
      .select('post_id', 'thumbnail_path')
      .orderBy('sort_order');
    const thumbByPost = new Map();
    for (const m of media) if (!thumbByPost.has(m.post_id)) thumbByPost.set(m.post_id, m.thumbnail_path);

    const pickedPost = milestonePosts.find(p => thumbByPost.has(p.id)) || milestonePosts[0];
    const pickedThumb = thumbByPost.get(pickedPost.id) || '';
    const years = today.getFullYear() - new Date(pickedPost.post_date).getFullYear();
    const totalCount = milestonePosts.length;

    for (const user of users) {
      const existing = await db('notifications')
        .where({ user_id: user.id, tenant_id: tenantId, type: 'memory' })
        .where('created_at', '>=', todayStr)
        .first();
      if (existing) continue;
      const id = await tryCreateNotification(user.id, tenantId, 'memory', {
        title: String(years),
        body: `${totalCount}|${pickedThumb}|${pickedPost.uuid}`,
        link: '/memories',
      });
      if (id) generated++;
    }
  }

  sendDigestsForTenant(tenantId).catch(() => {});
  return generated;
}
