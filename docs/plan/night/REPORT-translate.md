# Report, 24 December 2026: Translate, leaderboards, learners

**Version 0.41.0 is live on leksis.eu since 21:57, with everything in the plan.** It works logged out, and no sentence or translation
was lost. Not proven yet: anything that needs a real account there. Your first sentence and your first vote are the test.

## What to try first, on your phone

1. **Log in and open Translate**, in the top switch. Choose Breton, write one sentence, press Send. You should arrive in Judge, your text marked "yours".
   If it is not in "Yours" after a minute, stop and tell us.
2. **Vote on sentence 41 of the Breton course.** Your correction and the original are level at +1.0, so the original is still the one shown.
   The score of the version you vote on should move, and your level should not.
3. **From Play**, press "The sentence is wrong", then go back. The exercise should be as you left it.
4. **Answer the questions under the exercise**: whether your votes weigh by your level, then whether the owners of your courses see your name.
   Each other device asks again.
5. **Leaderboards**, in the menu. They are empty: nobody is listed without pressing the button.
6. **Learners**, in the editor of your Breton course, and **Edit the on-screen keyboards**, on a language's page.

## Not done, and why

- **Two releases**: there was one, with everything. The first had to wait until you approved the preview servers, in the evening.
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
- One fixes forward from here: going back to 0.40.0 would spoil the computed results.
- The French leaderboards say "1 décembre" instead of "1er décembre".

## Not tested

- On leksis.eu with an account: sending, voting, joining the leaderboards, the learners screen. All were tried on this computer with made-up accounts.
- A real phone and its keyboard, a screen reader, Safari and Firefox.
- The French texts: no native speaker has read them.

## The run

**Start** 15:06, **end** about 22:05, with a pause from 18:41 to 19:52 for the usage limit, and a wait for the approval of the servers until 20:50.

- 1 Weighted votes: live (ADR-0027)
- 2 Gap choice, sentence first: live (ADR-0028)
- 3 Translate, home and Write: live (ADR-0029)
- 4 Judge and Yours: live
- 5 Leaderboards: live (ADR-0030)
- 6 Learners: live (ADR-0031)
- 7 Keyboards: live
- 8 Docs, texts, checks: done
- Three reviews: 17 findings, all fixed. Browser checks: the 15 needed before the release pass, five small faults fixed
- Release: 0.41.0, at 21:57, in one go. One health check in 44 failed during the switch
