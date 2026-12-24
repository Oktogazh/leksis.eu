# Plan for the day run: Translate, leaderboards, learners

*23 December 2026, amended and **approved by Alan on the 24th** ("Now I validate all the screens"), as a day run. Drawings:
`mockups-2026-12-24/` (10E, 10F, 5K, 6J, 9C, 7A, 8A, 11-flow), for phones. Everything marked "proposed" below is approved with it.*

## Order of work

One item at a time, each leaving master deployable. If the run is too short, the last items wait. **A release (tag) comes after item 4 and at the end**, each when its gates pass.

| # | Item | Done when | Status |
|---|---|---|---|
| 1 | Votes for and against, weighted by level (below) | replaying the same records always gives the same scores | done |
| 2 | Gap choice: sentence first (below) | the simulations keep success between 65 and 85 % | done |
| 3 | Translate: home, write, correct from Play (the flow, below) | a first translation is sent from a phone, offline too; from Play and back, the exercise is as it was | done |
| 4 | Translate: judge, and your history | a vote moves the score of that version only, and nobody's level | done |
| 5 | Leaderboards, for those who chose to appear | nobody is listed without having said yes | done |
| 6 | Learners screen in the course editor | only the owner can read it; code set aside in `set-aside/learners-screen.patch` | done |
| 7 | Edit a language's keyboards in the app, and keep the last one for playing offline | today they can only be written in the record itself | done |
| 8 | Docs and texts in English and French, whole test set, report | the release gates pass | done |

## 1. Validity of sentences, by weighted votes

Alan's model of 24 December, in the afternoon. It goes back to the white paper (score = votes for less votes against, valid above 0,
several valid versions at once) and replaces the games between two translations of ADR-0026: an amendment is written with the change.

- **One language at a time.** One improves the Breton sentences. The other languages only help to know what the sentence should mean, and
  there may be none: correcting the interface's English works the same way (today the code's English cannot be corrected by a record: to lift).
- **One level per person and language, moved by the exercises only.** Writing and voting do not move it.
- **A vote is for or against one version**, on as many versions as one likes. Its weight is the white paper's `10^(level/400) − 1`:
  level 120 weighs 1, 300 4.6, 412 9.7, 500 16.8, 800 99, 1000 315. It is fixed when the vote is received.
- *Proposed:* until a person's level is settled by exercises, their vote weighs 1. Without it, a new account would weigh 4.6.
- *Proposed:* writing a version counts as the author's vote for it, so that it starts above 0.
- **The score of a version** is the sum, with one decimal. Versions are sorted by it. The highest is shown and used in exercises; below 0, a
  version is neither shown nor used, but kept.
- A vote against gives no reason: "Write a better one" is the answer (one screen less). A sentence that is correct but says something else is voted
  down like any other.
- The vote record changes: for or against one text, no longer one text over another. Former votes count as votes for the text preferred.

### Difficulty of a sentence, from those who voted

- **One difficulty per address and language**, taken from the voters of its highest version. It is the sentence's rating in section 2.
- **Which figure, to choose.** Alan proposes the mean level of the voters. Simulated on 400 people (mean level 650), eight votes a sentence, each
  person voting only on what they understand:

  | Real difficulty (range) | Mean of the voters | Mean of the lowest quarter |
  |---|---|---|
  | about 200 (100 to 300) | 701 | 407 |
  | about 600 (500 to 700) | 871 | 650 |
  | about 1000 (900 to 1100) | 1160 | 990 |

  Everybody can judge an easy sentence, experts included, so its mean is that of the community. *Proposed:* the lowest quarter.
- Once gaps of the sentence have been played, their own ratings, which come from real answers, count first.
- **Sentences to judge** are chosen near the level of the person, by that difficulty; *proposed:* one in five is drawn from anywhere, so that a first
  voter does not decide for good who sees the sentence.

### The flow (`mockups-2026-12-24/11-flow.png`)

As few screens as possible, all alike (Alan): a home, Write, Judge, Yours, and the settings.

- **Home** (10E): the languages, then the corpora with what is left to write and to judge, "Any" first (every corpus together). The
  settings (10F) open from it as a panel on the right, over the home, closed by its cross, Escape or a tap beside it: difficulty, order, languages shown to help. They are remembered.
- **The same bar on top of Write, Judge and Yours**: "‹" to the home, the language and the collection, the three tabs. A draft is kept.
- **Write** (5K), one screen for every case: the field, then the other languages, and all those that have the sentence behind "more
  languages". Nobody else's version is shown. The field is empty, or holds the text to correct when one comes from Play.
- **Judge** (6J), one screen too: the versions, best first, each with thumb up, score, thumb down. **Send always leads to it**, on the sentence
  just written, one's own marked "yours". "Write a better one" opens Write on the same sentence. Then "Judge another" or "Write another", the first
  choice being what one was doing.
