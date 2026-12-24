# ADR-0029 — Translate: a home, and three pages under one bar

- **Status:** **Accepted** on 2026-12-24. Built: the home, the settings, Write, and the way from an exercise and back.
  Judge and Yours are first versions.
- **Date:** 2026-12-24
- **Deciders:** Alan Kersaudy (`docs/plan/night/PLAN-translate-and-leaderboards.md`, "The flow"). What is marked *default* was
  chosen in the build.
- **Amends:** ADR-0026: its screens. The records, the votes (ADR-0027) and the outbox do not change.

## Context

Translating started from the page of a corpus, one corpus at a time. Correcting a sentence met in an exercise used another
screen, a window over the game. One screen for each task is enough, wherever one comes from.

## Decision

1. **Addresses.** `/translate?l=<language>` is the home; `/translate/<language>/write`, `/judge` and `/yours` are the pages.
   `corpus=` limits them to one corpus, and its absence means every corpus. `n=<corpus>.<address>` is the sentence open. The former
   `/corpus/<corpus>/translate/<language>` is rewritten to them.
2. **Write knows two cases**, an empty field or the text to correct (`fix`). It never shows somebody else's version, unless it is that text.
   Send always leads to Judge on that sentence.
3. **`GET /corpora/write` gives up to ten sentences**, with the texts that help to read them. There is no service worker: an
   open page goes on without a network with what it fetched ahead, kept in memory. What is written goes to the outbox of
   ADR-0026, which sends each text once.
4. **The server does not go back to the beginning.** At the end of the text, the browser asks again from the start, and then
   for the sentences it had skipped.
5. **An exercise left to be corrected is kept whole in the tab** (`play-return.ts`, `sessionStorage`): the round, its result, the answer
   and the scroll. It survives a reload and a login. It is forgotten when another exercise is asked for, or when somebody
   else is there. The answer to the reason given is kept with it, since it may come while one writes.
6. **The way back in the bar** lasts until one goes to the home of Translate (*default*). Play in the switch and in the menu leads
   to the exercise as long as it is kept.
7. **Settings are kept in the browser** with the drafts, and forgotten on logging out (*default*). Without a choice, the languages that
   help are the interface's, those the person knows and the browser's, three at most (*default*).

## Consequences

- A page loaded again without a network has no sentence to offer, as before: only the texts already kept are there.
- The level sent with "Near my level" is the one the browser shows. It only orders sentences; the weight of a vote stays the server's.
- Somebody else may write the same sentence between its fetch and Send. Both versions are kept, and votes decide.
