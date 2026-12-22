# Features: how each area behaves

The rules per area that are owner decisions or not obvious from the code. Gifts are in [gifts.md](gifts.md), relationships and the tree in [relationships.md](relationships.md), and security in [security.md](security.md). Change the text here when behaviour changes, with a short why when it isn't obvious.

## App-wide

- **Menu.**
  - Desktop: Hjem, Personer, Slektstre, Minner, Grupper, Kart, Gaver.
  - Phone bottom bar: Hjem, Personer, +, Minner, Mer. In November and December, Gaver replaces Minner.
  - Defined in `lib/domain/nav.ts`.
- **«Nære» (close)** = family, people you follow, and members of groups you follow (`closeness.ts`).
  - Family is counted in degrees of kinship from your own contact, not in stored relationships (a cousin row is four degrees). By blood up to `BLOOD_DEGREE` (4): parents, siblings, grandparents, aunts and uncles, nephews and nieces, cousins. One marriage on the way at most: first, the spouse's family up to `IN_LAW_DEGREE` (2: parents, siblings); last, the partner of a blood relative (the brother's wife, a cousin's husband) and nobody beyond them. Down a generation and up again (the other parent of a child or a nephew) counts as that marriage, so the nephew's mother is family, and her family, the nephew's cousins on her side and a cousin's aunts on the other side are not. Anyone further out is close only when followed. Why: relatives added from Facebook to understand the tree filled «… i familien mangler bursdag» and the «Familie» tag (the owner, 21 and 22 Dec 2026).
  - Following a person (`is_favorite`) or a group (`companies.is_followed`) is shared by the household.
  - «Nære | Alle» (`ScopeSwitch`) is the default in the timeline, memories and notifications. What is left out is summarised at the end («N om andre · Vis»).
- **The context line** («Mor til Sofie i Ellas klasse»):
  - The backend sends it as structure (`ContextLine`), and the app words it.
  - Order: relation to you, relation to your nearest family member, relation to someone you follow, group, other relation, then «Slik møttes dere».
  - Words are gender-neutral («Forelder til Line»), because contacts have no gender.
- **No scrolling inside scrolling.**
  - On normal pages, side columns follow the page: sticky at the top when they fit, otherwise they scroll to their end and then stick.
  - Only work surfaces (`pageMeta.bleed`: tree, map, contact overview) have panels that scroll.
  - Sheets may scroll their content.
- **+ («Legg til»)** opens sheets over the current page (`QuickAdd`): person, post, photos, gift, reminder, life event. Reminder and life event ask who first. On a person page, that person is picked.
- **Old addresses** are redirected by one table, `lib/domain/redirects.ts`. Ids in paths are checked by `web/src/params.ts`.

## People and the person page

- **The list** (`GET /api/contacts/directory`) loads everyone at once and filters in the app.
  - Sort: Navn A–Å / Å–A, Sist nevnt, Nyeste, Sist åpnet. The choice is remembered in the browser.
- **The page adapts** (`domain/contacts/profile.ts` says which sections exist). About 90 % of contacts are acquaintances, so nothing nags about missing data.
- **Layout:**
  - The timeline is the main column, with «Skriv noe om <navn> …».
  - From 980 px, «Om», Familie and Gaver sit in a resizable side column (`person-side`).
  - Below 980 px there are the tabs Tidslinje, Om and Bilder (`?tab=about|photos`). Bilder shows only when posts have photos.
- **«Om»:**
  - **Contact info** has a quick field. Paste or type, and the type is guessed (`lib/domain/contact-info.ts`: e-mail, phone, social links by host, else Nettside). It can be changed before and after saving.
  - **«Bor»** joins address, mini map and household. The faces are those at the address shown; someone at the person's other current address (a second home) is only in the unfolded list, with that address under the name. «Vis husstand og adresser» unfolds the rest, where each address has ✎ that opens the address sheet on it (see Addresses and map).
  - **Groups are lines named by kind:** company → «Jobb», school/class → «Skole», the rest on one «Grupper» line. An ended membership gets «til <år>».
  - **Labels and interests** are small chips, edited in a sheet.
  - Also: nickname under the name, «Bare meg» and «Sensitiv» badges, «Kjenner» for non-family relations, «Slik møttes dere», the note, notifications about the person (⋯), and «Slett personen» (to the bin) for everyone but yourself.
