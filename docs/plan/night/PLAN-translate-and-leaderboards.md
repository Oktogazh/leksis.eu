# Plan for the next night: Translate, leaderboards, learners

*23 December 2026, amended on the 24th. Status: **proposed**. Nothing here is built, and no task is scheduled, until Alan has chosen the
screens (`mockups-2026-12-24/`, codes 5A to 9B, phones only) and approved this plan.*

## Order of work

One item at a time, each leaving master deployable. If the night is too short, the last items wait.

| # | Item | Done when |
|---|---|---|
| 1 | One rating per language (below) | replaying the same records always gives the same ratings |
| 2 | Gap choice: sentence first (below) | the simulations keep success between 65 and 85 % |
| 3 | Translate: write | a first translation is sent from a phone, offline too |
| 4 | Translate: judge, and your history | a vote moves both translations and their authors |
| 5 | Leaderboards, for those who chose to appear | nobody is listed without having said yes |
| 6 | Learners screen in the course editor | only the owner can read it; code set aside in `set-aside/learners-screen.patch` |
| 7 | Edit a language's keyboards in the app, and keep the last one for playing offline | today they can only be written in the record itself |
| 8 | Docs and texts in English and French, whole test set, report | the release gates pass |

## 1. One rating per language

- The rating of the exercises is the rating, by the three steps of 24 December: found with the translation, no points. Translating uses the same one, and moves it.
- **A translation has a rating of its own.** It starts at its author's, with a wide uncertainty.
- **A vote is a game between two translations**, by the Glicko-2 rules already used for the exercises. "Both are good" is a draw.
  "Neither" lowers both.
- **The author moves with the translation**, but only by the votes of others, and once per voter.
- A vote weighs less when its author's rating is far below the translations judged. Voting never moves the voter's own rating.
- Names and ratings are hidden until the vote, so that nobody votes for a name.
- This replaces the separate standing from 1000 of ADR-0026: an amendment is written with the change.

**Risk:** friends voting for each other raise a rating that also chooses their exercises. The weight above and one vote per person
and translation limit it; they do not prevent it.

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

## What Alan still decides

1. One code for each sheet: writing (5A to 5C), judging (6A to 6C), leaderboards (7A to 7C), learners (8A to 8C), your translations (9A, 9B).
   Proposed: 5A, 6A, 7A, 8A, 9A.
2. This plan as a whole. The task is scheduled only then.
