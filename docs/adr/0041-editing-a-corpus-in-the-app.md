# ADR-0041 — The owner of a corpus edits it in the app

- **Status:** **Accepted** on 2026-12-26; built.
- **Date:** 2026-12-26
- **Deciders:** Alan Kersaudy asked for it: see the sentences of the Breton course and remove the redundant ones by hand, in Teach. What is
  marked *default* was chosen in the build.
- **Amends:** ADR-0038 §4 (only a sentence added in the app, that nobody wrote or voted on, could be removed).

## Context

Teach let the owner of a corpus add sentences, and see those only. The sentences of the files could not be removed there. Removing one from the
database alone would not last: every deploy imports the corpora again.

## Decision

1. The page of a corpus in Teach shows **all its sentences**, with their translations and pages, a search, and three lists: all, added here, removed.
2. **Any sentence can be removed**, from the files or not, contributed to or not. The page says so before removing one people wrote on. *Default.*
3. A removal is **kept with the corpus** (`corpora.removed`: the address, when, and the line each language had). An import leaves these addresses
   out. Segments and links stay with `current: false`; records, votes and `sentenceVersions` are not touched.
4. It can be **put back**: the lines come back, then what people said is worked out again, with what they withdrew meanwhile. *Default.*
5. A lesson that names a removed sentence stays valid (`practiceCorpora` still knows its address) and plays and counts the others. Otherwise the
   import of the courses would stop the deploy.
6. Rewriting a sentence is what it already was, a new version in Translate; the page links to it.

## Consequences

- The files still hold what was removed: they and the app differ until somebody edits the files.
- A new sentence or vote sent for a removed sentence is refused as for one that does not exist.
- As the sentences added in the app, the removals are in the database only: its backup is what keeps them.
- The sentences written in the lessons of a course are still edited in the lesson.
