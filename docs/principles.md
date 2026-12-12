<!-- app-standard: v1 (2026-12-12). Shared base for all our apps. Do not edit the numbered
     principles locally: change the master and bump the version. Add app-specific rules under
     "App-specific additions" at the bottom; an update of the standard keeps that section. -->

# Development principles

These apply to every app we build, whatever the language, framework or design. The app's own
docs say *how* each principle is met in this codebase; this file says *what* is expected.

## 1. One behaviour, one implementation

There is one place in the code that does a given thing. If two code paths do almost the same
work — one sends a notification and the other does not, one validates and the other does not —
they become one function with a parameter, not two functions that drift apart.

- **Search before you write.** Look for an existing function, service or component that already
  does it. Extend it instead of writing a second one.
- **Side effects belong to the operation, not to the caller.** Notifications, audit logging,
  cache invalidation and similar live in the service that performs the change, so every caller
  gets them.
- **Replacing something means removing the old one** in the same change. Do not leave the old
  version behind "just in case".

## 2. Standard UI components

The frontend is built from a small set of shared components. A button is `.btn` (or the
framework's equivalent component); colour, size and state come from variants and design tokens
(`.btn-primary`, `--color-danger`), never from one-off styles on a single page.

- Need something the component cannot do? Add a variant to the component, used everywhere.
- No inline styles or page-specific copies of a shared component.
- The app's design system document lists the components; use it before creating anything new.

## 3. Robust code

- **Validate at the boundary** (request, form, file, external API) and normalise input with
  defaults. Do not assume a key or field exists.
- **Fail softly.** A missing table, an unreachable service or bad data degrades one feature,
  not the whole app. The user never sees a stack trace or a raw technical error.
- **Log failures with enough context** to debug them, without secrets or personal data.
- **Code may reach production before its migration or config does.** Anything that depends on
  new schema or settings must cope with it not being there yet.

## 4. Security by default, exceptions written down

- Every endpoint, page and service requires authentication and checks access to the specific
  object (customer, tenant, owner) — unless it is listed as public in `docs/security-model.md`.
- **Public by design is written down.** `docs/security-model.md` lists what is open on purpose,
  why, and what protects it instead.
- **A finding that contradicts `docs/security-model.md` is a question for the owner, not a fix.**
  Closing something that is public by design can take down every customer at once.
- Something open that is *not* in the security model is a bug until the owner says otherwise.

## 5. Secrets and customer data

- No passwords, keys, tokens or customer data in git, commits, logs or docs.
- Secrets go in `.env` (ignored). Commit a `.env-sample` with the keys and empty values.
- Local credentials and server details are per developer and live outside the repo.

## 6. Documentation is part of the change

- Docs are written for the next developer *and* their AI assistant. They explain intent and
  decisions — the why — not what the code already says.
- **Update the docs in the same commit as the code.** A doc that contradicts the code is worse
  than no doc.
- `CLAUDE.md` holds only what cannot be read from the code and where a reasonable default
  assumption would be wrong. Everything else goes in `docs/`, reached through `docs/README.md`.

## 7. Save tokens

- Read `docs/README.md` (the index) first, then only the documents for the task.
- Keep documents focused: one topic per file, a short "What / Code / See also" header.
- Do not start large reviews, refactors or audits unprompted.

## 8. Git and deploy

- Commit continuously, by path, with a message that says why.
- **Push only when the change is ready for production.** A push usually builds images and may
  deploy. The app's `CLAUDE.md` says exactly what a push does here.
- Never rewrite shared history.

## 9. Reviews 2–4 times a year

Each app gets a compliance and security review a few times a year with `/app-review`: it
updates this standard, checks Pulse for findings, and checks the code against these principles
and `docs/security-model.md`. The due date is in the app's `CLAUDE.md`.

## App-specific additions

<!-- Rules that apply only to this app. Kept when the standard is updated. -->

- **How the principles are met here:** [conventions.md](conventions.md) (one place per thing, layers, what the build enforces, done means) and [design.md](design.md) with the component catalogue in [web/README.md](../web/README.md#catalogue-libui).
- **The index lives in `CLAUDE.md`,** not only in `docs/README.md` (a deliberate exception to §6–7): `CLAUDE.md` is loaded anyway, so its «read before you code» table saves a read every session. `docs/README.md` is the index for people.
- **Users see plain Norwegian, never raw errors** (§3): the family is not technical, so a failure says what to do and the raw error goes to the log ([design.md §9](design.md#9-tekst)).
- **Fixing data in bulk** (relationship directions, merges): change a few rows first, tell the owner which pages to check, and wait for their confirmation before the rest ([relationships.md](relationships.md#correcting-directions-in-bulk)).
