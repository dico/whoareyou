---
name: app-review
description: Periodic compliance and security review of this app against app-standard (docs/principles.md) and docs/security-model.md, including open findings in Pulse. Run only when the user asks for it.
disable-model-invocation: true
---

<!-- app-standard: v1 (2026-12-12). Copied from the master; updated by step 1 below. -->

# App review

A review costs tokens. Keep it to the scope below, report in chat, and fix nothing during the
review itself.

## 0. Scope

1. Read the last line of `docs/review-log.md`. Its commit is the starting point.
2. **Full review** if there is no earlier review, the last full one is more than 12 months old,
   or the user asked for a full one. Otherwise **incremental**: `git diff --stat <commit>..HEAD`,
   and review only the changed files plus code they call that handles access or input.
3. Tell the user the scope in one or two lines (full/incremental, number of files changed). If it
   is a full review or more than about 50 files, wait for a go-ahead.

## 1. Update the standard

1. Read the version on the first line of `docs/principles.md`.
2. If the developer's own setup (their user-level instructions, not this repo) names a master
   copy of app-standard and it can be read, compare versions. If the master is newer: show its
   changelog entries since the local version, then update `docs/principles.md` (keep the
   "App-specific additions" section), this skill, and the app-standard section of `CLAUDE.md`.
3. No master available: skip this step and say so. Never fetch the standard from elsewhere.

## 2. Pulse

Only if the repo has `pulse.json`, and only if the developer has Pulse credentials in their
own setup. Never put a Pulse URL or token in the repo.

1. `GET /api/security` on every Pulse the developer can reach (dev and prod). Find this app's
   entries by matching `targetName` to `name` in `pulse.json`, then use `?app=<targetId>`.
2. List open findings by severity, with Pulse's own `why` and `fix`. Note accepted ones that
   have no matching row under "Accepted risks" in `docs/security-model.md`.
3. Never call `POST /api/security/accept` or `unaccept` without the owner's explicit yes.
4. Token expired or no access: say so and continue with the next step.

## 3. Security

Read `docs/security-model.md` first. If it is missing, stop this step and report that as the
first finding: without it, nobody can tell a hole from a feature.

Within the scope, check:

- Authentication and object-level access (customer, tenant, owner) on endpoints and pages.
- Input validation, injection (SQL, shell, template, path), file uploads, SSRF.
- Secrets or customer data in the repo, logs or client code.
- Dependency audit if it is cheap (`composer audit`, `npm audit --omit=dev`, `pip-audit`).

Classify every finding as one of:

| Class | Meaning | Action |
|---|---|---|
| **Bug** | Open or weak, and not covered by the security model | Report with file:line and the smallest fix |
| **By design** | Matches a "public by design" or "accepted risk" row | Do not report as a bug. Mention only if the protection described there is missing |
| **Question** | Open on purpose, perhaps, but not written down | Ask the owner. Do not fix |

## 4. Compliance with the principles

Within the scope, check `docs/principles.md`:

- Two code paths doing the same work (§1), or side effects that only some callers get.
- One-off UI components or styles instead of shared components (§2).
- Swallowed errors, technical errors shown to users, input used unvalidated (§3).
- Docs that contradict the code, or code changes with no doc change where one was needed (§6).
- Anything in the "App-specific additions" section.

Report concrete instances, not general advice.

## 5. Report

In chat, ordered by severity: class, file:line, one-line problem, suggested fix. End with
counts. Then offer to fix the bugs, one at a time, in later commits.

## 6. Record

1. Append one line to `docs/review-log.md`: date, `HEAD` short sha, scope, standard version,
   counts. **Counts only**, no details of open security findings.
2. Set **Next review due** in `CLAUDE.md`: 3 months ahead, or 6 if the app changes rarely.
3. Commit those two files by path. Do not push.
