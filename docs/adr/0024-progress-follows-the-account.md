# ADR-0024 — Progress follows the account

- **Status:** **Accepted** on 2026-12-23; built. **Its consent parts are
  superseded by ADR-0032**: saving is no longer asked, and "Remove from my account" is replaced.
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
4. **No account is attached to a session**, and `learners.did` stays null (*amended by ADR-0027 §4: the session of
   somebody who agreed to it is attached to their account, for the weight of their votes*). The guarantee: **a request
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
    ask, except whether votes weigh by its levels (*ADR-0027 §4*).
12. **"Remove from my account" deletes the progress record with the days.** Each device keeps what it
    has. Another device that finds the record gone writes nothing back, and asks again. With no progress
    record, a saved day that is gone says the same; days left by a removal cut short are not taken as
    an agreement. *Since ADR-0027 it first detaches every session of the account, on every device.*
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

## Amendment — 2026-12-23: as many lessons as a course may have

Item E4 of `docs/plan/night/QUEUE-2026-12-23.md`. A course may have 1,000 lessons; the record held 500, and nothing
stopped a 501st from being written. That record could then not be read again, so the progress stopped following.

1. **The limit is the course's own** (`COURSE_LIMITS.lessons`), in the lexicon too. No field changes, and every record
   already saved stays valid. The lexicon is not published yet: once it is, a limit can no longer be raised.
2. **Lessons taken out of a course stay finished**, so a learner may have finished more than 1,000. The record then
   keeps the 1,000 finished last; the learner session keeps all.
3. **A page left open since v0.36.0** cannot read a record with more than 500 lessons in one course. It leaves it as it
   is (decision 13), still saves the practice days, and goes on after a reload.
4. **The size of a record is limited by the account's server**, not by the protocol, whose guide recommends 1 MiB at
   most. Bluesky's PDS accepts requests of 1,000,000 bytes since May 2026, and 153,600 before. A finished lesson
   takes 70 to 100 bytes: 1,000 fit everywhere, about 10,000 on a recent server.
5. **Beyond that, nothing is cut**: the server refuses (413), the record stays as it was, the practice days are
   saved, and the progress page says that the latest changes are in this browser only. It is tried again at each save.

## Amendment — 2026-12-23: logging out

Asked by Alan: after logging out, Learn could still be reached. Replaces the last sentence of decision 5, and the end of
the second consequence.

1. **Logged out, the browser is nobody's.** The account's session, its reserve and its unsent answers stay stored under the
   account's name, out of the pages. They are not erased, since answers given offline would be lost.
2. **Someone logged out who plays gets a session of their own**, and may add a course.
3. **At the next login that session joins the account's**, by the merge of decision 6, as another device would.
4. A login that could not be checked (offline, server down) is not a logout: nothing changes on the pages.
