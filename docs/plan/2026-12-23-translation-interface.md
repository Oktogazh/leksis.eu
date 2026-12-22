# Plan: translating, correcting and voting

*23 December 2026. Status: **validated by Alan on 23 December (night), as amended below**: the section keeps the
name Store, and Alan adds Breton to FLORES himself. Built from
Alan's answers of 23 December to twenty questions. Goal: start translating FLORES into Breton from
the app on the morning of 23 December.*

Supersedes, for corpora, the rollout of `docs/design/weighted-voting.md`; its formulas are kept.
Amends ADR-0014 (example sentences never in the database) and carries out ADR-0022 §12.

## 1. The rule above the others

Leksis aims at millions of people. A newcomer sees **one sentence, one field, one button**.
Everything else is one tap away and never in the way. Playing is never slowed down or put at risk
by translating.

## 2. One kind of segment, two places for the original

**Every segment is the same document in the database, whatever it comes from.** What differs is
only where its original is kept, and that is one field, `origin`:

| Origin | Where the original is | If the database is rebuilt |
|---|---|---|
| Imported corpus (FLORES, the interface, `br-fluens`) | the corpus files: too heavy for a PDS | imported again |
| A person's translation or correction | a record on their PDS | read again from their PDS |
| A sentence in a dictionary entry | inside the entry's record, on its author's PDS | extracted again from the entry |

Screens, links and votes only ever see the segment. A **translation is a link between two
segments**, and it may join different origins: a FLORES sentence and a translation from a PDS.

**Correcting is translating a sentence into its own language.** One record serves both,
`eu.leksis.segment`: the text, its language, the sentence it renders, and the version it proposes
to replace, if any. A **vote** is `eu.leksis.vote`: the version preferred and the one it was
compared with. Both are public and belong to their author.

- An import never overwrites or archives a person's contribution.
- A person who deletes their record withdraws the text; the previous version comes back.
- FLORES has no Breton. **A person adds a language to a corpus from the app**, as a deliberate step
  before the first translation. Alan does it himself for Breton, in production, to test the whole
  path: nobody else adds it there, by script or by hand, before he does.

## 3. Which version is shown

1. **First translation of a sentence:** shown at once, marked "to verify". This holds for the
   interface of the app too, without waiting for a release.
2. **A new version of an existing text:** it waits beside the current one until someone else
   prefers it. Exceptions: you replace your own text at once as long as nobody else voted on it;
   the corpus owner can settle a dispute, or close the corpus to changes.
3. **Votes are weighted by the summer's formula.** Each contributor has a standing per language,
   starting at 1000. A new version starts 24 points under the current one; the vote of an equal
   moves the two 32 points closer, so **one agreement is enough between equals**. A vote counts
   less the further its author stands below the version. The standing moves only when others settle
   a dispute, never by publishing. With few contributors this is close to one person, one vote.
4. Nobody votes for their own version. All standings are computed from the public records, so the
   formula can change later without losing anything.
5. **A changed sentence** starts its exercises' ratings afresh, and its translations become "to
   verify". Every change counts as one to verify, spelling included.

The standing is not the learning level. Tying them is left for later (§6).

## 4. Screens

- **The Store keeps its name** (Alan: "Corpora" is a weird name for a repository of plugins). In
  each corpus: its languages, their progress, **Add a language** and **Translate**. The interface of the app is suggested first when it is
  incomplete in your language.
- **Translate:** the sentence, a field, "Save and next". The language you translate from can be
  changed (English or French, for example) and is remembered. Sentences come in the corpus's order,
  so that neighbours give context. "Skip" is always there. A draft survives closing the page;
  logging in is asked at the first save, and the text is kept.
- **Behind "More":** the neighbouring sentences, competing versions with "I prefer this one", the
  history, other languages side by side, comments.
- **A table** of the corpus, with a filter: to translate, to verify, disputed.
- **After an exercise:** a discreet "Improve", which opens the same panel for the sentence or its
  translation, then returns to the game.
- **"Which one is better?" after an exercise:** built, but switched off until translating works
  well by itself (Alan's remark on question 10).
- A text of the interface is refused if it loses a placeholder such as `{{count}}`.

## 5. Order of work (release 3)

1. **C1, data:** the two records, their indexing, the standings, reading routes, protection from
   imports, owner's powers. Every formula tested, rebuilding included.
2. **C2, translating:** the corpus pages of the Store, adding a language, the Translate screen, the table. Proven by adding
   Breton to FLORES and translating sentences on the local version only.
3. **C3, choosing:** competing versions, votes, history, side by side, "Improve" after an exercise.
4. **C4, comments**, which the corpus owner can hide.
5. **C5, release 3:** gates, tag, tests in production.

Release 3 goes out with C1 to C4. If C3 or C4 is not ready in the early morning, it goes out with C1
and C2, enough to translate FLORES into Breton, and the rest follows.

**Not testable from the Mac:** `pds.leksis.eu` refuses its login, so the first real translation
saved will be Alan's, in production.

## 6. After this

- The dictionary: example sentences extracted from entries as segments, with the same panel.
- Translating as a "next level" exercise in the learning flow, and choosing between versions there.
- The learning level counting in the weight of a vote.
