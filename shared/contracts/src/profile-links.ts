import { z } from "zod";
import { PersonRef } from "./contacts.ts";

// «Hent fra profil» (web /contacts/import): a LinkedIn or Facebook profile the Chrome extension
// read is matched to the people here by its link first. A link is stored as a contact field
// in many shapes (https://www.linkedin.com/in/ola-nordmann/, linkedin.com/in/Ola-Nordmann,
// just «ola-nordmann» under the type linkedin, m.facebook.com/profile.php?id=…), so both
// sides are boiled down to one key before they are compared.

/** Facebook paths that are not a person's profile. */
const FACEBOOK_NOT_PEOPLE = new Set([
  "groups",
  "events",
  "pages",
  "marketplace",
  "watch",
  "photo",
  "photos",
  "photo.php",
  "reel",
  "reels",
  "stories",
  "story.php",
  "share",
  "sharer",
  "sharer.php",
  "login",
  "login.php",
  "home.php",
  "hashtag",
  "help",
  "friends",
  "messages",
  "notifications",
  "settings",
  "gaming",
  "permalink.php",
  "search",
]);

/**
 * The WHATWG URL that both Node and the browser have. The contracts are compiled with the
 * ES library only (no DOM, no Node types), so the part used here is named by hand.
 */
type ParsedUrl = {
  readonly hostname: string;
  readonly pathname: string;
  readonly searchParams: { get(name: string): string | null };
};
const WebUrl = (globalThis as unknown as { URL: new (input: string) => ParsedUrl }).URL;

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

const linkedinKey = (slug: string) => {
  const key = decoded(slug).trim().toLowerCase();
  return key ? `linkedin:${key}` : null;
};

// Facebook ignores dots and case in a username (ola.nordmann = OlaNordmann).
const facebookNameKey = (name: string) => {
  const key = decoded(name).trim().toLowerCase().replace(/\./g, "");
  return key ? `facebook:${key}` : null;
};

/**
 * The key a profile link compares by: «linkedin:<slug>», «facebook:id:<number>» or
 * «facebook:<username>»; null for anything else. `type` is the contact field's type, for a
 * value stored without the address (v1 put the protocol in front of a bare username).
 */
export function profileLinkKey(
  value: string,
  type?: string | null,
): string | null {
  const text = value.trim();
  if (!text || text.length > 2048) return null;

  const looksLikeLink =
    /^https?:\/\//i.test(text) ||
    /^[\w.-]*(linkedin\.com|facebook\.com|fb\.com)\//i.test(text);
  if (!looksLikeLink) {
    // A bare username under its own type
    const name = text.replace(/^@/, "").replace(/\/+$/, "");
    if (/[\s/?#]/.test(name)) {
      const id = /^profile\.php\?id=(\d+)/i.exec(name);
      return type === "facebook" && id ? `facebook:id:${id[1]}` : null;
    }
    if (type === "linkedin") return linkedinKey(name);
    if (type === "facebook")
      return /^\d+$/.test(name) ? `facebook:id:${name}` : facebookNameKey(name);
    return null;
  }

  let url: ParsedUrl;
  try {
    url = new WebUrl(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);

  if (host === "linkedin.com" || host.endsWith(".linkedin.com")) {
    return parts[0]?.toLowerCase() === "in" && parts[1]
      ? linkedinKey(parts[1])
      : null;
  }

  const facebook = ["facebook.com", "fb.com"].some(
    (h) => host === h || host.endsWith(`.${h}`),
  );
  if (!facebook) return null;
  const first = parts[0]?.toLowerCase() ?? "";
  if (first === "profile.php") {
    const id = url.searchParams.get("id");
    return id && /^\d+$/.test(id) ? `facebook:id:${id}` : null;
  }
  if (first === "people" && parts[2] && /^\d+$/.test(parts[2]))
    return `facebook:id:${parts[2]}`;
  if (!first || FACEBOOK_NOT_PEOPLE.has(first) || first.endsWith(".php"))
    return null;
  return /^\d+$/.test(first)
    ? `facebook:id:${first}`
    : facebookNameKey(parts[0] ?? "");
}

/** POST /api/contacts/by-links: the profile's link and its family's links. */
export const ProfileLinksRequest = z.object({
  urls: z.array(z.string().trim().min(1).max(2048)).min(1).max(100),
});
export type ProfileLinksRequest = z.infer<typeof ProfileLinksRequest>;

/** Someone with a contact field whose link is the same profile. */
export const ProfileLinkPerson = PersonRef.extend({
  avatar: z.string().nullable(),
});
export type ProfileLinkPerson = z.infer<typeof ProfileLinkPerson>;

/** One per url asked for, in the same order; `people` is empty when nobody has it. */
export const ProfileLinkMatches = z.object({
  links: z.array(
    z.object({ url: z.string(), people: z.array(ProfileLinkPerson) }),
  ),
});
export type ProfileLinkMatches = z.infer<typeof ProfileLinkMatches>;
