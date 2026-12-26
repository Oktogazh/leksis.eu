# ADR-0035 — The activity page: public totals, counted once a night

- **Status:** **Accepted** on 2026-12-25; built.
- **Amended by ADR-0039:** a person is an account; without one, only sessions and their languages are told (§2).
- **Date:** 2026-12-25
- **Deciders:** Alan Kersaudy (`docs/plan/2026-12-25-public-by-default.md`, F). What is marked *default* was chosen in the build.
- **Uses:** ADR-0030 (what counts as a sentence or a vote), ADR-0032 (public by default).

## Context

Whoever thinks of joining wants to know whether anybody is there. The leaderboards name people and rank them; nothing said how Leksis as a whole is doing.

## Decision

1. **`/activity`, public, one long page**: this week, then growth. What concerns one language will go on that language's page, later.
2. **A person** is an account, with all its browsers, or a browser without an account. **Active** is a finished exercise, a sentence or a vote. Private plugins are
   left out, as in the leaderboards. Languages hidden by somebody count, since no name goes with them (*default*).
3. **Under five people, no figure**: the server sends `few`, never the number, and lists those languages in the order of their codes. Shares need five people too.
4. **Counted once a night, in the API** (`activity/job.ts`): it looks every ten minutes whether the days up to yesterday, in UTC, are counted. No cron, no new container. A
   server that was down at midnight counts as soon as it is up.
5. **One document is kept, the last one** (*default*). Everything can be counted again from the logs, and a deleted account is gone from the next count, past months included.
6. **The week** is the last seven whole days, not the week since Monday, so that it can be compared with the seven before (*default*).

## Consequences

- Each night reads the whole log of exercises, grouped by person, day and language. When that takes too long, the days already over can be kept grouped.
- Exercises are known since 21 December 2026: the growth part says so for its first 90 days.
