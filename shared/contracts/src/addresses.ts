import { z } from 'zod';
import { OptionalDate, OptionalText, PersonRef } from './contacts.ts';

/**
 * POST /api/addresses: a new address, linked to the person as where they live. `label` is the
 * kind («Hytte»), and `is_primary` (default true) makes it their main home, the others not.
 */
export const AddressInput = z.object({
  contact_uuid: z.string().min(1),
  street: z.string().trim().min(1).max(255),
  street2: OptionalText(255).optional(),
  postal_code: OptionalText(20).optional(),
  city: OptionalText(100).optional(),
  country: OptionalText(100).optional(),
  label: OptionalText(100).optional(),
  moved_in_at: OptionalDate.optional(),
  is_primary: z.boolean().optional()
});
export type AddressInput = z.infer<typeof AddressInput>;

/** POST /api/addresses answers 201 with the new address. */
export const AddressCreated = z.object({
  address: z.object({
    id: z.number().int(),
    street: z.string().nullable(),
    postal_code: z.string().nullable(),
    city: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable()
  })
});
export type AddressCreated = z.infer<typeof AddressCreated>;

/**
 * PUT /api/addresses/:addressId. The address is shared by everyone who lives
 * there; `label` is the person's own (needs contact_uuid).
 */
export const AddressPatch = z.object({
  street: z.string().trim().min(1).max(255).optional(),
  street2: OptionalText(255).optional(),
  postal_code: OptionalText(20).optional(),
  city: OptionalText(100).optional(),
  country: OptionalText(100).optional(),
  label: OptionalText(100).optional(),
  contact_uuid: z.string().min(1).optional()
});
export type AddressPatch = z.infer<typeof AddressPatch>;

/**
 * POST /api/addresses/link: the person lives at an address that is already there, or lived
 * there (with `moved_out_at`). The moving dates are optional. `is_primary` defaults to true
 * for where they live now; a primary one makes their other addresses secondary.
 */
export const AddressLink = z.object({
  contact_uuid: z.string().min(1),
  address_id: z.coerce.number().int().positive(),
  label: OptionalText(100).optional(),
  moved_in_at: OptionalDate.optional(),
  moved_out_at: OptionalDate.optional(),
  is_primary: z.boolean().optional()
});
export type AddressLink = z.infer<typeof AddressLink>;

/** PATCH /api/addresses/contact/:contactUuid/:addressId/move-out (today when left out). */
export const AddressMoveOut = z.object({
  moved_out_at: OptionalDate.optional()
});
export type AddressMoveOut = z.infer<typeof AddressMoveOut>;

/** One place on the map: an address with coordinates, and who you can see living there now. */
export const MapAddress = z.object({
  address_id: z.number().int(),
  street: z.string().nullable(),
  postal_code: z.string().nullable(),
  city: z.string().nullable(),
  latitude: z.number(),
  longitude: z.number(),
  contacts: z.array(PersonRef.extend({ label: z.string().nullable() }))
});
export type MapAddress = z.infer<typeof MapAddress>;

/** GET /api/addresses/map */
export const AddressMap = z.object({ addresses: z.array(MapAddress) });
export type AddressMap = z.infer<typeof AddressMap>;

/** A day, YYYY-MM-DD, as the address page sends moving dates. */
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * Someone who lives or lived at an address (GET /api/addresses/:id). `link_id` is their stay
 * there (contact_addresses.id), and the moving dates are days, without a time.
 */
export const AddressStay = PersonRef.extend({
  link_id: z.number().int(),
  avatar: z.string().nullable(),
  label: z.string().nullable(),
  moved_in_at: Day.nullable(),
  moved_out_at: Day.nullable()
});
export type AddressStay = z.infer<typeof AddressStay>;

/**
 * GET /api/addresses/:id: the address, who you can see living there now (by first name), and
 * who lived there before (the last to move out first). v1's address page reads the same.
 */
export const AddressDetail = z.object({
  address: z.object({
    id: z.number().int(),
    street: z.string().nullable(),
    street2: z.string().nullable(),
    postal_code: z.string().nullable(),
    city: z.string().nullable(),
    country: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable()
  }),
  currentResidents: z.array(AddressStay),
  previousResidents: z.array(AddressStay)
});
export type AddressDetail = z.infer<typeof AddressDetail>;

/**
 * PATCH /api/addresses/residents/:linkId: when someone moved in and out (null: not known, or
 * still lives there), their own label (the kind: «Hytte»), and `is_primary: true` to make it
 * their main home (only where they live now; their other addresses become secondary).
 */
export const AddressStayPatch = z.object({
  moved_in_at: OptionalDate.optional(),
  moved_out_at: OptionalDate.optional(),
  label: OptionalText(100).optional(),
  is_primary: z.literal(true).optional()
});
export type AddressStayPatch = z.infer<typeof AddressStayPatch>;

/**
 * GET /api/addresses/search?q=: addresses where someone you can see lives now, by street,
 * postal code, town or their name, one row per person there («Samme adresse som …»).
 */
export const AddressSearch = z.object({
  results: z.array(
    PersonRef.extend({
      address_id: z.number().int(),
      street: z.string().nullable(),
      postal_code: z.string().nullable(),
      city: z.string().nullable(),
      label: z.string().nullable()
    })
  )
});
export type AddressSearch = z.infer<typeof AddressSearch>;
