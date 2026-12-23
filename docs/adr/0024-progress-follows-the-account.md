# ADR-0024 — Progress follows the account

- **Status:** **Accepted** on 2026-12-23; built.
- **Date:** 2026-12-23
- **Deciders:** Alan Kersaudy ("it should follow the accounts across several devices. So the user's
  individual progress should be stored in their PDSs", 22 December). The defaults below were taken in
  the build.
- **Amends:** ADR-0022 decision 18 (ratings are no longer kept in ArangoDB alone) and ADR-0023
  decision 14 and its default "what is added belongs to the learner session".

## Context

A learner is one anonymous browser session on the server, so a second device starts from nothing. The
API verifies no account (ADR-0002): it cannot tie a session to a DID, nor believe one it is sent. The
browser, though, can read and write its own account's PDS.

## Decision

### The record

1. **One record, `eu.leksis.progress`, key `self`**: level per language, languages hidden or shown
   again, courses added or removed, finished lessons. One record is one atomic write, and reading it
   costs one request. Practice days keep their own records.
2. **Not in it**: the attempts, the seconds heard of an unfinished lesson, the banner put away for the
   day, the recent exercises. The rating curve shows the rounds of the device's own session and ends
   at the common level.

### The exchange

3. **The browser carries the record**; the server never fetches it. `PUT /learn/me/progress` sends
   what the account holds; the server merges it into the session in one guarded write and answers with
   what the session then knows; the browser merges that with the record and writes it, on condition that
   the record has not changed since (`swapRecord`). The server still rates every answer.
4. **No account is attached to a session**, and `learners.did` stays null. The guarantee: **a request
   changes only the session whose secret it carries**. Someone may send a copy of another person's
   public record; it changes their own session and nothing of that person's.
5. **Two people on one browser have two sessions.** The browser keeps the session under the account's
   name. The first account to connect takes over what was done logged out, existing learners included;
   another account gets its own. Logged out, the browser goes on with the last account's session.

### Merging

6. **Two copies merge by themselves**, in any order and any number of times
   (`packages/types/src/progress.ts`), so a lost answer or a refused write needs no repair.
   - **Levels.** Rounds are counted per device, each raising only its own count. The copy that knows
     every round of the other stands. If each knows rounds the other lacks, the level is the mean of
     the two, weighted by those rounds. Adding up the two movements was rejected: two new devices
     that both find 700 would give 1,200.
   - **Hidden languages.** The last change wins, and a round played after a language was hidden shows
     it again. The times are the server's, so the devices' clocks do not matter.
   - **Courses.** The last change wins, so a course removed on one device goes on the others. Finished
     lessons are never lost; the earliest date is kept.
7. **A device's name in the record is random** and made for that alone. The session's key and secret
   are never in it. The number of devices used, and the exercises done on each, can be read from it;
   the notice says so (decision 10).

### A record can be edited by its owner

8. **A level taken up is a claim.** Its uncertainty is raised to the distance it moves the session's
   level, 200 at most (`takenUpRd`), and until it is confirmed its rounds do not move the ratings of
   the gaps, which everyone shares: one round per 20 points moved, 20 at most (`confirmPoints`,
   `confirmRounds`). Measured without that second rule, a forged 3000 pulled a gap four to six times as
   hard as a new session answering wrong. With it, it falls back by about 200 points a round before it
   counts. Recent success is also forgotten, so new gaps wait.
9. This limits a forged level; it does not prevent one. Its owner can show any number on their own
   page, and anyone could already answer wrong on purpose from a new session.

### Consent

10. **The notice of ADR-0023 now covers all of it**, and says that levels (hidden languages included),
    courses and finished lessons are public. Someone who agreed to practice days alone is asked again;
    until they agree, only days are written. It also says, in one sentence, that the number of
    devices and the exercises done on each are public (Alan, 23 December). That sentence was added
    before any release carried the notice, so nobody who had agreed needs to be asked again.
11. **A record already there means that its owner agreed** on another device: a new device does not
    ask.
12. **"Remove from my account" deletes the progress record with the days.** Each device keeps what it
    has. Another device that finds the record gone writes nothing back, and asks again. With no progress
    record, a saved day that is gone says the same; days left by a removal cut short are not taken as
    an agreement.
13. **A record that cannot be understood is never overwritten.** The practice days are still saved.

### As for `eu.leksis.practice`

14. The server does not index it, `/user/…` does not list it, "Delete all my records" keeps it, and the
    lexicon is not published as a schema yet.

## Consequences

- Rounds that confirm a level after changing device do not measure gaps: a few each time.
- Beyond 100 devices for one language, those that played least are forgotten from the count.
- Practice days done logged out follow the same rule as levels (decision 5): the first account to
  connect takes them, and after logging out they belong to the last account.
- If accounts are verified one day, a session could be attached to one, and this record would become a
  copy instead of the way across.
