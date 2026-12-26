# ADR-0031 — Who follows a course, for its owner

- **Status:** **Accepted** on 2026-12-24; built. **Its consent parts are
  superseded by ADR-0032**: §3 and §4: a name follows the login, without an agreement of its own.
- **Amended by ADR-0039:** a learner is an account; the numbers (§9 to §11) are gone.
- **Date:** 2026-12-24
- **Deciders:** Alan Kersaudy (`docs/plan/night/PLAN-translate-and-leaderboards.md`, item 6, and drawing 8A). What is marked
  *default* was chosen in the build.
- **Amends:** ADR-0024 and ADR-0027 §4: "Remove from my account" also takes the name away. ADR-0025: one more owner's route, the first
  that shows something about other people. ADR-0030 §5: what the network says of accounts now also serves this.

## Context

The owner of a course is to see its learners: the last lesson reached, the last visit, the rating. Alan decided that learners
are named when they save their progress on their account, and numbered otherwise. Those who had saved it were never told that somebody
would see their name.

## Decision

### Who reads

1. **The plugin's owner alone.** `GET /editor/:plugin/learners` goes through the same check as the rest of the editor: a token signed by the
   account for that very method, whose DID is compared with the owner in the database. Nothing the browser says about itself counts. There are no
   collaborators: anybody else is refused, 403. Nothing may be kept (`no-store`).
2. **The course as published.** One never published has no learners; a deleted one is not found.

### Who is named

3. **A name is an agreement of its own**, in `learners.named`, written only by `PUT /learn/me/name` with a token signed for it. Neither
   `learners.did` (votes) nor `learners.board` (leaderboards) is enough. The notice that asks to save one's progress says what the owner sees, and its
   yes covers it. **Those who agreed to an earlier notice, or on another device, are asked apart** (*default*, as for votes in ADR-0027), once
   they follow a course; until then they have a number. Tabs still open on v0.40.0 never call the route.
4. **It goes at once**, on every device: hidden from the progress page (`DELETE /learn/me/name`), "Remove from my account", an account deleted, deactivated or
   suspended, a session taken by another account. A browser that finds the name gone does not give it back: it takes that for a no,
   which can be changed on the progress page.

### What is shown

5. **Those who added the course** and did not remove it (*default*). Opening a lesson without adding the course lists nobody.
6. **One line per person**: sessions of one account are one, by `named` or `did`. The furthest published lesson opened or finished; the day, in UTC and without
   the hour, of the last lesson or exercise in the language taught; the level last played, absent if the language is hidden on any device linked to the
   account, whether it follows the course or not (the rule of ADR-0030 §8; a device linked in no way is unknown). "This week"
   begins on Monday, as in the leaderboards.
7. **The owner's own sessions are left out**: those linked to the account in any way, and that of the browser that asks.
8. **1,000 lines at most**, the last to come first; the totals count everybody. The page shows 50 at a time, and asks each account's own server for its handle.

### Numbers

9. **A number stays and is never given twice.** `courseLearnerNumbers` holds one document per course, written when its owner reads the page.
   New numbers are drawn in any order, since the order of arrival would tell something.
10. **Taking a name, or losing it, ends a number for good**: were the old one given back, the owner would know whose it was.
11. **Nothing that identifies is sent for a number**: no DID, no session key, no hash of either, no hour. **The rating is rounded to 50** (*default*),
    since the exact one could be looked for in the public progress records and the leaderboards.

## Consequences

- **A number is not anonymity**, and the docs say so. In a course with few learners the owner can see a number go as a name comes, or compare lesson, day and
  rating with public progress records, which list courses and lessons with their dates.
- Somebody who uses several devices without linking them counts several times. The owner's own visits, logged out in another browser, count as a learner's.
- Reading goes through all `learners`: fine for thousands, to be looked at again beyond that.
- An account that comes back after a deactivation has a number until its learner shows the name again.
- What an owner noted cannot be taken back; the question says so.
