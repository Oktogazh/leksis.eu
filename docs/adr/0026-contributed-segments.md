# ADR-0026 — One kind of segment, kept by its author

- **Status:** **Accepted** on 2026-12-23. Built: the records, the choice of the version shown, the
  reading routes, the screens to translate and to choose, and comments.
- **Date:** 2026-12-23
- **Deciders:** Alan Kersaudy (`docs/plan/2026-12-23-translation-interface.md`, validated on 23 December).
  What is marked *default* was chosen in the build.
- **Amends:** ADR-0014 (an example sentence is "never stored in ArangoDB": it will be a segment like any
  other, its original staying in the entry; built with the dictionary's turn) and the 2026-12-21 rule that no
  sentence of a corpus can be read outside play.
- **Carries out:** ADR-0022 §12 (translations are edges, one edition per language).
- **Amended by:** ADR-0040 (26 December): an original is worked on like any text, and its author can say that the meaning is the same; ADR-0029 (24 December), its screens; ADR-0027 (24 December): the vote record of §2, all of §3 but its points 5 and 6, `standings` in
  §7, and the interface's English, which a record can now correct.
- **Supersedes, for corpora:** the rollout of `docs/design/weighted-voting.md`. Its formulas are kept.

## Decision

### 1. One document, three places for the original

Every sentence is a `segments` document. Its `origin` says where the original is: the corpus files, or
`origin.record`, a record on its author's PDS. A sentence of a dictionary entry will be the third case.
Screens, links, exercises and votes see the segment only.

### 2. The records

- **`eu.leksis.segment`**: a text, its language, the sentence it renders (`renders`), and the text it
  proposes to replace (`replaces`). Correcting is the same record in the sentence's own language.
- **`eu.leksis.vote`** (*replaced by ADR-0027 §1*): the text preferred and the one it was compared with (`over`). Without `over` it says
  that the only version is right (*default*: something had to end "to verify" when nobody disagrees).
- **One vote record per account and pair of versions** (*default; per version since ADR-0027*). Its key is worked out from the sentence and the
  two texts in either order (`voteKey`), so sending it again or changing it writes over the same record, and
  taking it back deletes it. Votes on versions settled earlier are left alone: they made the text shown.
- **A sentence is named by corpus, number, and the text that was read.** The number survives a new import;
  the text says what it was about to a reader without Leksis, and tells when it has changed since.
- **A version is named by its text, not by a link.** Imported texts have no address to link to, and an
  author cannot collect votes and then change what they were for. The same text written by a second person
  is their agreement with it.
- One line, 2,000 characters at most. An interface text that loses a mark such as `{{count}}`, or adds one,
  is refused. The interface's English can be corrected too (ADR-0027 §7).

### 3. Which version is shown

**Points 1 to 4, and the two differences below, are replaced by ADR-0027:** versions no longer play games against each
other, they have a score, and standings are gone.

`apps/api/src/contributions/consensus.ts`, one pure function that replays the records in order.

1. A first translation is shown at once, to verify. One other person who agrees verifies it.
2. A person's own text is replaced at once by their next one, as long as nobody else voted on it.
3. Otherwise a new version starts 24 points under the current one, and waits. The vote of an equal moves
   the two about 33 points closer, so one agreement shows it, and one vote for the current version ends the
   dispute.
4. A standing per account and language starts at 1000 and moves only when others settle a dispute. Nobody
   votes for their own version, and an account weighs once on each version.
5. The owner of the corpus can choose a version, which moves no standing, and can close the corpus: what
   others send meanwhile is refused for good. Both go through the account check (ADR-0025).
6. When the source changes, what was made from it is to verify again. It stays shown, and stays a hint.
   Its state comes back if the source does. A changed text is a new segment, so its exercises start afresh and
   the old ones are no longer drawn.

Two differences with the design note. Its decrement `K·(1 − E(voter over against))` grew as the voter stood
lower, against its own table: `K·E(voter over against)` is used. And a first version starts at its author's
standing, not 400 points under: the plan gives new versions one handicap only.

**The time of a record is when the network announced it**, not what it says: otherwise a version dated in the
past would count as the first one.

**What a vote will do is said before it is given**: `GET /corpora/:corpus/sentences/:address?voter=<did>` replays
the same function with that vote added, on this sentence and with the standings of the moment. Without `voter`,
for an account that never voted. It is a forecast: a vote arriving in between can change it.

### 4. Adding a language

`PUT /corpora/:corpus/languages/:tag` writes an empty edition and nothing on the account (*default*). Any
account may, on an open corpus; on a closed one, its owner. An account may have five languages still empty.
A sentence received for a language not added yet adds it, which is what a rebuild needs. A vote does not: it waits
for the text it names. An account's sentences may add 20 languages within a day (*default*).
Until then the API answers for that language with every sentence still to translate (`added: false`), so
nobody waits for the addition, or logs in, before their first sentence.

### 5. How soon it shows

Records are never sent to the API: they are written on the PDS and come by the firehose. Measured on
23 December on Bluesky posts: half within 1.9 seconds of being written, nine in ten within 3.9. For its author the
app shows the text at once, keeps it, and asks `GET /corpora/contributions?uri=…` what became of it. If the
firehose is late, nothing is lost: the text is on the PDS and stays shown from the browser. Fetching the
record at once from the PDS was left out: it would make the API request addresses chosen by others.

**Limits** (*default*), as anyone can write such records: 50 per account on one sentence in one language, votes
included, and 1,000 within ten minutes. The next ones are refused, and their author is told. The corpus of a private
plugin takes only its owner's. While the database does not answer, the consumer waits and keeps its place.

### 6. Imports, `db:init`, rebuilding

- **An import never writes on a sentence people wrote on.** The files' new text joins the versions: shown if
  the files' former text was, waiting otherwise. An import may run while records arrive.
- **`db:init` works everything out again** from the stored records, so changing a rule needs no migration.
- **After losing the database:** `db:init`, the imports, then `npm run contributions:rebuild`, which asks a relay
  for the accounts that hold these records and reads them from each PDS.
- **Not on any PDS:** the owner's choices, the closings, the comments they hid, and languages still
  empty. Only the database has them.

### 7. What is kept

`contributions` (a copy of each record), `sentenceVersions` (one per sentence and language people wrote on:
versions, history) and `standings`. A deleted record leaves only its address and the date, so that an
older event does not bring it back. Its text is no longer served, but its archived segment stays, as the
exercises played on it refer to it.

### 8. Comments

- **`eu.leksis.comment`**: plain text (1,000 characters, line breaks kept), the language discussed, and the sentence it is
  `about`, named as in the other records. No replies, no markup, and an address in it is not a link.
- **Kept apart**, in `comments`: nothing is computed from them, they add no language, and imports and `db:init`
  do not touch them. `contributions:rebuild` reads them again with the rest.
- **The owner of the corpus can hide a comment**, through the account check. It is then served to the owner
  alone, not even to its author, and stays hidden if its author edits it, or deletes it and writes it again under
  the same key. The record itself is on its author's PDS, where anyone can read it: Leksis shows another
  person's comments under their sentence only, not in the list of what they published.
- **20 comments per account within ten minutes** (*default*), counted at indexing by the time of the records. The
  next ones are refused, and their author is told.
- A closed corpus still takes comments (*default*): they change no text.

## Consequences

- The sentences of public corpora can be read again, by anyone: translating needs them. A learner can find
  answers there. Those of a private plugin stay closed.
- Anyone with an account can have a first translation shown, in the app's interface too. The answers are another
  person's version, the owner's choice, and closing.
- With several accounts, one person can agree with themselves. Weights limit it only once others have settled
  disputes. Accepted for now, as in the design note (§4.1).
- After losing the database, the comments the owner had hidden come back with the others, to hide again.
- After a rebuild, records carry the time they give themselves, so someone could then pass for the first.
- A correction of a source used by 204 languages takes 0.7 s, during which other records wait.
- A vote is weighed against every disputed sentence of its language: to be revisited at tens of thousands.
