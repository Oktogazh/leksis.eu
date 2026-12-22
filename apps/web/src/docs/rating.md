# The rating algorithm

Leksis rates learners and exercises with **Glicko-2** (Mark Glickman, *Example of the Glicko-2
system*, 2013), with two changes described below. Every number on this page is read from the
code that runs (`packages/glicko/src/glicko2.ts` and `packages/types/src/learning.ts`), so the
page cannot drift from it. The algorithm's current version, written into every recorded answer,
is `{{GLICKO2_VERSION}}`.

## Players and games

Each **learner** has, for each language they study, three numbers:

- a rating *r*: the level (higher is better);
- a rating deviation *RD*: how unsure the rating still is (high means "we don't know yet");
- a volatility *σ*: how erratic the learner's results are.

Each **mask** (one gap in one sentence, see [the settings](/docs/exercise-settings)) has the
same three numbers: its *r* is its difficulty.

A **round** is a game between the learner and the mask. The learner's score *s* is 1 (won),
½ (half a point) or 0 (lost); the mask scores 1 − *s*. Both sides are updated from their values
before the round, so the order of the updates does not matter.

| Starting values | *r* | *RD* | *σ* |
|---|---|---|---|
| A new learner, in each studied language | {{GLICKO2.learnerRating}} | {{GLICKO2.rdNew}} | {{GLICKO2.volNew}} |
| A new mask | its starting difficulty | {{GLICKO2.rdNew}} | {{GLICKO2.volNew}} |

A learner has one rating per **studied** language, whatever language the hint is shown in.
Until 2026-12-22 a new learner started at 1000; whoever already had a rating kept it.

## How a round is scored

Your answer is compared with the hidden text after both are normalised: Unicode NFC, invisible
characters removed, spaces collapsed, all apostrophes made one, case ignored, punctuation at
the edges dropped; for Cyrillic languages the stress accents are ignored, ґ counts as г, and a
Latin letter that looks like a Cyrillic one (typed by mistake on the wrong keyboard) counts as
it (and the reverse for French, Breton and English).

| What happened | Score *s* | Ratings |
|---|---|---|
| Right on the first try, no translation shown | 1 | updated |
| One letter off on the first try ("almost"): you get a second try | — | nothing counted yet |
| Right on the second try, after "almost" | ½ | updated |
| Right, but only after showing the translation | draw | **unchanged** |
| Wrong | 0 | updated |

"One letter off" means a Levenshtein distance of 1 counted in grapheme clusters (what a reader
sees as one character), only on a hidden word of three or more graphemes, and only for the
"word minus its first letter" mask: when you are asked for one letter or a piece of a word,
there is no "almost".

