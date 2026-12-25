# ADR-0028 — Choosing a gap: the sentence first

- **Status:** **Accepted** on 2026-12-24; built.
- **Date:** 2026-12-24
- **Deciders:** Alan Kersaudy (`docs/plan/night/PLAN-translate-and-leaderboards.md`, section 2). What is marked *default* was
  chosen in the build.
- **Amended by:** ADR-0034 (point 5, and the algorithm).
- **Amends:** ADR-0022, "level rules" (point 2, the target), "choosing the sentence" (points 3 and 4), and the life of a mask;
  answers point 5 of "three steps, and names left alone". Uses the rating of a sentence of ADR-0027 §5.

## Context

Since the exercise has three steps, a gap found with the translation costs nothing. Nobody had measured what that does to the
success aimed at (76 %) nor to the gaps that fail. And sentences now have a rating, from their voters or their corpus, which the
choice of a sentence did not use.

## Decision

1. **The order of the choice** (`drawSentence`): a stored gap within 70 points of the target, as before; else **a sentence without
   a gap whose own rating is within 90 points of the target** (`nearSentence`), the closest first; else, as before, a sentence where a gap
   in the range can be made, then the closest there is. A sentence whose gaps were all rejected has none (*default*).
2. **A sentence's own rating** is its voters', else its corpus's. It is the same in the draw and when the answer arrives, so the server
   starts the gap where the browser placed it. A sentence that nothing rates keeps the centre of 200, and only comes at the third step.
3. **A new gap starts at that rating, shifted by the letters it hides**: from 200 points under for one letter to 200 above for all
   but one. The plan starts every gap at the rating itself and allows the shift if the simulations leave the band, which they do (below).
4. **The target is the level minus 300** (`targetOffset`, was 200). Points are still counted from the real level, and the rating
   algorithm does not change (1.4.0).
5. **A gap fails when its relevance is −0.4 times its rounds or lower** (`failShare`), from 6 rounds on. It was −3, whatever the
   number of rounds. The share is a *default*. Gaps that failed before stay so.

**Offline**, the choice is the same: the browser picks the gap when it receives the round, those kept ahead included, with the function
the server and the simulations use (`chooseGap`), on the rating the server sent.

## Measures

Simulations only (`simulation.ts`, `mix.test.ts`, `levels.test.ts`); no real answers were used. What they assume:

- **half of the gaps missed at first are found with the translation.** This is a guess, and the figures depend on it;
- a gap is truly 200 points easier than its sentence for one letter, 200 harder for all but one, give or take 150;
- where sentences are rated by votes: eight voters each, of level 650 give or take 300, who understand the sentence. Easy
  sentences are then rated too high (408 for a true 200), as in the plan's own simulation.

Success on the first try, after round 100, for true levels of 200, 500, 900 and 1300:

| 600 sentences | Before | New order, −300, every gap at the sentence's rating | **Chosen: the same, shifted by letters** |
|---|---|---|---|
| rated by the corpus, with translations | 58 to 61 % | 69 to 70 % | **68 to 71 %** |
| rated by votes, with translations | 57 to 60 % | 65 to 72 % (64.6 % at level 200) | **68 to 71 %** |
| rated by the corpus, no translation | 73 to 75 % | 74 to 83 % | **80 to 83 %** |
| rated by votes, no translation | 71 to 75 % | 67 to 83 % | **75 to 83 %** |

Before and in the second column, 40 players per case and rounds 101 to 200; chosen, 60 players and rounds 101 to 300. At −200 the new
order alone stays out of the band (58 to 64 %, 6 players per case). At −320, one case without translations reached 85.4 %.

- **Levels settle about 120 points above the true ones** when half of the misses cost nothing: 400·log₁₀(1 / (1 − 0.5)). That follows
  from the three steps, not from this choice, and it was already so. Where voters rate easy sentences too high, it is more: a true 200
  settles at about 470 (about 500 before). With every gap at its sentence's rating it was about 610, the other reason for the shift.
- **If 30 % of the misses are found with the translation**, success is 74 to 80 %; **if 70 %, 56 to 63 %, out of the band.** Both were
  tried with 6 players per case.
- **Between rounds 10 and 50 success falls to 55 to 65 %** where no gap was played yet: the first right answers lift the level too
  high. It was 47 to 59 % before.
- **A language without ratings has no hard gaps**: above a level of about 900, success stays over 93 %, before and after.
- **A settled win is worth less**: +5.7 on a known gap and +4.6 on a new one (were +8.6 and +6.9), a miss −29 and −22. A win worth 8 or
  more, asked for on 23 December, is not kept: an easier gap proves less, and a larger swing was refused.

Gaps that fail within 200 rounds, by the share of their misses found with the translation (3,000 gaps each, played at the target):

| Misses found with the translation | Relevance −3 | **Share 0.4** |
|---|---|---|
| half (an ordinary gap) | 69 % | **10 %** |
| 90 % | 100 % | **91 %** |
| all (always guessed) | 100 % | **100 %** |

With a share of 0.5, 73 % of the second row fail; with a third, 19 % of the first.

## The upgrade

Nothing to run and nothing rewritten: ratings, gaps and their states stay as stored. A stored gap is judged by the new share at its next
round only. Votes that move a sentence's rating never move a gap already played (`rounds.test.ts`, on a scratch database).

## Consequences

- Without a known gap, `/learn/next` makes one more read. Its median is 18 ms on 2,000 sentences, on the development machine.
- The share of misses found with the translation can now be counted from the attempts of real learners (`retry`, then a draw or a
  loss). The target should be set again from it.
