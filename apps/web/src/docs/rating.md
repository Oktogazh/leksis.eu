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
A new learner started at 1000 until 2026-12-22, then at 200 until 2026-12-23; whoever already had a
rating kept it.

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

## Change 1: weighting the round

A brand-new mask's difficulty is a guess, so one round against it says little about you. The
**learner's** update is therefore scaled by a weight *w*:

```
x ← x + w · (x′ − x)        for x in { r, RD, σ }
```

**The mask's certainty.** *w* is first the mask's certainty, which depends only on its RD:

```
c = clamp( {{GLICKO2.certaintyMin}} + (1 − {{GLICKO2.certaintyMin}}) · ({{GLICKO2.rdMax}} − RD_mask) / ({{GLICKO2.rdMax}} − {{GLICKO2.rdCertain}}),  {{GLICKO2.certaintyMin}},  1 )
```

that is {{GLICKO2.certaintyMin}} for a mask at RD {{GLICKO2.rdMax}} (never played), rising in a straight
line to 1 once its RD is {{GLICKO2.rdCertain}} or less.

**Once your level is known, a new mask counts for much more.** Its starting difficulty follows from what
it hides, so it is a better guess than an RD of {{GLICKO2.rdMax}} says. In your update (E, v and *c*), the
mask's RD is therefore read as at most

```
{{GLICKO2.rdMaskSeen}} + ({{GLICKO2.rdMax}} − {{GLICKO2.rdMaskSeen}}) · u        u = clamp( (RD − {{GLICKO2.runRd.0}}) / ({{GLICKO2.runRd.1}} − {{GLICKO2.runRd.0}}), 0, 1 )      RD being yours
```

With your RD at {{GLICKO2.runRd.0}} or less, a mask nobody has played weighs 0.8. The mask's own update keeps
its real RD, so a mask that starts far too low leaves your range at the first miss: it cannot cost you twice.

**Several answers that agree.** One answer on an unknown mask proves little, but several in a row do.
So while your own level is uncertain, your last {{GLICKO2.runLength}} answers can raise the weight:

```
run = u · e        u as above

for a win:   e = right answers in a row, this one included, at most {{GLICKO2.runLength}},  / {{GLICKO2.runLength}}
for a miss:  e = clamp( (misses among the last {{GLICKO2.runLength}} answers, this one included, − 1) / 2, 0, 1 )

w = max(c, run)
```

So a first lucky win moves a new learner by about 35 points, and seven in a row to more than 500; one
miss on an unknown mask costs little, a second one soon after costs more. A learner whose RD is
{{GLICKO2.runRd.0}} or less has *u* = 0: their rounds weigh the mask's certainty alone.

While right answers follow each other, RD keeps the share *run* of the fall it would have had: each
answer says that your level is higher, none says where it stops.

**Wins that prove nothing.** Finding a gap far easier than your level says nothing about it. For a win,
*c* and *run* are both multiplied by

```
clamp( ({{GLICKO2.farBelow.1}} − (r − r_mask)) / ({{GLICKO2.farBelow.1}} − {{GLICKO2.farBelow.0}}), 0, 1 )
```

so wins count in full up to {{GLICKO2.farBelow.0}} points above the mask, and not at all from
{{GLICKO2.farBelow.1}}. In a language whose gaps are all easy, a fluent player's level therefore stops.

The **mask's** own update is never weighted.

## Change 2: a learner's rating never drops below 0

After the update, `r ← max({{GLICKO2.learnerFloor}}, r)` for the learner. Masks have no floor.

## Bounds on RD

After weighting, RD is kept between a floor and {{GLICKO2.rdMax}}: the floor is
{{GLICKO2.rdMinLearner}} for a learner and {{GLICKO2.rdMinMask}} for a mask. The floor keeps a
rating able to move: a deviation that shrank to nothing would freeze it. The learner's is high enough
that, once your level is settled, a usual win is worth 8 points or more: about 8 on a new mask and 11 on
a known one, for 24 and 33 lost on a miss. The price is a level that wavers more, by about ±65 to ±85
around the true one.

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

## Worked rounds

A new learner (r 300, RD 350, σ 0.06) plays a mask whose difficulty is also 300. The expected
score is 0.5 either way.

| Mask | Result | Answers before | *w* | Learner after | Mask after |
|---|---|---|---|---|---|
| new (RD 350) | won | none | 0.2 | r 332.5, RD 340.5 | r 137.7, RD 290.3 |
| new (RD 350) | won | four right in a row | 1 | r 462.3, RD 350 | r 137.7, RD 290.3 |
| new (RD 350) | lost | none | 0.1 | r 283.8, RD 344.0 | r 462.3, RD 290.3 |
| new (RD 350) | lost | one miss, one right | 0.5 | r 218.8, RD 320.2 | r 462.3, RD 290.3 |
| proven (RD 80) | won | none | 1 | r 475.0, RD 270.4 | r 287.8, RD 79.7 |
| proven (RD 80) | lost | none | 1 | r 125.0, RD 250.5 | r 312.2, RD 79.7 |

A settled learner (r 700, RD {{GLICKO2.rdMinLearner}}) plays a mask rated 500, which is what they are given:

| Mask | Result | *w* | Learner after | Mask after |
|---|---|---|---|---|
| new (RD 350) | won | 0.8 | r 708.6 | r 400.9, RD 268.4 |
| new (RD 350) | lost | 0.8 | r 675.5 | r 799.8, RD 268.4 |
| proven (RD 80) | won | 1 | r 710.8 | r 491.4, RD 79.2 |
| proven (RD 80) | lost | 1 | r 667.1 | r 526.1, RD 79.2 |

Meanwhile the new mask moves a long way: it is the one still being measured.

## Replaying

Every function is pure and every answer is kept in an append-only log with the ratings before
and after it and the algorithm version. Replaying the log from the start gives the same ratings
back (the last answers that a weight depends on are in it); a change to any formula or constant on this page changes the version string.