- **Life events** have no card. They are milestones in the timeline by date (`placeMilestones` in `lib/domain/life.ts`).
- **Reminders** show only while active, as one line under the name with a check mark.
  - Active means from 7 days before the date to 30 days after, until done.
  - Birthday reminders are not shown, since the birthday is already there.
- **The profile picture** opens `PhotoViewer` (`ProfilePhotos`) with all the person's profile photos (`contact_photos`), then the photos they are tagged in (see Photo tags).
  - A picture file dropped straight on the big avatar (for those who may change the person) is fitted in `CropSheet`, uploaded and made the profile picture (`ProfilePhotos.replace`), without opening the viewer.
- **A picture dragged from another site** is fetched by the server (`GET /api/media/remote-image`, SSRF-safe).
- **Contact overview** (`/contacts/overview`) is a `DataTable` work surface.
  - The view is in `?v=<json>` (`filters`, `columns`, `sort`, `picks`).
  - In cells you can edit the birth date, last name, own contact fields and related people's fields. Name, age, address, groups, labels and relations are locked, with the reason on hover.

## Timeline, posts and memories

- **«Nære» in the timeline** is decided in the backend (`GET /api/posts/timeline`). A post is close when it is about or mentions a close person, concerns a followed group, or is about no one in particular. Who wrote it doesn't count.
  - Pages are always full. `others` tells how many were left out.
  - Paging is by cursor (`post_date`, `id`).
- **The card's heading** says who wrote it and who it is about («Kari med Ella og Ola», «Ola om Leif»). Close people are shown by first name, others by full name.
- **Composer:**
  - Fields: audience (Alle, Familie, Bare meg, the user's circles), date, «Sensitivt», people, groups, place, photos, documents (PDF, Word, Excel, text, CSV) and link card.
  - Mentions are stored as `@[uuid:Navn]`.
  - The date is «I dag» until changed, or the first photo's EXIF date.
  - If the photos fail and the post has no text, the empty post is deleted again.
  - Closing with content asks first.
- **Group tagging** (`post_groups`). «@fosen» tags the group itself, or «Velg medlemmer …».
  - Members are never tagged automatically.
  - A group-tagged post shows on the group's (and parent groups') timeline, not on members' pages.
  - «Merk alle» in a group tags those who were members and alive on the post's date. People without membership dates count as members the whole time.
- **Who may edit a post** (`domain/posts/access.ts`):
  - The author may do everything.
  - Others need «Slette innlegg: Alle» (admins always have it) to edit text, people, place, date and link card, to move the post, and to add, remove or rotate photos.
  - Only the author or an admin may change the audience.
- **Comments:**
  - Plain text, oldest first.
  - You may delete your own; the household's admin may delete any.
- **Rotating a photo** gives new file names (browser cache), and `post.updated` sends the new paths.
- **Duplicate posts** (the MomentGarden import wrote one per child) show as one card. Twins have the same household, `post_date` to the second, the same non-empty text, the same audience and circle, and for private posts the same author (`domain/posts/duplicates.ts`). Merging them is in Opprydding → «Like innlegg».
- **`?post=<uuid>`** on Hjem, the person page or the group page highlights the post, or fetches it and shows it first, with comments open. Notifications and search link there.
- **Memories** (`GET /api/posts/memories/day`) are the day (or three days either side) in earlier years.
  - The highlight is chosen in `memories.ts`: close first, then photos, then text, and a different year from yesterday's. It is the same all day.
  - «Ikke vis igjen» is per user (`memory_hidden`) and can be undone.
- **«Snart» on Hjem** (`GET /api/calendar/upcoming`) shows:
  - Birthdays of close people (not yourself, not the dead).
  - Life events marked «påminn hvert år».
  - Gift occasions with «N av M gaver klare».
  - Dates of groups you or your family are in (also through a subgroup) or follow, plus their parent groups' dates.

## Photo tags

