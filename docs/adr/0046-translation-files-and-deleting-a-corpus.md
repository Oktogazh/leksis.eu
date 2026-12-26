# ADR-0046 — Translations from a file, and deleting a corpus

- **Status:** **Accepted** on 2026-12-26; built.
- **Date:** 2026-12-26
- **Deciders:** Alan Kersaudy asked for both: a whole JSONL file of translations for a corpus that is there, and a way to delete a corpus when something is wrong. What
  is marked *default* was chosen in the build.
- **Amends:** ADR-0022 §11 ("nothing is ever deleted"), ADR-0041 (what an owner takes out can be put back), ADR-0042 (files came as a whole plugin only).

## Decision

1. **The page of a corpus takes translation files**, one for each language, named after it, in the lines of the corpus format. `POST /corpora/:corpus/files` checks them against
   the corpus and says what they bring; `check: false` alone writes. Its owner may, whoever may add a plugin.
2. **A file adds and corrects, it never takes away**: a sentence it does not name keeps its translation. What people wrote stays beside the file's text, and votes decide, as with an import. The
   language belongs to those added in the app, so adding the plugin again without it leaves it there. *Default.*
3. **The language of the corpus is refused**: its sentences are edited on the page, or with the whole plugin. *Default.*
4. **An owner deletes a corpus, or a plugin with its course, from Teach.** The server first counts what goes: sentences, languages, texts and votes and comments of people, lessons, learners.
   Then it deletes in one transaction: texts, links, gaps, what was worked out, the copies of people's records, the course with its versions and drafts.
5. **The plugin goes with its last corpus**, unless it has a course. *Default.*
6. **What stays:** the records on people's own servers, the exercises they did and their levels, their progress in lessons. Translations and votes on a deleted corpus no longer count in the leaderboards.
7. **Refused** while the lessons of a course that stays practise on the corpus, for the app's own texts, and for the sentences written in lessons.
8. **The same name can be used again, and starts empty.** The copies of the records are erased, not kept for a return: the new corpus may have another sentence at the same address. *Default.*

## Consequences

- A corpus of the repository comes back at the next deploy: the question before a deletion says so.
- `contributions:rebuild` reads the records of people again, and would give them back to a corpus of the same name.
- A learner whose course was deleted no longer sees it in Learn.
