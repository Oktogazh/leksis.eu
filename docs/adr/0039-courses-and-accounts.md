# ADR-0039 — Free lessons, and learners who are accounts

- **Status:** **Accepted** on 2026-12-26.
- **Amended by:** [ADR-0052](0052-the-welcome-and-the-first-steps.md) (the lessons open to everybody are practised without adding the course).
- **Date:** 2026-12-26
- **Deciders:** Alan Kersaudy (`docs/plan/next-run.md`, sections 8 and 9, and his answers of the same day). What is marked *default* was chosen in the build.
- **Amends:** ADR-0023 (every lesson is open to everybody); ADR-0031 §9 to §11 and ADR-0032 §1 (learners with a number); ADR-0035 §2 (who is a person).

## Context

Every lesson of a public course was open, and a browser without an account could add one. The first lessons are meant to be a preview, and later the
others will have to be bought: that rule has to be the server's, not the page's.

## Decision

1. **The first lessons of a course are open to everybody, and its author says how many**: `freeLessons` in the editor and in the file format, from 0
   to all of them. Left out, it is 7 (`DEFAULT_FREE_LESSONS`, *default*). It is published with the course, as its other fields are.
2. **The others take an account that added the course.** The server gives neither their text nor the address of their recording otherwise: 403, with why
   (`account` or `add`) and what the page still shows: title, length, neighbours. Having an account is not enough (*default*): one tap adds the course.
   The course's owner opens everything.
3. **Adding a course takes an account.** What had been added without one is taken off by `db:init` (Alan, 26 December 2026): one person's browsers, counted as
   several learners. The progress in the lessons stays in the browser's session, and joins the account at a login.
4. **`apps/api/src/courses/access.ts` is the one place that decides.** A payment will add a condition there.
5. **An account is known by the token its server signs** (`getLesson`, ADR-0025), and the course as added by any browser linked to that account.
6. **A learner is an account.** The list, its total and "this week" count accounts only, each with its name and its exact level. Numbers and rounding are gone.
   An account not in use now is left out until it is back.
7. **There is no choice to hide one's name from the owner of a course.** The message before adding says that they see it, and removing the course takes it away.
8. **The numbers are erased**: the documents of `courseLearnerNumbers`, by `db:init` (Alan, 26 December 2026).
9. **The activity page counts accounts.** Of what is done without one it says two things only: the number of sessions of the week, and their languages. A session
   is one browser on one day with at least one exercise done (*default*); an exercise only opened, or left after a first try, is none. No other figure of the page has them.

## Known limits

- The recordings are public files at their host: whoever has the address can listen. To solve before a course is sold.
- The sentences of closed lessons stay in ordinary exercises, for everybody.
- Progress in a closed lesson is still accepted from a browser that had opened it before: it says what was heard, and shows nothing.
