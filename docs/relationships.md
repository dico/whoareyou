# Relationships

## Storage Convention

A relationship is stored as a single row in the `relationships` table:

```
contact_id  →  related_contact_id  with  relationship_type_id
```

**`related_contact_id` IS `type.name` OF `contact_id`.**

In other words: `contact_id` is the person who CREATED the relationship (the profile owner). `type.name` describes what `related_contact_id` is to them.

### Examples

| contact_id | related_contact_id | type | Meaning |
|---|---|---|---|
| Monica (1968) | Harald (1945) | parent | Harald is parent of Monica |
| Monica (1968) | Kevin (1995) | child | Kevin is child of Monica |
| Robert | Veronica | spouse | Veronica is spouse of Robert |
| Thomas | Robert | sibling | Robert is sibling of Thomas |

### Key Rules

1. **Parent type: related_contact_id (parent) is always older.** `related_contact_id` should have an earlier birth year than `contact_id`.
2. **Grandparent follows the same rule.** `related_contact_id` (grandparent) is older.
3. **Symmetric types** (spouse, sibling, cousin, friend, neighbor, colleague, classmate, ex, cohabitant) — direction doesn't matter, both sides are equivalent. `inverse_name === name`.
4. **Asymmetric types** — direction matters:

| type.name | type.inverse_name | contact_id is... | related_contact_id is... |
|---|---|---|---|
| parent | child | the child | the parent |
| grandparent | grandchild | the grandchild | the grandparent |
| uncle_aunt | nephew_niece | the nephew/niece | the uncle/aunt |
| stepparent | stepchild | the stepchild | the stepparent |
| godparent | godchild | the godchild | the godparent |
| boss | employee | the employee | the boss |
| mentor | mentee | the mentee | the mentor |
| owner | pet | the pet | the owner |

## Profile Display

The profile page uses two queries combined with UNION ALL:

### Forward query (I am `contact_id`)
- Shows: `related_contact_id` person
- Label: `type.name` — what the other person IS to me
- `is_inverse = 0`

### Inverse query (I am `related_contact_id`)
- Shows: `contact_id` person
- Label: `type.inverse_name` — what the other person IS to me (derived from stored direction)
- `is_inverse = 1`

### How the user reads it

On Monica's profile, she sees "Harald — Parent":
- This comes from the **forward query**: `contact_id=Monica, related=Harald, type.name=parent`
- Convention says: **Harald is parent of Monica** ✓
- User reads it as: **Harald is my parent** ✓
- These match — display is correct.

Both queries consistently show "Person — what they are to me", which is the natural reading.

## Relationship Suggestions

Suggestions are generated on-the-fly by `GET /api/relationships/suggestions`. The format is:

```
contact1 is suggested_type of contact2
```

**Important:** The suggestion format ("contact1 IS type OF contact2") is the opposite direction of the storage convention ("related IS type OF contact"). When accepted, the app swaps them (`acceptSuggestion` in `web/src/lib/api/queries/cleanup.ts`):

```
contact_id = contact2, related_contact_id = contact1, type = suggested_type
```

This ensures `related_contact_id` (contact1) IS `type` OF `contact_id` (contact2), matching the storage convention.

### Rules (9 total)
1. Children of same parent → siblings
2. _(empty)_
3. Partner's children → partner is parent (max 2 parents per child)
4. Parent's parent → grandparent
5. Parent's sibling → uncle/aunt
6. Sibling's children → uncle/aunt (I am uncle/aunt to them)
7. Parent's sibling's children → cousin
8. Partner's parents → in-law
9. Grandparent's partner → grandparent

### Dismissed suggestions
Stored in `dismissed_suggestions` table (tenant_id, contact1_id, contact2_id, suggested_type). Filtered out on every fetch. Can be restored via UI.

## Consistency Report

`GET /api/relationships/consistency` checks for:
- Self-relationships (person related to themselves)
- Duplicate relationships (same pair + type)
- Parent younger than child (birth_year comparison)
- Parent less than 12 years older than child
- Grandparent younger than grandchild
- Spouse age gap > 40 years
- **Reversed direction** ([utils/relationship-direction.js](../backend/src/utils/relationship-direction.js), `type: 'direction'`, `suggest_swap: true`). Works without birth years:
  - A row whose birth years contradict it (parent ≥ 12, grandparent ≥ 30, uncle/aunt ≥ 1 year) is flagged (`reason: 'birth_year'`, high); one they confirm is left alone.
  - Otherwise the row is judged by the rest of the family (`reason: 'generation'`): leave the row out, give everyone in the family (connected component, ≥ 3 people) a generation by weighted voting over their other rows (parent/uncle_aunt/stepparent = one step, grandparent = two, spouse/sibling/cousin/partner/… = same generation), and flag the row only if both ends are decided by a strict majority (no tie) and that puts them exactly the reverse way, whichever end the vote is anchored at. Parts of the family that hang off by a single row and hold neither end (a child with no other rows, a branch behind one link) do not vote: they are placed from where the rest already is, so they would only echo it. A row with an end that has no other rows (a plain fan of children under one parent) is never flagged.
  - Severity: medium when the rest wins even with the row itself counted; low when it is one against one (a tie with the row counted, so either row may be the wrong one; both are usually listed, each as the other's evidence).
  - `evidence`: up to three other rows that make the reverse fit (the shortest chain between the two ends first), shown under the message as «Bygger på» in the same words as the row, with links to the people.
  - Birth-year-backed rows weigh 5× in the vote — otherwise a batch of rows reversed the same way (common after adding many relatives from one person's page) outvotes the correct ones.
  - Pets: "B is A's owner" where B has no last name and A has one (`reason: 'pet'`).
  - An age issue for the same row gets `suggest_swap` instead of a second issue.

The page reads each row as a sentence ("Thea is stored as uncle/aunt of Robert"), shows what it becomes after swapping, and «Snu» flips it in place (`PUT /:id { swap: true }`) without reloading. Actions: swap direction (↔) or delete.

## Family Tree

The tree in the app is drawn from `GET /api/relationships/graph` (`domain/relationships/queries.ts`): every person the caller may see (visibility, sensitive mode) and the relationships between them.

## Edit Sheet

The app adds, changes and removes relationships in one sheet (`web/src/lib/domain/RelationSheet.svelte`), used by the tree and the person page. It speaks in what the other person is to the one you start from («Forelder» for Ella), and `relations.ts` turns that into the stored direction. A change that needs the other direction is sent as `PUT /:id { type, swap: true }`.

The swap (`swap: true`) exchanges `contact_id` and `related_contact_id` in the database, reversing the relationship direction. Opprydding → Relasjoner uses it for «Snu».

## Correcting directions in bulk

Reversed rows have been flipped the wrong way before, so:

1. Flip only a few first (`PUT /api/relationships/:id { "swap": true }`, which the same call undoes). Save the ids you touched.
2. Check the result as the app shows it (`GET /api/contacts/:uuid`, `relationship` per person), not from the raw rows, and tell the owner which person pages to open.
3. Do the rest only after the owner confirms.

Birth years are the strongest evidence. In Opprydding → Relasjoner, «Høy» (both birth years contradict) is safe to flip; «Middels» (a generation vote) is not safe in bulk, because neighbouring rows without birth years may be reversed themselves. Check each family before flipping.
