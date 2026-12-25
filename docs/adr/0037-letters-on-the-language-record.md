# ADR-0037 — A language says on its record what a letter is

- **Status:** **Accepted** on 2026-12-25; built.
- **Date:** 2026-12-25
- **Deciders:** Alan Kersaudy (`docs/plan/2026-12-25-public-by-default.md`, G3). What is marked *default* was chosen in the build.
- **Amends:** ADR-0022 §14 (where a gap may go).

## Context

The letters a language writes with several characters (Breton `c'h`) and its use of capitals (German nouns) were a list in the code
(`packages/types/src/spelling.ts`). Only a developer could add a language to it. Every other fact about a language is on its record, which anybody
may correct.

## Decision

1. `eu.leksis.language` has an optional field `spelling`: `letters` (64 at most, of 2 to 8 characters) and `capitalNouns`. When it is there it says
   everything; an empty object is a language where every character is a letter. *Default.*
2. The list in the code stays for the languages whose record says nothing. *Default.*
3. The AppView refuses a record whose `spelling` is malformed, as it does for the keyboards: followed, it would cut words wrongly in every exercise.
4. The API caches the field on the `languages` document, loads it at start and follows each new, deleted or promoted version. It keeps the rule in
   memory (`declareSpelling`), because the cuts are made in synchronous code shared with the browser.
5. The browser gets the rule with each sentence (`GET /learn/next`, `spelling`) and keeps it for offline play, so that the gap it proposes is cut as
   the server will check it.
6. A stored gap the new rule refuses is no longer played; nothing is deleted, so a mistaken change is undone by the next version of the record.

## Consequences

- Anyone with an account can change how words are cut in a language, as for its names or its grammar. The versions are kept.
- A second API process would need to load the rule again on a change: there is one today.