The translation also feeds a mask's **relevance** score, which decides whether the mask tests
anything at all: a mask found only with the translation scores −1 (it was guessed from the
meaning, not known), a mask missed even with the translation scores +1 (it tested real
knowledge). See [the life of a mask](/docs/exercise-settings#the-life-of-a-mask).

## Glicko-2, step by step

Ratings are first moved onto Glicko-2's internal scale:

```
μ = (r − {{GLICKO2.centre}}) / {{GLICKO2.scale}}
φ = RD / {{GLICKO2.scale}}
```

For one player (μ, φ, σ) against one opponent (μⱼ, φⱼ) with score *s*, one rating period:

```
g(φⱼ) = 1 / √(1 + 3·φⱼ² / π²)
E     = 1 / (1 + exp(−g(φⱼ) · (μ − μⱼ)))       expected score
v     = 1 / (g(φⱼ)² · E · (1 − E))             estimated variance
Δ     = v · g(φⱼ) · (s − E)                    estimated improvement
```

**New volatility.** With a = ln(σ²) and the system constant τ = {{GLICKO2.tau}}, find the root
of

```
f(x) = eˣ·(Δ² − φ² − v − eˣ) / (2·(φ² + v + eˣ)²) − (x − a) / τ²
```

by the Illinois (regula falsi) method, starting from A = a and B = ln(Δ² − φ² − v) when
Δ² > φ² + v, otherwise B = a − k·τ for the smallest k ≥ 1 with f(a − k·τ) ≥ 0; stop when
|B − A| ≤ ε = {{GLICKO2.epsilon}} (at most 100 iterations). Then σ′ = e^(A/2).

**New deviation and rating.**

```
φ*  = √(φ² + σ′²)
φ′  = 1 / √(1/φ*² + 1/v)
μ′  = μ + φ′² · g(φⱼ) · (s − E)
r′  = {{GLICKO2.scale}} · μ′ + {{GLICKO2.centre}}
RD′ = {{GLICKO2.scale}} · φ′
```

So far this is plain Glicko-2, one round per rating period.

## Change 1: weighting by the mask's certainty

A brand-new mask's difficulty is a guess. Losing a round against it should not cost a learner
much, and winning it should not earn much either. So the **learner's** update is scaled by the
mask's certainty *w*, which depends only on the mask's RD:

```
w = clamp( {{GLICKO2.certaintyMin}} + (1 − {{GLICKO2.certaintyMin}}) · ({{GLICKO2.rdMax}} − RD_mask) / ({{GLICKO2.rdMax}} − {{GLICKO2.rdCertain}}),  {{GLICKO2.certaintyMin}},  1 )
```

*w* is {{GLICKO2.certaintyMin}} for a mask at RD {{GLICKO2.rdMax}} (never played), rises in a
straight line, and reaches 1 once the mask's RD is {{GLICKO2.rdCertain}} or less. Each of the
learner's three numbers then moves only part of the way:

```
x ← x + w · (x′ − x)        for x in { r, RD, σ }
```

The **mask's** own update is not weighted: new masks are calibrated by learners, and learners
are rated by calibrated masks.

## Change 2: a learner's rating never drops below 0

After the update, `r ← max({{GLICKO2.learnerFloor}}, r)` for the learner. Masks have no floor.

## Bounds on RD

After weighting, RD is kept between a floor and {{GLICKO2.rdMax}}: the floor is
{{GLICKO2.rdMinLearner}} for a learner and {{GLICKO2.rdMinMask}} for a mask. The floor keeps a
rating able to move: a deviation that shrank to nothing would freeze it.

## Time away

A learner's RD grows while they do not play, as Glicko-2's step 6 applied once per day of
absence (fractions of a day count):

```
RD = min({{GLICKO2.rdMax}}, {{GLICKO2.scale}} · √(φ² + days · σ²))
```

This is computed whenever the learner is read and never stored, so coming back after a long
break moves your rating faster again until it settles.

## Changing device

If you [save your progress on your account](/docs/courses#saving-your-progress-on-your-account),
another device can take up your level. Rounds are counted device by device, so that none is counted
twice:

- if one side knows every round of the other, its level stands;
- if each knows rounds that the other lacks, the level is the mean of the two, weighted by those
  rounds.

The record is on your account, so you can edit it. A level taken up from there is therefore a claim,
to be confirmed by playing. Let *m* be how far it moves the level this device had
({{GLICKO2.learnerRating}} if you never played there):

```
RD     = max( RD of that level,  min({{LEARNING_SETTINGS.takenUpRd}}, m) )
rounds = min( {{LEARNING_SETTINGS.confirmRounds}},  ⌈m / {{LEARNING_SETTINGS.confirmPoints}}⌉ )
```

The further the level moves, the less certain it is held to be, so a wrong one is soon corrected.
During the next *rounds* rated rounds, your own rating moves as usual but the masks' ratings do not:
everyone shares them, and a claimed level must not measure them. Your recent success also starts
again from nothing, so you are [being measured](/docs/exercise-settings#which-gap-you-play) for a
while, and do not measure new masks.

## Two worked rounds

A new learner (r 200, RD 350, σ 0.06) plays a mask whose difficulty is also 200. The expected
score is 0.5 either way.

| Mask | Result | *w* | Learner after | Mask after |
|---|---|---|---|---|
| new (RD 350) | won | 0.1 | r 216.2, RD 344.0 | r 37.7, RD 290.3 |
| new (RD 350) | lost | 0.1 | r 183.8, RD 344.0 | r 362.3, RD 290.3 |
| proven (RD 80) | won | 1 | r 375.0, RD 250.5 | r 187.8, RD 79.7 |
| proven (RD 80) | lost | 1 | r 25.0, RD 250.5 | r 212.2, RD 79.7 |

Against the unproven mask the learner moves by about 16 points; against the proven one, by
175. Meanwhile the new mask moves a long way: it is the one still being measured.

## Replaying

Every function is pure and every answer is kept in an append-only log with the ratings before
and after it and the algorithm version. Replaying the log from the start gives the same ratings
back; a change to any formula or constant on this page changes the version string.
