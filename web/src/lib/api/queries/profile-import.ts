// «Hent fra profil» (/contacts/import): who has the profile already, and saving what the owner
// ticked. Each row is one write through the routes the person page uses (fields, photos,
// addresses, group memberships, relationships), run in turn by importProfile, which refreshes
// everything once at the end.
import { queryOptions } from '@tanstack/svelte-query';
import {
  ContactCreated,
  GroupCreated,
  ProfileLinkMatches,
  ProfilePhotoUploaded,
  type ContactPatch,
  type GroupSummary,
  type GroupType
} from '#contracts';
import { apiSend } from '../client.ts';
import { remoteImage } from '../media.ts';
import { mutation } from '../mutations.ts';
import type { RelationshipRow } from './relationships.ts';

/**
 * Who has these LinkedIn or Facebook profiles as a contact field, however the link was
 * written: the profile's own and its family's. One answer per link, in order. A read sent as
 * POST.
 */
export const profileLinksQuery = (urls: readonly string[]) =>
  queryOptions({
    queryKey: ['contacts', 'by-links', urls] as const,
    queryFn: () => apiSend('POST', '/contacts/by-links', { urls }, ProfileLinkMatches),
    staleTime: 30_000
  });

/** One thing to save from a profile, on the person's uuid. `label` names it if it fails. */
export type ImportStep = { label: string; run: (uuid: string) => Promise<unknown> };

export type NewName = { first_name: string; last_name: string | null };

/**
 * Makes the person first when they are new, then saves each ticked row in turn. A row that
 * fails does not stop the rest: they come back in `failed`, with the error.
 */
export const importProfile = mutation({
  fn: async (v: {
    person: string | NewName;
    steps: readonly ImportStep[];
  }): Promise<{ uuid: string; failed: { label: string; error: unknown }[] }> => {
    const uuid = typeof v.person === 'string' ? v.person : await createPerson(v.person);
    const failed: { label: string; error: unknown }[] = [];
    for (const step of v.steps) {
      try {
        await step.run(uuid);
      } catch (error) {
        failed.push({ label: step.label, error });
      }
    }
    return { uuid, failed };
  },
  invalidates: () => [['contacts'], ['addresses']],
  silent: true
});

export async function createPerson(name: NewName): Promise<string> {
  return (await apiSend('POST', '/contacts', name, ContactCreated)).contact.uuid;
}

export function updatePerson(uuid: string, values: ContactPatch): Promise<void> {
  return apiSend('PUT', `/contacts/${uuid}`, values);
}

export function addField(
  uuid: string,
  fieldTypeId: number,
  value: string,
  label: string | null = null
): Promise<void> {
  return apiSend('POST', `/contacts/${uuid}/fields`, {
    field_type_id: fieldTypeId,
    value,
    ...(label ? { label } : {})
  });
}

/** A new address where they live (from a phone directory). */
export function addAddress(
  uuid: string,
  values: { street: string; postal_code: string | null; city: string | null }
): Promise<void> {
  return apiSend('POST', '/addresses', { contact_uuid: uuid, ...values });
}

/**
 * The profile's picture, fetched by the server (GET /api/media/remote-image: only public web
 * addresses, only real pictures, at most 10 MB) and uploaded as one of theirs. The first
 * becomes the profile picture by itself; `primary` makes it so when they had one already.
 */
export async function addPhotoFromUrl(uuid: string, url: string, primary: boolean): Promise<void> {
  const form = new FormData();
  form.append('photo', await remoteImage(url));
  const { photo } = await apiSend('POST', `/contacts/${uuid}/photos`, form, ProfilePhotoUploaded);
  if (primary && !photo.is_primary) {
    await apiSend('PUT', `/contacts/${uuid}/photos/${photo.id}/primary`);
  }
}

/**
 * Finds a group by its name (groupKey), the kind asked for first, or makes it; a group made
 * here is found again by the next row (two roles at one company).
 */
export function groupFinder(groups: readonly GroupSummary[], key: (name: string) => string) {
  const made = new Map<string, string>();
  return async (name: string, type: GroupType): Promise<string> => {
    const k = key(name);
    const known = made.get(k);
    if (known) return known;
    const same = groups.filter((g) => key(g.name) === k);
    const found = same.find((g) => g.type === type) ?? same[0];
    const uuid =
      found?.uuid ??
      (await apiSend('POST', '/companies', { name, type }, GroupCreated)).company.uuid;
    made.set(k, uuid);
    return uuid;
  };
}

export type MembershipValues = {
  title: string | null;
  start_date: string | null;
  end_date: string | null;
};

export function addMembership(uuid: string, group: string, values: MembershipValues) {
  return apiSend('POST', `/companies/${group}/employees`, { contact_uuid: uuid, ...values });
}

export function updateMembership(linkId: number, values: Partial<MembershipValues>) {
  return apiSend('PUT', `/companies/employees/${linkId}`, values);
}

/** A stored relationship: `related` is `contact`'s `type` (relations.ts rowFor). */
export function addRelationship(row: RelationshipRow): Promise<void> {
  return apiSend('POST', '/relationships', {
    contact_uuid: row.contact,
    related_contact_uuid: row.related,
    type: row.type
  });
}
