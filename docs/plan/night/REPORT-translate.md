# Report, 24 December 2026: Translate, leaderboards, learners

**Nothing new is live: leksis.eu is still on version 0.40.0.** Everything in the plan is built, reviewed and pushed to master, but nobody
has seen the new screens in a browser, so there was no release. The app asks for your approval before starting the preview servers, and a
scheduled run cannot ask you.

## What you must do first

1. In the run's conversation, write: "Start the preview servers, do the browser checks, then release."
2. Approve each server when the app asks: `api`, `web-local-api`, `stand-in-pds`, `api-stand-in`, `web-stand-in`.

The 38 checks are in [BROWSER-CHECKS-translate.md](BROWSER-CHECKS-translate.md), those needed before a release marked "[first]".

## What to try on your phone, once it is released

1. **Translate**, in the top switch: choose Breton, write one sentence, press Send. You arrive in Judge, your text marked "yours".
2. **Vote** for or against another version. Its score moves, and nobody's level does.
3. **From Play**, press "The sentence is wrong", then go back. The exercise is as you left it.
4. **Leaderboards**, in the menu. You are not listed until you press the button.
5. **Learners**, in the editor of your Breton course.
6. **Edit the on-screen keyboards**, on a language's page.

## Not done, and why

- **Both releases, and every browser check**: the approval above.
- **Switching between a language's keyboards in Play**: only the first one is offered, as before.

## Your decisions

The choice in place is marked **(now)**.

1. **A version's score when one person alone has voted** tells that person's level. Shown all the same, and the notices say so **(now)**, or
   hidden or rounded until a second vote?
2. **Whose votes weigh more than 1?** Only people who save their progress on their account and agree to it **(now)**. The plan did not ask for that agreement.
3. **A right answer, once a level is settled, brings about 5 points (now).** You asked for 8 or more on 23 December. More would mean larger swings, which you refused.

Smaller ones. Say nothing to keep them:

- The course's owner sees a learner's name only if the learner agrees to that too. Otherwise a number, with the level rounded to 50.
- Two leaderboards, "global" and "fill the gap", are identical while only one exercise gives a level. They say "highest rating" where the rest of the app says "level".
- Somebody who takes back the agreement on votes stays linked to their account, so that hidden languages stay hidden, until "Remove from my account".

## Known defects and limits

- **Success at the first try** is simulated, not measured: 68 to 73 % with translations, 75 to 83 % without. That supposes that half of the
  misses are found with the translation. If 70 % are, it falls to 56 to 63 %, under the 65 % aimed at. It is also lower (about 55 to 65 %) in the first
  50 rounds where no gap has been played yet, and over 93 % from level 900 up in languages without ratings.
- A page reloaded offline has no new sentence to translate. Texts already written are kept.
- In a small course, the owner may guess who a number is. A second device that is not linked to an account counts as another learner.
- After removing one's progress and appearing again in the leaderboards, another device may take one off once.
- After the release, one fixes forward: going back to 0.40.0 would spoil the computed results.

## Not tested

- Anything in a browser, on a phone or with a screen reader. The tests drive the screens without showing them.
- The French texts: no native speaker has read them.
- The upgrade on the real data. On made-up data in the format of 0.40.0, interrupted halfway and run again, it lost nothing.

## The run

**Start** 15:06, **end** about 20:15, with a pause from 18:41 to 19:52 for the usage limit. **Usage**: weekly limit from 0 % to 18 %.

- 1 Weighted votes: built (ADR-0027)
- 2 Gap choice, sentence first: built (ADR-0028)
- 3 Translate, home and Write: built (ADR-0029)
- 4 Judge and Yours: built
- 5 Leaderboards: built (ADR-0030)
- 6 Learners: built (ADR-0031)
- 7 Keyboards: built
- 8 Docs, texts, checks: done, except in the browser
- Two reviews: 13 findings, all fixed
- Releases: blocked, waiting for your approval of the servers
