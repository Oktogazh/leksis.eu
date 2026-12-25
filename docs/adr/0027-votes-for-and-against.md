# ADR-0027 — Votes for and against, weighted by level

- **Status:** **Accepted** on 2026-12-24; built; the screens are in ADR-0029. **Its consent parts are
  superseded by ADR-0032**: §4: no agreement is asked, logging in is enough.
- **Date:** 2026-12-24
- **Deciders:** Alan Kersaudy (`docs/plan/night/PLAN-translate-and-leaderboards.md`, section 1). What is marked
  *default* was chosen in the build.
- **Amends:** ADR-0026 §2 (the vote record; the interface's English), §3 (which version is shown) and §7
  (`standings`); ADR-0024 decision 4 (no account is attached to a session).
- **Supersedes, for corpora:** the formulas of `docs/design/weighted-voting.md`.

## Context

A vote compared two versions, and each account had a standing that moved when others settled a dispute. That
standing said nothing of whether the person knows the language, while the exercises measure exactly that.

## Decision

### 1. The record

- **`eu.leksis.vote` is for or against one text**: `text` and `vote` (`for` or `against`). One record per account and
  version (`voteKey`); an account votes on as many versions as it likes, and gives no reason.
- **Writing a version is its author's vote for it.** An account has one voice on each version: the last thing it
  said, whichever record says it. An author may vote against their own text.
- **Former votes** (`preferred`, and sometimes `over`) count as votes for the text preferred, and say nothing against
  the other. They are read as they are, from an account or from an app not up to date, and never written again.

### 2. The score

- **Weight = `10^(level / 400) − 1`**: 1 at 120, 4.6 at 300, 9.7 at 412, 16.8 at 500, 99 at 800, 315 at 1000. It
  is **1 while exercises have not settled the person's level**.
- **Score = votes for, less votes against**, to one decimal. The highest is shown and used in exercises. Between
  equals, the older one; a text that replaces its author's own has the age of the former.
- **Below 0, a version is neither shown nor used**, but kept, and votes can bring it back.
- When every version is below 0 the sentence is to translate again. In the corpus's own language its line stays
  (`rejected`), to verify and out of exercises: the other languages are read from it (*default*).
- **The texts of the files weigh 1**, like somebody without a settled level (*default*), on their latest text only.
  So a newcomer's correction waits for one agreement, and that of somebody at 300 shows at once.
- **One's own text is replaced at once** by one's next, until somebody else is for it.
- **The owner's choice** (ADR-0026) holds against the versions there were at that moment, unless it falls below 0
  (*default*). Those written later compete by their score.

### 3. Fixed when received, and the same at every replay

These two only agree if a replay never asks for anybody's present level. So:

1. **When a record arrives, the level its author has at that moment in that language is written beside it**
   (`contributions.level`, a whole number, or null when not settled). This holds for texts and for votes.
2. **It is never read again.** The same record received again (same `cid`) is left alone, whether from the firehose or from
   an account read again. A record its author changes, or deletes and writes again, is received anew.
3. **A score is computed from the stored records alone** (`tally` in `consensus.ts`, a pure function of one sentence):
   text, side, level, and the time the network announced each. Records are sorted by that time, then texts before
   votes, then address, and each sum is added in the order of the accounts. So neither the order in which they are
   read nor the number of replays changes a decimal.

`db:init` replays everything on each deploy. Records received before this ADR have no level: they weigh 1, for good.

**What a replay cannot give back:** no PDS knows the level somebody had. After losing the database, records read
again from the accounts get the level known on that day, which is null for everybody until they play again. As
for the owner's choices, only a copy of the database keeps them.

### 4. Whose level

- **The server's own rating, never the one an account publishes.** `eu.leksis.progress` can be edited by its owner:
  a level of 4000 would weigh ten billion.
- **So a learner session can be attached to an account**: `PUT /learn/me/account`, with the account check of
  ADR-0025 (`learners.did`). The app does it for those who agreed to it, and for them alone: the notice that asks
  whether to save one's progress says it since this ADR. Those who agreed before, or on another device, are **asked
  separately**; until they answer, their progress is saved as before and their votes weigh 1 (*default*).
- **That agreement can be taken back alone** (*added on 24 December, after a review*): "Make my next votes weigh 1", on the progress page.
  `DELETE /learn/me/weight`, on the account's word, clears `did` on every device and nothing else: the saved progress, the name and the
  leaderboards stay, and so do the votes already given. A "no" to the separate question does the same. A device that finds it taken back
  does not link itself again; its owner can, from the same place.
- **What a session was linked to is remembered** in `learners.leftAccount`, once votes, the name (ADR-0031) or the leaderboards (ADR-0030) no
  longer link it: so that what is hidden there stays hidden, that a level cannot be lent by unlinking first, and that the owner of a course
  is not counted among its learners. It gives no weight, name or place. "Remove from my account" erases it.
- **"Remove from my account" detaches all the sessions of the account**: `DELETE /learn/me/account`, on the word of the
  account itself, whichever browser asks. It comes before the record is deleted, and is tried again until the server has
  answered. A device that finds the record gone asks for it too. The guarantee of ADR-0024 stands: a request changes
  only the session whose secret it carries, except that detaching, which the account signs.
- **Settled** (*default*): an RD of 110 or less, no round left to confirm, in the session last played in that
  language. That is 15 to 60 exercises for most people.
- **A session that goes from one account to another**, or is removed from its account, has its levels to confirm again (20 rounds), so that one strong session cannot
  be lent to several accounts. A level taken up from the public record has to be confirmed too (ADR-0024).
- **Levels are moved by exercises only.** Writing and voting never move them, whatever becomes of a version. `standings`
  is no longer read or written; it is left in the database.

### 5. The difficulty of a sentence

One figure per address and language. The answers to its gaps come first: the mean rating of those played. Otherwise,
the **mean level of the lowest quarter** of the people who judged the text shown, for or against, its author included
(`sentenceVersions.difficulty`). Otherwise, what the corpus says. Everybody can judge an easy sentence, so a plain mean
would only give the mean of the community. Levels not settled are left out.

### 6. What there is to do

- `GET /corpora/work?language=&voter=`: for each public corpus, how many sentences are to write and to judge. To judge:
  a text nobody checked, or a sentence with several versions, unless this account spoke about each of them.
- `GET /corpora/judge?language=&corpus=&voter=&level=&order=&after=&not=`: one of them. Near the person's level (200 points)
  by the difficulty above, and **one in five from anywhere**, so that the first voter does not decide for good who sees a
  sentence. None near: one whose difficulty is unknown, then the nearest. `order=text`: the next near one in the corpus.
  `level` comes from the browser: it only chooses what is shown to it.
- `GET /corpora/written?author=&language=&corpus=&with=`: what somebody wrote, with its sentence in the first language of `with`
  that has it, its score and the text shown instead.
- A sentence's `versions` carry their `score`; `votes` are what the account said that counts, its own texts included, each with its
  address. What each weighs, and what a vote of that account would weigh now (`weight`), are told to the account itself
  only (ADR-0029, decision 9).
- `work`, `judge` and `write` are open to all and go through whole corpora: 3,000 calls an hour per address, all three
  together. The lines of the editions are kept in memory until they change, and at most 1,200 sentences are rated for one call, in a
  random order, first those that their corpus places near the level.

### 7. The app's English

It can be corrected by a record, like any text of the interface corpus, as long as it keeps the marks of the
code's text. `GET /interface/:tag` gives what was corrected in English with every language, and the app lays it over
the English it was built with. When the code's text changes, it says something else: the corrections of the former
one are set aside, as if the owner had chosen the new one (*default*).

## The upgrade

Nothing to run by hand: the deploy's `db:init` works every sentence out again. Rehearsed on 24 December on a scratch
database filled by the code of v0.40.0 with three corpora and 874 records (texts and votes in the former shape, some
withdrawn, one owner's choice), then upgraded twice and imported again. No record, version, sentence, link, exercise
or level was lost or changed; the second run and the import changed nothing; the 349 scores were the same when
counted apart from the raw records. Another text was shown for 30 of the 87 sentences, as the rule is another one.

Corrections of the app's English that were refused before are in the database, and now count.

## Consequences

- Somebody who plays without saving their progress on their account votes with a weight of 1.
- **A level can be worked out from a score** when one person alone has voted on a version: scores and voters are public,
  and the weight is fixed for good, so "Remove from my account" does not take it back. The same holds for the rating
  of a sentence with a single voter, which orders `judge` and is given with an exercise. The notices say so.
- Several accounts can still agree with each other, each with a weight of 1. Weights now limit it as soon as one
  person who knows the language votes.
- A person at 800 outweighs 98 newcomers, on purpose.
- With two versions at 0 or more, a sentence stays among those with several versions, and is offered to judge to
  whoever has not spoken about both.
- One sentence is worked out alone: the cost no longer grows with the disputes of a language (ADR-0026, last
  consequence).
