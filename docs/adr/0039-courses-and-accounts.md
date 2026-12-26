# ADR-0039 — Seven free lessons, and learners who are accounts

- **Status:** **Accepted** on 2026-12-26.
- **Date:** 2026-12-26
- **Deciders:** Alan Kersaudy (`docs/plan/next-run.md`, sections 8 and 9). What is marked *default* was chosen in the build.
- **Amends:** ADR-0023 (every lesson is open to everybody).

## Context

Every lesson of a public course was open, and a browser without an account could add one. The first lessons are meant to be a preview, and later the
others will have to be bought: that rule has to be the server's, not the page's.

## Decision

1. **The first 7 lessons of a course are open to everybody** (`FREE_LESSONS`). A course of 7 or fewer is open whole. The number is the same for
   all, served as `freeLessons`, and the file format and the editor do not have it yet (*default*).
2. **The others take an account that added the course.** The server gives neither their text nor the address of their recording otherwise: 403, with why
   (`account` or `add`) and what the page still shows: title, length, neighbours. Having an account is not enough (*default*): one tap adds the course.
   The course's owner opens everything.
3. **Adding a course takes an account.** One added earlier without an account stays, with its progress, and joins the account at the first login.
4. **`apps/api/src/courses/access.ts` is the one place that decides.** A payment will add a condition there.
5. **An account is known by the token its server signs** (`getLesson`, ADR-0025), and the course as added by any browser linked to that account.

## Known limits

- The recordings are public files at their host: whoever has the address can listen. To solve before a course is sold.
- The sentences of closed lessons stay in ordinary exercises, for everybody.
- Progress in a closed lesson is still accepted from a browser that had opened it before: it says what was heard, and shows nothing.