- **A tag is a box on a photo** (`photo_tags`, `domain/photos`): on a post's photo or on a profile picture, named by a person or by free text for anything else («Hytta»). The box is in fractions of the photo (0–1), so it fits every size of the picture. There is no face detection.
- **Tagging is in the photo viewer** (`PhotoTagLayer` over the photo, `PhotoTagBar` in the footer), wherever a photo opens: a post, Bilder, the profile pictures.
  - «Tagg», then drag a box, or tap two corners on a phone, and name it in `WhoPicker`. A typed name that is nobody is kept as text. «Ferdig» stops.
  - The boxes show under the mouse, or all the time with «Tagger (N)». A click on one gives the name (a link), «Bruk som profilbilde for <navn>» and «Fjern taggen».
- **Who may:** everyone who sees the photo may tag, as comments are open to everyone who sees a post. A person is tagged once per photo. A tag is removed by its maker, by whoever may change the photo (a post's: `mayEditPost`; a profile picture: «Endre personer» on its person), or by the tagged person themselves.
- **Seen with the photo.** A tag of someone the caller can't see (private to another member, or sensitive outside sensitive mode) is left out, so a tag never names them. A tag does not hide the post or make it sensitive: the photo was shared already, and tagging should never take posts out of the timeline. The portal and signage show no tags.
- **One photo, several profile pictures.** «Bruk som profilbilde» cuts a square around the tag (with room around it) from the stored photo on the server (`cropSquareAs` in `services/image.js`) and makes it the person's profile picture, with `contact_photos.photo_tag_id` pointing back at the tag. The family photo is uploaded once; each person gets a small crop of it. Why not a crop reference: the avatar is a thumbnail path in every list, the portal, signage and the export, and cropping on display in all of them is a far larger change.
- **On the person page,** kept apart: the profile viewer shows their own profile pictures first, then «Tagget i …» (photos on posts and other people's profile pictures, newest first, `GET /api/contacts/:uuid/tagged-photos`) with their box shown, «Sett som profilbilde» and «Åpne innlegget». Bilder also has the posts with a photo they are tagged in.
- **A turned photo turns its tags.** Deleting a photo deletes its tags; merging two people moves them.

## Notifications

- **Who is notified about posts and comments** is decided by `events/subscribers/notifications.ts`, one rule per `source`:
  - The app and AI tokens notify as a member.
  - The portal notifies as a guest.
  - Import and system notify no one.
- **When a post gets a narrower audience,** notifications about it are removed for those who can no longer see it (`removePostNotifications`).
- **The feed** (`GET /api/notifications/feed`) marks each item as close or not, and leaves out what you can't see now (sensitive mode, private).
  - The bell counts unread close items.
  - «Merk alle som lest» covers everything.
- **Texts are built in the app** (`lib/domain/notifications.ts`) from stored names and data, so they follow the user's language.
- **Generation.** The hourly job `notifications` (`src/jobs.ts`, `services/notification-generate.js`) runs for every household.
  - It makes birthdays, anniversaries, reminders and memories, then sends the e-mail digest.
  - It is idempotent, with one per day.
  - Memory notifications fire only on milestone years (1, 5, 10, 15, 20, 25, 30, 40, 50). The Minner page shows every year.
- **Stored body formats** (pipe-separated, `body`): `birthday` `{contact_uuid}`; `anniversary` `{contact_uuid}|{event_type}|{years}`; `reminder` `{contact_uuid?}`; `memory` `{count}|{thumbnail_path}|{post_uuid}`; `family_post` `{post_uuid}|{thumbnail_path?}`; `family_comment` `{post_uuid}|{preview}`.
  - Sentences are made in the app, and for e-mail and push in `services/notification-text.js`. Keep the two in step.
- **Filter** (`shouldNotify` in `domain/notifications/service.ts`, pure rules in `rules.ts`): a person override (always or never), then the type's scope, then the channel switches. Nobody is notified about their own actions.
- **E-mail digest** (`services/notification-email.js`):
  - At most one an hour per recipient, with all unsent e-mail notifications grouped by type.
  - Only to active members with an e-mail; never to contacts or guests.
- **Push** (`services/notification-push.js`, on by default) is sent at once. In the app, `web/static/sw.js` shows it and opens the link, and `lib/api/push.ts` subscribes.
  - On iOS, push works only in the installed PWA (16.4+).
- **Settings:**
  - One row per type: who (none, close, everyone) and how (app, push, e-mail), saved at once.
  - Per-person exceptions: «Regel | Alltid | Aldri».
  - «Kun favoritter» for birthdays means «nære».

## Groups

- **Families on the group page.** A group shows families (children with parents) when it is a class, school, team or club, or when a parent of a member is also a member.
  - A member counts as a child when they have parents, are under 18, or (with no known age) have no role.
  - The rule is in `domain/groups/families.ts`.
- **Dates** (`group_dates`): title, date, optional time and note. No yearly repeat.
  - A parent group's dates also show on its subgroups' pages, labelled with the group's name. They are edited where they belong.
  - «Kommer» shows birthdays and dates for the next 60 days. The Hendelser tab shows the next year and «Tidligere».
- **Tabs** show only when they have content. Tidslinje and Bilder include posts written in the group or tagged with it, and subgroups too.
- **Org fields.** Companies, associations and clubs have org.nr., industry, address, website, phone and e-mail. «Slå opp» uses Brønnøysund. The address is geocoded on the server when saved.
- **Memberships** are edited in a sheet: role, from, to, and «Fjern fra gruppen». An end date makes the person a former member.
- **Subgroups.** Add a new one or move an existing one in; «Ligger under» changes the parent (not to itself or its own descendants).

## Addresses and map

- **A person's addresses are managed in one sheet** (`AddressSheet`, large; `AddressEditor` is its right side). Left: where they live now, the main home first («Hovedadresse»), then earlier ones with when they ended, and «+ Ny adresse». Right: the chosen one, with its fields, kind, moving dates, mini map, who else lives there and a link to the address page. On a phone it is a list that opens one address («Alle adresser» back).
  - **Ways in:** ⋯ «Legg til adresse» (on a new address), ✎ under «Vis husstand og adresser» (on that address), «Legg til adresse» in an empty «Bor», and «Endre adresser» in «Rediger» (on the list). Addresses are not fields in «Rediger», because an address is shared by everyone who lives there.
  - **Ending keeps history; deleting is for mistakes.** «Flyttet herfra» asks for a date (today unless changed) and keeps the stay as an earlier address, so you can see who lived where. «Slett adressen» (footer, asks first) removes the person's link, for an address that was wrong; the address stays for others who live there. «Flytt tilbake» undoes an end.
  - **One main home per person.** A new address is the main home unless «Hovedadresse» is turned off (asked only when they live somewhere already); making one primary («Gjør til hovedadresse», or a new primary one) makes their other addresses secondary. Where a person has several primary rows from before, the first is shown as the main home and the others offer «Gjør til hovedadresse», so one click fixes it.
  - **Kind is optional:** the stay's `label` («Hytte», «Pendlerbolig», «Sekundærbolig» one click away, or any text). v1's «Home» and «Hjem» mean no kind (`kindOf` in `lib/domain/addresses.ts`). It is the person's own, not the address's: a cabin can be one person's second home and another's main one. Move-in and move-out dates are optional too; they are rarely known.
  - **A new address starts with «Samme adresse som …»** the partner (spouse, partner, cohabitant, boyfriend/girlfriend), then parents and children (`sameAddressHints` in `home-hints.ts`, from the profile's `family_homes`), and «Finn adresse og telefon» (1881 in a new tab; the extension brings the hits back to `/contacts/import`). It lives in the sheet, not in ⋯.
  - Changing the street, postcode, town or country changes it for everyone who lives there; the street field says so when others do.
- **The address page** (`/addresses/<id>`) shows current and former residents with move dates (`PATCH /api/addresses/residents/:linkId`). «Endre adressen» is for everyone who lives there.
- **A new address searches existing ones first** (by street, place or resident), and links to them instead of making a copy. Pasting a whole address fills postcode and place (`address-paste.ts`).
- **The map** shows only people you can see.
  - Layers: people, groups, photos (GPS photos from posts you can see).
  - State is in the URL (`?q=&show=close&hide=&at=`). The view is remembered in `localStorage`.
  - The map keeps its view. It refits only the first time, on «Tilpass», when a picked place is outside the view, or when a new search finds only things outside it.
  - Pins cluster. A cluster zoom can't split (same spot) opens as a list. A cluster of photos shows as a stack.
  - Tiles come from OpenStreetMap; Leaflet is loaded only on pages with a map.

## Household, roles and permissions

- **Joining.** Only the household's members log in, and an invitation is the only way in. Open registration is off when the setting is missing, except for the first user of a new install.
- **Invitations** are a link (`/invite#<token>`, hash stored). The inviter chooses 7 days, 30 days or until used, and can resend or withdraw it. The member picks their own password.
- **Households are watertight.** The role is per membership:
  - `users.role` at home, `tenant_members.role` elsewhere.
  - Admin (or system admin) in one household gives nothing in another.
  - The last admin can't step down.
- **Roles:** Administrator, Medlem and Begrenset (for example children).
- **Permissions** are a fixed list of actions with the scope Alle, Egne or Ingen (`shared/contracts/src/permissions.ts`), checked by `can()` / `requirePermission()`.
  - «Egne» means `created_by`.
  - The household's overrides are in `household_permissions`; a choice equal to the default removes the row.
  - Member and household settings are always admin-only.
  - Export is admin-only and not in the list.
- **Relationships are looser than other «Endre personer» actions.** Anyone with Alle or Egne may add a relationship between two people they can see. It is edited or deleted by its creator (`relationships.created_by`) or by someone with Alle.
- **Addresses and relations** need «Endre personer» for every person they change.
- **The bin** is for those with the «Opprydding» permission. It shows only what the viewer could see before deletion. «Slett for godt» and «Tøm» ask first.

## Cleanup (Opprydding)

`/settings/cleanup`, for those with the `cleanup` permission. Everything that changes something says exactly what changes first.

- **Tabs:** Personer, Adresser, Familie, Relasjoner, Like innlegg, Like grupper.
- **Merging people** (`domain/contacts/merge.ts`).
  - The preview is the merge itself, run in a transaction that is rolled back, so preview and result can't differ.
  - Counts don't reveal hidden gifts or gift notes (`hiddenFromMergeReport`).
  - Two people linked to different user accounts can't be merged.
- **Merging groups** (`domain/groups/merge.ts`): same pattern.
  - Concurrent memberships of the same person become one (earliest start, latest end).
  - Empty fields are filled from the group that goes, and gift notes are joined.
- **Setting aside.** «Ikke samme person» or «Ikke samme gruppe» sets a pair aside, and it can be undone.

## Export

- **Admin-only** (`/settings/export`).
  - «Bare data» is immediate. A full backup with media is built in the background and downloaded once.
  - Encryption password is per household (it can be skipped per download).
- **The backup has every household table,** row by row, in `tables/<table>.json`, next to readable files.
  - `domain/export/tables.ts` lists each table as included or `LEFT_OUT` with the reason. Left out: sessions, passkeys, AI tokens, push subscriptions, notifications, `system_settings`, `audit_log`, migration tables.
  - Secrets are stripped.
- **Restore** from a backup does not exist in the app.

## Settings and login

- **`/settings`** is tiles. The sections each have their own page (Profil at `/profile`).
  - On desktop the section menu sits beside the page.
  - «Logg ut» is only on Profil.
- **Language and theme.** The language is stored on the user; the theme is per device. Both are in «Hurtiginnstillinger» and on Profil (`AppearanceSettings`).
- **Sensitive mode** is per session, on for a chosen time.
- **The login screen** shows on every page without a session. It offers password, passkey, app code or e-mail code, and «Glemt passordet?». There is no «Registrer deg».
- **Passkeys.** After a password login, a device with a platform authenticator and no passkey is offered one. «Ikke nå» is remembered 30 days. Passkeys are named after browser and device.
- **System administration** (`/settings/system`, system admins): households, login settings, SMTP, IP and country lists. The server refuses a list that would lock out the address saving it.

## Signage (Infoskjerm)

- **Setup.** Screens are made under Innstillinger → Infoskjerm, by the household's admins only. A screen can be limited to some addresses or countries ([security-public.md](security-public.md#signage-info-screen)).
- **The screen itself** is `/signage/<token>`: outside the app frame, with no login, menu or realtime, and it may be shown in a frame.
  - It shows a photo carousel or a feed of 1–6 cards.
  - A screen that is turned off, deleted or given a new link stops showing photos at the next fetch.
  - `/api/signage/media/<token>` serves only photos the screen's own feed may show.
- **What it shows:** posts about the screen's people with the visibility it allows. A family portal guest's post is shared and about the person it was written for, so it shows like any other; its writer (and a guest's comment) is named by the guest's display name.

## Later (not built)

Family portal, photo book, MomentGarden import, GEDCOM and the rest: [todo.md](todo.md).
