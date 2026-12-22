# WhoareYou

A relationship manager for a family: people, family tree, timeline with photos, memories, groups, map and gifts. The interface is in Norwegian.

- **One Docker container:** nginx + Express API (`backend/`), serving the SvelteKit SPA (`web/`) at `/`.
- **Shared code:** zod contracts in `shared/contracts/`, used by both sides. Database is MySQL.
- **v1 is gone.** v2 has been live in prod since 2026-12-09, and `frontend/` is deleted.

## Start of a session

- If `_internal/dev-status.sh` exists (gitignored), run it first. The dev server may be stopped.
- Dev runs with hot reload: a change on `main` is live on dev at once. Prod is deployed through Pulse, and only when the owner says so.
- Commands:
  - `npm run check` in the repo root: contracts and web (types, Prettier, ESLint, Stylelint, Vitest).
  - `npm run check` in `backend/`: tsc, ESLint, unit tests.
  - API and browser tests: [docs/testing.md](docs/testing.md).
- Windows: run npm from `Z:\…` with a capital Z, or Vitest fails.

## Working in this repo

- **Dev is the main checkout.** Work on `main`; the owner tries it on dev (hot reload) before anything goes further. Say where to look (the page's URL). A test count is not verification.
- **Push only when the owner says, or at the end of a working day, and ask first.** A push to `main` builds the Docker Hub image that prod runs. Prod is deployed through Pulse, and only when the owner says so.
- **Before a push to `main`, run `/security-review`** on the commits since `origin/main` (S-19 in [docs/security-checklist.md](docs/security-checklist.md); the app has no version tags). A finding that isn't fixed goes in [docs/todo.md](docs/todo.md) under «Security checklist».
- **Exception, prod down or critical** (the family locked out, the API hammered, a loop or leak): commit only the fix, run one quick targeted check, back up through Pulse, push a sha that holds only approved work plus the fix (cherry-pick onto `origin/main`), deploy, verify, then tell the owner. Docker Hub's build runs `npm run check` itself.
- **Agents write straight into the main checkout,** no worktrees or merges (a long rewrite that would leave dev broken may get a worktree; say so). Each brief says:
  - change files only with Edit and Write, never sed or scripts (Edit's "modified since read" check keeps agents apart);
  - which files are yours; commit only those, by path (`git commit <paths>`), never `git add -A`;
  - the migration number to use, handed out in the brief;
  - checks run under `flock /tmp/way-test.lock`; ignore errors in other agents' files;
  - never push.
- **Tests:** rarely, and never for text or docs. See [docs/testing.md](docs/testing.md#when-to-run-what). 1–2 agents at a time, with short briefs.

## Read before you code

Read only the doc (or section) for what you touch. Don't read everything.

| You touch | Read |
|---|---|
| Any backend code | [docs/conventions.md](docs/conventions.md) |
| Any screen or component | [docs/design.md](docs/design.md) (UI rules, Norwegian) and [web/README.md](web/README.md) (components, texts, build rules); check `/_ui` |
| Gifts | [docs/gifts.md](docs/gifts.md) |
| People, posts, groups, addresses, household, cleanup, export, settings | [docs/features.md](docs/features.md), the area's section |
| Relationships, family tree | [docs/relationships.md](docs/relationships.md) |
| Tables, migrations | [docs/database.md](docs/database.md) |
| An endpoint | [docs/api.md](docs/api.md), the module's section |
| Login, visibility, permissions, gift secrecy, uploads, headers, public links | [docs/security.md](docs/security.md) (index), then the one file it names |
| Portal, photo book, export, integrations | [docs/portal.md](docs/portal.md), [docs/books.md](docs/books.md), [docs/export.md](docs/export.md), [docs/integrations.md](docs/integrations.md) |
| Folders, middleware, deployment | [docs/architecture.md](docs/architecture.md) |
| What's planned | [docs/todo.md](docs/todo.md) |

## Rules that matter most

The full list is in [docs/conventions.md](docs/conventions.md).

1. **Search before you write.** The helper, query, service function or component you need probably exists. Look in `backend/src/domain/<area>/`, `web/src/lib/ui/`, `web/src/lib/domain/` and `web/src/lib/api/queries/`. Extend what nearly fits instead of making a variant.
2. **Only the owner writes.** Every table has one owning area (`backend/src/domain/ownership.ts`), and writes go through that area's `service.ts`. Routes are thin: parse with the contract, call the service, answer.
3. **Contracts first.** Every API answer has a zod schema in `shared/contracts`. Change the route and the contract in the same commit.
4. **Tenant and visibility.** Every query filters on `tenant_id`. "Who may see what" comes from the area's `access.ts`; never write your own `WHERE` for it.
5. **UI from the design system.**
   - Pages only assemble `lib/ui` and `lib/domain` components: no colours, px or fonts in them.
   - One `Sheet`, `confirmDialog()` and `toast()`.
   - Every text goes through `t()`, with keys in both `nb.json` and `en.json`.
6. **Docs in the same commit.** See "Keeping docs" below.

## Keeping docs

The docs are written for AI agents. Their job is to get a new session going fast, and to keep backend and frontend following one set of rules.

- **Describe how things are now.** No history ("v1 did…", "before…", "replaces the row above"). When behaviour changes, rewrite the sentence; don't append to it.
- **Put a decision where the behaviour is described,** in the area's doc, with a short why. There is no decision log.
- **Fix a doc the moment you find it wrong.** Delete text that no longer holds.
- **Keep each file small enough to read in one go** (aim for under ~25 KB). Split by area when one grows past that.
- **One fact in one place.** Link to it from elsewhere instead of repeating it.

The v2 plan and its decision log (3–12 Dec 2026) were removed on 2026-12-12. To learn why something was decided:

```sh
git show f59ab70:docs/v2-plan.md | grep -n "<word>"
```

## App standard and reviews

This app follows **app-standard v1**: [`docs/principles.md`](docs/principles.md). Read it before
designing a change. The short version: one implementation per behaviour, shared UI components,
fail softly, docs in the same commit, push only when ready for production.

**Read [`docs/security-model.md`](docs/security-model.md) before changing anything about
access, authentication or what is public.** Some endpoints are public on purpose. A security
finding that contradicts that document is a question for the owner, not something to fix.

**Next review due: 2027-03-12.** If today is past that date, say so in one line at the start of
the session and suggest `/app-review`. Do not start it yourself. Reviews are logged in
[`docs/review-log.md`](docs/review-log.md).
