# ADR-0030 — Leaderboards, for those who chose to appear

- **Status:** **Accepted** on 2026-12-24; built. **Its consent parts are
  superseded by ADR-0032**: everybody who logged in is listed, nobody asks to appear.
- **Date:** 2026-12-24
- **Deciders:** Alan Kersaudy (`docs/plan/night/PLAN-translate-and-leaderboards.md`, section 5, and drawing 7A). What is marked
  *default* was chosen in the build.
- **Amends:** ADR-0024 and ADR-0027 §4: "Remove from my account" also leaves the leaderboards. ADR-0003: the consumer now reads the
  network's announcements about accounts, for this alone.

## Context

Six lists were decided: global rating, fill the gap, translations, most exercises, most progress, most votes; by language, over a week, a
month or all time. Two rules come with them: nobody appears without having chosen to, and one's own place always shows, to oneself
alone if one is not listed. Until now what somebody plays was public only through their own PDS record, if they saved it.

## Decision

### The choice

1. **Appearing is a choice of its own.** Saving one's progress, or letting one's votes weigh by one's level, says nothing about it. It is
   made by one button on the page of the leaderboards, under what becomes public: the name of the account, and by language the level, the
   progress, and how many exercises, translations and votes, what was done before included (*default*). Nothing else ever asks.
2. **It is a document in `leaderboardMembers`**, one per account, written only by `PUT /leaderboards/me` with a token signed for that very
   method (ADR-0025). A session alone, or a token for anything else, is refused. The collection is created empty: no agreement
   given before is carried over.
3. **The browsers of an account carry its DID in `learners.board`**, not in `learners.did`, which is about votes. A browser is
   attached when its owner, logged in and already listed, opens the leaderboards (`GET /leaderboards/me`); that call never makes a member.
   A session counts for one account at a time.
4. **Leaving takes effect with the next answer.** `DELETE /leaderboards/me` removes the document and every link, on the account's word, from any
   browser. "Remove from my account" (`DELETE /learn/me/account`) does it too. Who is listed is read again for each answer, and no
   answer may be kept (`no-store`).
5. **A deleted account leaves; one deactivated or suspended is not listed until it is active again.** Jetstream sends these announcements
   for every account whatever the collections asked for; until now they were dropped. One missed while the API was stopped longer than
   the network keeps its events leaves the account listed under "an account".
   An announcement is made once: like a contribution, it waits for the database and is tried again. Should one still be missed, asking
   to appear again is enough, since the account's word proves that it is in use, and the page never says "listed" of an account that is not.

### What nobody learns

6. **Places are counted among those listed.** Others leave no gap, no tie and no total; the answer never says how many are
   listed, nor that the list was cut (50 rows, *default*).
7. **One's own place** is one more than the number of listed people above, told by `GET /leaderboards/me` to the holder of the session or of the
   account's token. It takes no DID: nobody's place can be asked for by another.
8. **Languages hidden on the progress page of any device linked to the account are in no list** (*default*), at once, "all languages" included.
   Linked: by `board`, `did` (votes) or `named` (owners of courses), or by one of them before (`leftAccount`, ADR-0027 §4). Only `board` counts
   exercises. **A device linked in none of these ways is unknown to the server**: what is hidden there stays in the lists until it is hidden on a linked
   device too, or arrives there with the saved progress (ADR-0024). The text of the choice and the docs say so. One rule for the lists and for
   the owners of courses (`hiddenByAccount`).
9. **Names are not stored.** The browser reads each handle from the account's own server, so one that changes is right at the next visit.

### What is counted

10. **Everything is worked out from what is already kept**: the log of the exercises (`attempts`), the levels, the sentences and votes
    received. No figure is stored, so none can be wrong for long or left behind by somebody who leaves.
    - *Rating*, *fill the gap*: the level as votes see it (settled, ADR-0027), of those who played in the period. It is today's level, not that of the
      period: levels of the past are not kept by period. Fill the gap being the only rated exercise, both lists are equal, and the page says so.
    - *Exercises*: rated rounds that stand. Those claimed by an account's record are not counted, since anyone can write that record.
    - *Progress*: from 20 exercises in the period, in one language. The least of the sum of the rounds and of the whole way from the first to the
      last, so that a level taken up from another device is no gain, nor the same way done on two devices. Only a gain is listed.
    - *Translations*: distinct sentences whose text one was the first to write and that is not below 0. *Votes*: versions voted on, but one's own.
      Private plugins are left out of both.
11. **All languages**: levels and progress are those of the best language, named in the row; the rest is added up (*default*).
12. **Equal figures share a place** (1, 2, 2, 4), compared as they are shown, whole.
13. **A week begins on Monday and a month on the 1st, at midnight UTC** (*default*): the same moment for everybody, or one list would not be one.
14. **Exercises are known since 21 December 2026** (v0.31.0). The page says so whenever the period began before.

### Cost

15. Figures are kept in memory by period and account for a minute, or twenty times what counting took if that is longer; an account that
    joins or adds a browser is counted alone. Indexes: `attempts [learner, receivedAt]` and `contributions [did, at]`, already there, and
    `learners [board]`. On 2,000 rounds of 70 people: about 10 ms to count, 1 ms afterwards. Nothing larger was tried.
    Routes take 3,000 calls an hour per address, changes 400.

## Consequences

- Someone listed shows their level by the week: their absence from a week's list also says that they did not play. The text of the
  choice says "by week, by month and in all".
- Another device that finds the progress record gone calls "Remove from my account" by itself (ADR-0024). If its owner had asked to appear again
  meanwhile, that takes them off. It errs on the side of not listing; one press brings them back.
- Several accounts of one person are several rows. The levels of a session lent to another account leave the first one's.
- A new learner's first weeks count as progress, while their level is being found.
