# ADR-0044 — Every version is an option, and no corpus is ever finished

- **Status:** **Accepted** on 2026-12-26; built.
- **Date:** 2026-12-26
- **Deciders:** Alan Kersaudy, on using Judge with FLORES ("0 to write, 0 to judge", 100 %). What is marked *default* was chosen in the build, at their request for §3.
- **Amends:** ADR-0026 §3 (one's next text replaced one's former one), ADR-0027 (below 0 set aside; the owner's choice), ADR-0028 and ADR-0029 (what there is to judge
  and to write), ADR-0034 and ADR-0040 §1 (a page without a button when all is verified).

## Context

Several versions sent by one person for one sentence showed in the history and not in Judge: each took the place of the one before. A corpus whose files are
verified had nothing to judge and nothing to write, so nobody could improve it. And sentences came back to people who had judged them, until they had voted
on every version.

## Decision

1. **A version stays an option as long as somebody holds its record.** A later text of the same author, a low score or the owner of the corpus take none out. The best score is
   shown; between equals, the older one. Two statuses stay apart from the options: `superseded`, for a text that only the files had and have replaced; `set-aside`, for what
   was written on a text of the app that its code has changed since. What owners chose before v0.53.0 is kept in the database and no longer read.
2. **To judge: every sentence with a text, until this account has said something of it**, a vote or a version. It comes back only when somebody else writes another version
   after that. **To write: those without a text, and once there is none, those that have one**, unless this account wrote a version. A corpus's page always
   offers one of the two.
3. **Which one comes** (*default*): one in five from anywhere; otherwise a kind is drawn with odds 8, 4, 2, 1 (close versions, several, one unchecked, one checked), then the
   corpora that go first, then the person's level. The page `choosing-sentences` of the docs says it whole, with the numbers of `CHOICE`, which the API runs with.
4. **Deleting the record is what removes a version.** The API then deletes the segment, its `translations` links and its exercise, unless somebody else wrote the same text: the
   segment is then theirs. Attempts, points and levels stay. `db:init` removes what earlier deletions had left. Sentences of the files have no record: their owner takes them out
   in Teach (ADR-0041), and can put them back.
5. **Below 0, the best version is still shown and judged; it is not used in exercises** (*default*). To hide it would leave the sentence with nothing to judge, against §1.
6. **Write says that a sentence has a text, and shows it on demand** (*default*): ADR-0029's rule that nobody else's version is shown uninvited holds.
7. **Correcting a text votes against it, one's own included**, since the corrected one no longer goes away by itself.

## Consequences

- "To judge" is large, and personal: the whole corpus on the first day. It counts what is left for one account.
- `EditionRow.rejected` now goes with any language, not only a corpus's own.
- The history says "first text", "highest score" or "came with the corpus"; `own` and `owner` are gone from `SentenceChange.why`.
- An exercise that is open while its text is deleted ends as one contested meanwhile does: the answer is judged on the device, and not rated.