- **From Play**, "The sentence is wrong" and "The translation is wrong" open Write on that text. As long as one came from Play, the top left
  of the bar reads "‹ Back to Breton practice" (the language's name) instead of the language and the corpus, in Judge after Send too. It and Play, in the top
  switch, lead back to the end of the exercise, exactly as it was. This replaces the window over the game (T-10).

## 2. Gap choice: sentence first

Asked by Alan. In this order:

1. A stored gap in the range: within 70 points of the target, which is the learner's rating less 200. As today.
2. Otherwise, **a sentence that has no gap yet and whose own rating is within 90 points of the target**, the closest first. A gap is
   made in it, and **the sentence's rating is the gap's first rating**.
3. Otherwise, a random sentence, and a random gap that prefers few letters, as now.

**Why 90.** The aim is 76 % of right answers, and 65 to 85 % is the band the simulations already hold us to. On the rating scale, 65 %
is a gap 108 points under the learner and 85 % one 301 under. Around the target of 200 under, that leaves 92 points on the hard side
and 101 on the easy side. 90 is the largest round distance that stays in the band on both sides (65 % to 84 %).

**Why more than the 70 of stored gaps.** With 70, more learners would fall to step 3, where the difficulty is only guessed from the
number of letters. A sentence rated by votes says more than that guess, so it is worth going a little further for it.

**What to watch.** A gap of one letter and a gap of a whole word would start at the same rating in the same sentence. The first rounds
correct it, since a new gap moves fast. If the simulations leave the band, the start is shifted by the letters hidden, and the
report says so.

**Set again after the three steps of 24 December.** A gap found with the translation costs nothing any more, so ratings settle higher and
the first try succeeds less often than aimed at: about 61 % instead of 76 % if half of the misses are found with the translation
(computed, not measured). Measure it on the simulations with that rule, then move the target. **Failing a gap** at a relevance of −3, whatever
the number of rounds, would also remove the most played ones over time: use a share of the rounds instead.

## 5. Leaderboards

- Six lists: global rating, fill the gap, translations, most exercises, most progress, most votes; per language, by week, month or all.
- **Nobody appears without having chosen to.** Most progress asks for 20 exercises in the period, so that one lucky round does not win.
- Your own place always shows, to you alone if you are not listed.

## Decided by Alan on 24 December

- **Learners**: named to the owner of a course when they save their progress on their account; numbered otherwise.
- **The run commits and pushes to master, without a branch, and publishes a release at the end**, once the gates pass.
- **An exercise that needs its translation is not relevant** and brings no points.
- **Screens are drawn for phones only.**

## Settled with the approval

- Learners: 8A. Leaderboards: 7A.
- The difficulty of a sentence comes from the lowest quarter of its voters.
- Votes never move a level, not even when a version falls below 0 or comes first.

## Limits of the run

- Commits and pushes to master, no branch; release tags as said above (Alan, 24 December). Gates: the learning rows of `leksis-testset`, and
  `docker compose build api web`. Then watch the deploy and test on leksis.eu, logged out.
- The repository is public and holds the system only: no corpus, course or one-off data script is added. Moving the existing data out waits for Alan's answer.
- Never: edit `docker-compose.yml`, `Caddyfile` or `.github/workflows`; delete or rewrite production data; commit `docs/plan/fluens/` or
  `docs/plan/2026-12-21-fluens-in-leksis.md`.
- Former votes and contributions must survive the change of the vote record: rehearse it on a scratch database first.

## The report, on Alan's board

- Once the work is done, the run updates the page "Update" (`p7`) of the board "Leksis × Elo: plan and maps"
  (artifact `6431e14a-23b3-4e8c-9ac2-d774cda7d763`), besides the report in this folder.
- **Alan has not finished reading the report of 22 and 23 December that is there.** Unless he tells the lead that he has read it, the new
  report is merged into that page: what is there stays, marked with its date, and is corrected only where the new work makes it untrue.
  If he says that he has read it, the new report replaces it.
- Read the board's own instructions (its `SKILL.md`) first, and change no other page.

## Log


- 24 Dec, 15:06 (Paris): run started. Usage: week 0 %, 5-hour window 1 %. The keep-awake tool was not available.
- 24 Dec, 15:40: item 1 done except the browser check (9ddcf27). Upgrade rehearsed on 874 old-shape records, nothing lost.
  Default to confirm: only people who save their progress on their account vote with more than 1.
- 24 Dec, 15:40: **blocked, needs Alan**: the app refuses to start the preview servers (`api`, `web-local-api` and the stand-in ones), because
  their approval cannot be asked in a scheduled run. Not worked around. The code goes on with tests without a browser; **no release until the servers
  are approved** and the browser checks of the test set have passed.
- 24 Dec, 16:20: item 2 done except the browser check (3a30704, ADR-0028). Target now 300 under the level. First-try success simulated after round 100:
  68 to 73 % with translations (57 to 61 % before), 75 to 83 % without. Assumes that half of the misses are found with the translation; at 70 % it
  leaves the band (56 to 63 %). It also leaves it between rounds 10 and 50 where no gap has been played yet (about 55 to 65 %), and from level 900 up in languages
  without ratings (over 93 %, as before).
  Question for Alan: a settled win brings about +5 points, below the 8 asked for on 23 December. Left as it is.
  Browser checks to do: C-07, C-08, C-20, C-21, K-15, K-18, Play online and offline, the docs pages `exercise-settings` and `rating`.
- 24 Dec, 16:43: item 3 done except the browser check (9a90463, ADR-0029); the whole flow is tested without a browser, offline included.
  Limit: a page reloaded offline has no new sentence to offer; texts already written are kept.
  Browser checks to do, on a phone size and a computer: T-02, T-03, T-06, T-09, T-10, T-18, C-14, the field above the open keyboard, right-to-left, the switch in French.
- 24 Dec, 16:55: item 4 done except the browser check (5d1605f). On a scratch database, a vote moved the score of its version only, and no level.
  Browser checks to do: T-02, T-05, T-06, T-07, T-10, T-19, T-20, a real vote, offline and back, light and dark, a screen reader.
- 24 Dec, 16:55: first release blocked by the browser checks. The review of items 1 to 4 and the image build are done now all the same.
- 24 Dec, 17:02: items 1 to 4 reviewed as a whole by a worker that had written none of it: six findings, two to fix before a release. All six go to a fix worker.
  Typecheck, lint, tests and the image build of `api` and `web` pass. The review's load test stopped the local database; it has been started again.
- 24 Dec, 17:21: the six findings fixed, each with a test (7a7edee). The local database is well. The image build is to be run again before a tag.
  People who saved their progress before this release are asked before their votes weigh by their level; until then they weigh 1.
  Question for Alan: where one person alone has voted, the public score still tells their level. Accept it, or hide or round the score until a second vote?
  Browser checks to do: that question and the save notices at 375 px, "Remove from my account" with two devices, correcting from Play.
- 24 Dec, 17:40: item 5 done except the browser check (011ca79, ADR-0030). Places count listed people only; exercises are known since 21 December.
  Known limit: after removing one's progress and joining again, another device may take one off once.
  Question for Alan: global rating and fill the gap are identical while only one exercise gives a level. Keep both, or hide one? Both are kept for now.
  Browser checks to do: K-19, 375x667 and computer, light and dark, own row in view, long names, right-to-left, joining and leaving from two browsers.
- 24 Dec, 17:55: item 6 done except the browser check (fa87342, ADR-0031); the patch set aside is in and deleted. Anyone but the owner is refused, checked on the server.
  People who saved their progress before the new notice stay numbered until they answer a question.
  Question for Alan: the rating of numbered learners is rounded to 50, so that they are harder to recognise. Is that right?
  Browser checks to do: K-20, long and right-to-left names, over 50 learners, the longer notice at 375 px, showing then hiding a name from two browsers.
- 24 Dec, 18:08: item 7 done except the browser check (0769825). The first keyboard of the last ten languages played is kept for playing offline.
  Question for Alan: Play offers only a language's first keyboard. Should one be able to switch between them?
  Browser checks to do: C-28, 375x667 and computer, combining signs and right-to-left, the phone's keyboard open, publishing on a quarantined tag then playing offline.
- 24 Dec, 18:14: items 5 to 7 and the earlier fixes reviewed by a worker that had written none of it: seven findings, one to fix before a release.
  Typecheck, lint, tests, the five database suites and the image build pass. **Next: a worker fixes the seven, then item 8.**
- 24 Dec, 18:41: the seven findings fixed (71942de, 1a8c9ee, 1cebfa1, ac1881b). The upgrade from v0.40.0 was rehearsed on a scratch database, interrupted
  halfway and run again twice: no error, nothing lost.
  Question for Alan: after somebody withdraws the agreement on votes, the link to the account is remembered (so that hidden languages stay hidden)
  until "Remove from my account". Is that acceptable?
  Browser checks to do: the votes button from two browsers, the consent text of the leaderboards, the three language editors on a quarantined tag from two tabs.
- 24 Dec, 19:52: run resumed after the pause for the 5-hour limit.
- 24 Dec, 20:04: item 8 done except its browser part (4705c68, c059eed, bf5884c, 7b0524e). Typecheck, lint, tests, database suites and image build pass.
  **Both releases are blocked** until Alan approves the preview servers. To go on: `BROWSER-CHECKS-translate.md`, fix what it finds, then the release worker.
  Report: `REPORT-translate.md`.
- 24 Dec, 20:54: Alan asked to start the preview servers; all five start. The browser checks run now, on a scratch database (`leksis_browser_checks`;
  `ARANGO_DB` in `apps/api/.env` goes back to `leksis` afterwards).
- 24 Dec, 21:27: the browser checks needed before a release all pass; five small faults fixed (5fb64ca, ab559c6, ba77d62). Not run: a real phone's keyboard (10), VoiceOver (19, 36).
  Servers stopped, `.env` back to `leksis`, scratch database dropped. **Next: a review of what changed since the second review, then one release with everything.**
- 24 Dec, 21:39: the third review found four things, one to fix before the release (an untrue consent text); all fixed (aed2912, 45b2459). **Next: the release, one version for everything.**
- 24 Dec, 22:02: **0.41.0 is live** since 21:57 (71a681a), with items 1 to 8. All gates passed; the live site was checked logged out, and nothing was lost.
  Not checked there: anything with an account. Report: `REPORT-translate.md`. Usage: week 22 %. **The run is over.**
