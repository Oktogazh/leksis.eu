# ADR-0034 — Relevance: tried or skipped, and half a win

- **Status:** **Accepted** on 2026-12-25; built.
- **Date:** 2026-12-25
- **Deciders:** Alan Kersaudy (`docs/plan/2026-12-25-public-by-default.md`, D1 and D2). What is marked *default* was chosen in the build.
- **Amends:** ADR-0022 (scoring, life of a mask), ADR-0028 §5 (when a gap fails), ADR-0027 §1 (what else is a vote).

## Context

A round found with the translation brought nothing and counted −1 against the gap, whether the learner had tried or had skipped. And a gap found at once said
nothing for the gap, so relevance could only say what was bad.

## Decision

1. **What a round says**, of the gap (relevance) and for both ratings:

   | | Relevance | Ratings |
   |---|---|---|
   | right on the first try | +1 | a win |
   | missed, or skipped again, with the translation | +1 | a loss |
   | tried and wrong, then right with it | 0 | half a win |
   | skipped, then right with it | −1 | unchanged |

2. **Half a win is half the gain, never a score of ½** (`playRound`, algorithm 1.5.0). As a score, ½ takes points from whoever was expected to win: at the target, about −12.
   Both ratings move half as far as after a win; the deviations as after a win (*default*).
3. **The browser says whether the first try was skipped** (`skipped`, on the second one). A page opened before does not, and is scored as if skipped, which is the
   former rule.
4. **Relevance is the sum per round, from −1 to 1** (`relevanceOf`). The stored tally `relevance` keeps its meaning, the translation's verdicts; the rounds
   won at once are read from `correct`, which was already counted. So the gaps already played are judged by the new rule without touching the database.
5. **A gap leaves at 0 or less, from 6 rounds on** (`failRelevance`, was −0.4 of another sum). Gaps that failed before stay so.
6. **Nothing is computed again.** The log says which first tries were skipped only since 24 December; levels and gaps go on from where they are.
7. **Sending a corrected sentence or translation from an exercise is also a vote against the text it replaces**, unless that text is one's own. The other reasons
   are about the gap and stay out of the votes.

## Measures

Simulations; no real answers. *Assumed*: half of the first tries that fail are skips; half of what fails is then found with the translation.

Gaps removed, by limit, after 30 rounds each (20,000 gaps per case):

| Found at once / then with the translation | Former rule | −0.2 | **0** | 0.2 |
|---|---|---|---|---|
| ordinary: 70 % / 50 % | 5 % | 0 % | **1 %** | 4 % |
| hard, but ordinary: 30 % / 50 % | 20 % | 3 % | **17 %** | 35 % |
| given away: 30 % / 95 % | 100 % | 46 % | **86 %** | 98 % |
| given away: 10 % / 95 % | 100 % | 93 % | **100 %** | 100 % |
| given away, but easy: 70 % / 95 % | 44 % | 1 % | **9 %** | 21 % |

With the former limit on the new sum, −0.4, only 18 % of the third row would leave. The last row stays on purpose: most people know those gaps.
If three quarters of the failures are skips, 0 removes 3 % of the ordinary gaps; if one quarter, 54 % of the third row.

- **Levels settle about 130 points above the true ones** (120 before), as half wins add a little. Success at the first try after round 100: 70 to 71 % (71 to 72 % before).
- **A beginner where every known gap is far too hard** succeeds 64 % of the time between rounds 50 and 100, just under the band while the level is still being
  found. The test's bound is 62 % there.

## Consequences

- `apps/web/src/docs/relevance.md` explains it to learners. "Relevant" no longer means "at your level" in the docs: such a gap *suits* one.
