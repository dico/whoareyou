// Who a write is about, from PersonPicker's answer: someone who is there, or a new person from
// the name typed («Legg til «Mormor Hansen»»). The + sheet's reminder and life event use it.
import type { Picked } from './people.ts';
import { splitName } from './relations.ts';

export type About = {
  /** Someone who is there. */
  contact?: string;
  /** A new person, made first. */
  newPerson?: { first_name: string; last_name: string | null };
  /** For the receipt: «Påminnelse lagret for Mormor». */
  first: string;
};

export function aboutPicked(picked: Picked): About {
  if ('person' in picked) return { contact: picked.person.uuid, first: picked.person.first_name };
  const name = splitName(picked.newName);
  return { newPerson: name, first: name.first_name };
}
