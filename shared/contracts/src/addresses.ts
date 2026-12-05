import { z } from 'zod';
import { OptionalDate, OptionalText, PersonRef } from './contacts.ts';

/** POST /api/addresses: a new address, linked to the person as where they live. */
export const AddressInput = z.object({
  contact_uuid: z.string().min(1),
  street: z.string().trim().min(1).max(255),
  street2: OptionalText(255).optional(),
  postal_code: OptionalText(20).optional(),
  city: OptionalText(100).optional(),
  country: OptionalText(100).optional(),
  label: OptionalText(100).optional()
});
export type AddressInput = z.infer<typeof AddressInput>;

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

/** POST /api/addresses/link: the person lives at an address that is already there. */
export const AddressLink = z.object({
  contact_uuid: z.string().min(1),
  address_id: z.coerce.number().int().positive(),
  label: OptionalText(100).optional()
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
