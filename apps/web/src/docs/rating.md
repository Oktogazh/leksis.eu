# Your level

Your level in a language is a number. Everyone starts at {{GLICKO2.learnerRating}}. Finding a gap raises it, missing one lowers it, and a surprise moves it
more than a result one could expect. It moves fast at first, then less and less as Leksis knows you better.

It says one thing: how well you know the words of a language, inside real sentences. [Gaps are made](/docs/gaps) so that guessing is of little
use. Every language is measured in the same way, so your levels can be compared: [Progress](/progress) shows them all on one chart.

The rest of this page is the exact calculation, for the curious. If you only want to play, you can stop here.

Leksis rates learners and exercises with **Glicko-2** (Mark Glickman, *Example of the Glicko-2
system*, 2013), with two changes described below. Every number on this page is read from the
code that runs (`packages/glicko/src/glicko2.ts` and `packages/types/src/learning.ts`), so the
page cannot drift from it. The algorithm's current version, written into every recorded answer,
is `{{GLICKO2_VERSION}}`.

## Players and games

Each **learner** has, for each language they study, three numbers:

- a rating $r$: the level (higher is better);
- a rating deviation $\mathrm{RD}$: how unsure the rating still is (high means "we don't know yet");
- a volatility $\sigma$ (sigma): how erratic the learner's results are.

Each **mask** (one gap in one sentence, see [How a gap is made](/docs/gaps)) has the
same three numbers: its rating, $r_\text{mask}$, is its difficulty, and $\mathrm{RD}_\text{mask}$ says how unsure
that difficulty is.

A **round** is a game between the learner and the mask. The learner's score $s$ is 1 (won),
½ (half a point) or 0 (lost); the mask scores $1 - s$. Both sides are updated from their values
before the round, so the order of the updates does not matter.

| Starting values | $r$ | $\mathrm{RD}$ | $\sigma$ |
|---|---|---|---|
| A new learner, in each studied language | {{GLICKO2.learnerRating}} | {{GLICKO2.rdNew}} | {{GLICKO2.volNew}} |
| A new mask | its starting difficulty | {{GLICKO2.rdNew}} | {{GLICKO2.volNew}} |

A learner has one rating per **studied** language, whatever language the hint is shown in.
A new learner started at 1000 until 2026-12-22, then at 200 until 2026-12-23; whoever already had a
rating kept it.

**Your real level counts the points.** The gaps you are given are chosen about {{LEARNING_SETTINGS.targetOffset}} points
under your level, so that you find about seven in ten on the first try (see [Which gap you play](/docs/next-exercise#which-gap-you-play)).
That lowered level only chooses the gap. Everywhere on this page, $r$ is your real level.

## How a round is scored

Your answer is compared with the hidden text after both are normalised: Unicode NFC, invisible
characters removed, spaces collapsed, all apostrophes made one, case ignored, punctuation at
the edges dropped; for Cyrillic languages the stress accents are ignored, ґ counts as г, and a
Latin letter that looks like a Cyrillic one (typed by mistake on the wrong keyboard) counts as
it (and the reverse for French, Breton and English).

| What happened | Score $s$ | Ratings |
|---|---|---|
| Right on the first try, from the sentence alone | 1 | updated |
| Missed or skipped on the first try: you get a second one, with the translation | — | nothing counted yet |
| Missed, then right on the second try, with the translation | half a win | half as much as for 1 |
| Skipped, then right on the second try, with the translation | — | **unchanged** |
| Missed or skipped on the second try | 0 | updated |
| Missed or skipped, and the sentence has no translation | 0 | updated |

**Half a win** moves your rating and the mask's half as far as a win would have. It is never a score of ½: in the equations below, that would
take points away for a gap you were expected to find. (Until 2026-12-24, an answer one letter off, corrected on a second try, did score ½; the
equations still hold it for the rounds of that time.)

## Glicko-2, step by step

This part computes where one round would take a rating if it counted in full. It is used twice per round: once for
you, with the mask as the opponent, and once for the mask, with you as the opponent. The opponent's numbers carry a
small $j$; a prime, as in $r'$, marks a value after the round.

**A change of scale.** Ratings are first moved onto Glicko-2's internal scale, where $\mu$ (mu) stands for the rating
and $\varphi$ (phi) for the deviation:

```math
\begin{aligned}
\mu &= \frac{r - {{GLICKO2.centre}}}{{{GLICKO2.scale}}} & \varphi &= \frac{\mathrm{RD}}{{{GLICKO2.scale}}} \\[1.2em]
\mu_j &= \frac{r_j - {{GLICKO2.centre}}}{{{GLICKO2.scale}}} & \varphi_j &= \frac{\mathrm{RD}_j}{{{GLICKO2.scale}}}
\end{aligned}
```

**How far the opponent can be relied on.** $g$ is close to 1 when the opponent's rating is well known, and smaller
when it is not:

```math
g(\varphi_j) = \frac{1}{\sqrt{1 + 3\varphi_j^2 / \pi^2}}
```

**The expected score.** $E$ is the chance of winning that the two ratings give, between 0 and 1: ½ between equals, more
when the player is above the opponent. Here $e \approx 2.718$ is the base of natural logarithms:

```math
E = \frac{1}{1 + e^{-g(\varphi_j) \cdot (\mu - \mu_j)}}
```

**What the round says.** The surprise is $s - E$: a win that was expected says little, a miss that was not says
much. Two numbers go with it: $v$, how little such a round can tell (it is large when the result was almost certain), and
$\Delta$ (delta), the change the round alone would suggest:

```math
\begin{aligned}
v &= \frac{1}{g(\varphi_j)^2 \cdot E \cdot (1 - E)} \\[0.6em]
\Delta &= v \cdot g(\varphi_j) \cdot (s - E)
\end{aligned}
```

**New volatility.** It is the one value no direct formula gives. It comes from the number $x_0$ for which this
function is zero, where $\tau = {{GLICKO2.tau}}$ (tau) limits how fast volatility may change:

```math
f(x) = \frac{e^x \cdot (\Delta^2 - \varphi^2 - v - e^x)}{2 \cdot (\varphi^2 + v + e^x)^2} - \frac{x - \ln(\sigma^2)}{{{GLICKO2.tau}}^2}
```

```math
f(x_0) = 0 \qquad \sigma' = e^{x_0 / 2}
```

In practice $\sigma$ hardly moves in one round. The code finds $x_0$ by the Illinois method (regula falsi), which narrows an
interval $[A, B]$ around it. It starts from $A = \ln(\sigma^2)$ and, when $\Delta^2 > \varphi^2 + v$, from
$B = \ln(\Delta^2 - \varphi^2 - v)$; otherwise from $B = A - i\tau$, for the first $i = 1, 2, 3\dots$ where $f(B) \ge 0$.
It stops once $A$ and $B$ are within {{GLICKO2.epsilon}} of each other, or after 100 steps.

**New deviation and rating.** The deviation first grows a little with the volatility ($\varphi^*$), then shrinks thanks
to what the round taught. The rating moves by the surprise, and the more so the less it was known:

```math
\begin{aligned}
\varphi^* &= \sqrt{\varphi^2 + \sigma'^2} \\[0.4em]
\varphi' &= \frac{1}{\sqrt{\dfrac{1}{(\varphi^*)^2} + \dfrac{1}{v}}} \\[0.4em]
\mu' &= \mu + \varphi'^2 \cdot g(\varphi_j) \cdot (s - E)
\end{aligned}
```

Then back to the usual scale:

```math
\begin{aligned}
r' &= {{GLICKO2.scale}} \cdot \mu' + {{GLICKO2.centre}} \\
\mathrm{RD}' &= {{GLICKO2.scale}} \cdot \varphi'
\end{aligned}
```

So far this is plain Glicko-2, one round per rating period.

## Change 1: weighting the round

A brand-new mask's difficulty is a guess, so one round against it says little about you. **Your** update is therefore
scaled by a weight $w$, between 0 and 1: you only go that share of the way from $r$ to $r'$. The mask's own update is
never weighted. This part builds $w$, step by step.

Below, $\operatorname{clamp}(x, 0, 1)$ is $x$ kept between 0 and 1: it is 0 when $x$ is lower, 1 when $x$ is higher. Other limits work
the same way.

**How uncertain you are.** $u$ goes from 0, when your $\mathrm{RD}$ is {{GLICKO2.runRd.0}} or less (your level is settled), to
1, when it is {{GLICKO2.runRd.1}} or more (you are new):

```math
u = \operatorname{clamp}\left(\frac{\mathrm{RD} - {{GLICKO2.runRd.0}}}{{{GLICKO2.runRd.1}} - {{GLICKO2.runRd.0}}}, 0, 1\right)
```

**How your update reads the mask.** A new mask's starting difficulty follows from what it hides, so it is a better guess than
an $\mathrm{RD}$ of {{GLICKO2.rdMax}} says. Once your level is settled, your update therefore takes no mask to be less certain
than an $\mathrm{RD}$ of {{GLICKO2.rdMaskSeen}}:

```math
\mathrm{RD}_\text{seen} = \min\left(\mathrm{RD}_\text{mask},\ {{GLICKO2.rdMaskSeen}} + ({{GLICKO2.rdMax}} - {{GLICKO2.rdMaskSeen}}) \cdot u\right)
```

So in your update the opponent is

```math
r_j = r_\text{mask} \qquad \mathrm{RD}_j = \mathrm{RD}_\text{seen}
```

In the mask's own update the opponent is you, with your real $r$ and $\mathrm{RD}$, and the mask keeps its real
$\mathrm{RD}$. A mask that starts far too low therefore leaves your range at the first miss: it cannot cost you twice.

**The mask's certainty.** $c$ is 1 for a mask whose $\mathrm{RD}$ is {{GLICKO2.rdCertain}} or less, and falls in a straight
line to {{GLICKO2.certaintyMin}} at {{GLICKO2.rdMax}}:

```math
c = \operatorname{clamp}\left({{GLICKO2.certaintyMin}} + (1 - {{GLICKO2.certaintyMin}}) \cdot \frac{{{GLICKO2.rdMax}} - \mathrm{RD}_\text{seen}}{{{GLICKO2.rdMax}} - {{GLICKO2.rdCertain}}},\ {{GLICKO2.certaintyMin}},\ 1\right)
```

A mask nobody has played thus has $c = 0.1$ for a new learner, and $c = 0.8$ for a settled one.

**Wins that prove nothing.** Finding a gap far easier than your level says nothing about it. $q$ is what a win proves: 1 up to
{{GLICKO2.farBelow.0}} points above the mask, 0 from {{GLICKO2.farBelow.1}}. A miss or a half point always counts in full:

```math
q = \begin{cases}
\operatorname{clamp}\left(\dfrac{{{GLICKO2.farBelow.1}} - (r - r_\text{mask})}{{{GLICKO2.farBelow.1}} - {{GLICKO2.farBelow.0}}}, 0, 1\right) & \text{if } s = 1 \\[0.8em]
1 & \text{otherwise}
\end{cases}
```

In a language whose gaps are all easy, a fluent player's level therefore stops.

**Several answers that agree.** One answer on an unknown mask proves little, but several do. Let $n$ be your right answers in a
row, this one included, and $m$ your misses among your last {{GLICKO2.runLength}} answers, this one included. $a$ says how much
they agree:

```math
a = \begin{cases}
\min(n, {{GLICKO2.runLength}}) / {{GLICKO2.runLength}} & \text{if } s = 1 \\
0 & \text{if } s = \frac{1}{2} \\
\operatorname{clamp}\left((m - 1) / 2, 0, 1\right) & \text{if } s = 0
\end{cases}
```

Only rated rounds count here, and a half point ends a row of right answers.

**The weight.** The answers that agree give a boost $b$, only while your own level is uncertain, since $u$ is 0 for a settled
learner. The weight is the larger of the mask's certainty and the boost:

```math
b = u \cdot a \cdot q \qquad w = \max(c \cdot q,\ b)
```

**Your new values.** Each number goes the share $w$ of the way. While right answers follow each other, $\mathrm{RD}$ keeps the
share $k$ of the fall it would have had: each answer says that your level is higher, none says where it stops.

```math
k = \begin{cases} b & \text{if } s = 1 \\ 0 & \text{otherwise} \end{cases}
```

```math
\begin{aligned}
r_\text{new} &= r + w \cdot (r' - r) \\
\mathrm{RD}_\text{new} &= \mathrm{RD} + w \cdot (1 - k) \cdot (\mathrm{RD}' - \mathrm{RD}) \\
\sigma_\text{new} &= \sigma + w \cdot (\sigma' - \sigma)
\end{aligned}
```

Two limits, below, then apply to $r_\text{new}$ and $\mathrm{RD}_\text{new}$.

For example, a new learner who finds a new gap 300 points under their level gains about 17 points; seven in a row, on gaps
that follow the level, take them from {{GLICKO2.learnerRating}} to about 675. A first miss on such a gap costs about 27, a
second one right after about 135.

## Change 2: a learner's rating never drops below 0

```math
r_\text{after} = \max({{GLICKO2.learnerFloor}},\ r_\text{new})
```

Masks have no floor: theirs is simply $r'$.

## Bounds on RD

After the round, $\mathrm{RD}$ is kept between a floor and {{GLICKO2.rdMax}}. The floor is {{GLICKO2.rdMinLearner}} for a learner,
and {{GLICKO2.rdMinMask}} for a mask, whose update is not weighted:

```math
\begin{aligned}
\mathrm{RD}_\text{after} &= \operatorname{clamp}(\mathrm{RD}_\text{new},\ {{GLICKO2.rdMinLearner}},\ {{GLICKO2.rdMax}}) \\
\mathrm{RD}_\text{mask, after} &= \operatorname{clamp}(\mathrm{RD}',\ {{GLICKO2.rdMinMask}},\ {{GLICKO2.rdMax}})
\end{aligned}
```

The floor keeps a rating able to move: a deviation that shrank to nothing would freeze it. The learner's decides what a round
is worth once your level is settled ([worked out below](#once-your-level-is-settled)). A higher floor would make each round
worth more, but levels would waver more: in simulations, yours usually stays within about ±60 of the
value where it settles.

## Time away

A learner's $\mathrm{RD}$ grows while they do not play, as Glicko-2's step 6 applied once per day of
absence. With $t$ the number of days since your last rated round (fractions of a day count):

```math
\mathrm{RD}_\text{today} = \min\left({{GLICKO2.rdMax}},\ {{GLICKO2.scale}} \cdot \sqrt{\varphi^2 + t \cdot \sigma^2}\right)
```

This is computed whenever the learner is read, and the next round starts from it. Coming back after a long
break therefore moves your rating faster again, until it settles.

## Changing device

If you are logged in, your progress is [saved on your account](/docs/account), and
another device can take up your level. Rounds are counted device by device, so that none is counted
twice:

- if one side knows every round of the other, its level stands;
- if each knows rounds that the other lacks, $N_1$ on one side and $N_2$ on the other, the level is the mean of the two,
  weighted by those rounds and rounded, since the record holds whole numbers. $\mathrm{RD}$ and $\sigma$ are averaged the
  same way:

```math
r_\text{saved} = \frac{N_1 \cdot r_1 + N_2 \cdot r_2}{N_1 + N_2}
```

The record is on your account, so you can edit it. A level taken up from there is therefore a claim,
to be confirmed by playing. Let $d$ be how far it moves $r_\text{here}$, the level this device had
({{GLICKO2.learnerRating}} if you never played there):

```math
d = \lvert r_\text{saved} - r_\text{here} \rvert
```

The further the level moves, the less certain it is held to be, so a wrong one is soon corrected:

```math
\mathrm{RD}_\text{taken up} = \max\left(\mathrm{RD}_\text{saved},\ \min({{LEARNING_SETTINGS.takenUpRd}}, d)\right)
```

And it has to be confirmed over $R$ rated rounds, where $\lceil \; \rceil$ rounds up. If an earlier claim still had
more rounds to go, that larger number stays:

```math
R = \min\left({{LEARNING_SETTINGS.confirmRounds}},\ \left\lceil \frac{d}{{{LEARNING_SETTINGS.confirmPoints}}} \right\rceil\right)
```

During those rounds, your own rating moves as usual but the masks' ratings do not:
everyone shares them, and a claimed level must not measure them. Your recent answers also start
again from nothing.

## Worked rounds

The tests play every round below with the code, and compute it again from the equations of this page.

### While your level is unknown

A new learner ($r = 300$, $\mathrm{RD} = 350$, $\sigma = 0.06$) plays a mask whose difficulty is also 300. The expected
score is 0.5 either way.

| Mask | Result | Answers before | $w$ | Learner after | Mask after |
|---|---|---|---|---|---|
| new (RD 350) | won | none | 0.2 | 332.5, RD 340.5 | 137.7, RD 290.3 |
| new (RD 350) | won | four right in a row | 1 | 462.3, RD 350.0 | 137.7, RD 290.3 |
| new (RD 350) | lost | none | 0.1 | 283.8, RD 344.0 | 462.3, RD 290.3 |
| new (RD 350) | lost | one miss, one right | 0.5 | 218.8, RD 320.2 | 462.3, RD 290.3 |
| known (RD 80) | won | none | 1 | 475.0, RD 270.4 | 287.8, RD 79.7 |
| known (RD 80) | lost | none | 1 | 125.0, RD 250.5 | 312.2, RD 79.7 |

### Once your level is settled

A settled learner ($r = 700$, $\mathrm{RD} = {{GLICKO2.rdMinLearner}}$, $\sigma = 0.06$) plays a mask rated 400, which is the
difficulty they are given. What the round is worth to them is

```math
r_\text{new} - r = w \cdot {{GLICKO2.scale}} \cdot \varphi'^2 \cdot g(\varphi_j) \cdot (s - E)
```

Everything but $s - E$ is the same for a win and for a miss:

| Mask | $\mathrm{RD}_\text{seen}$ | $g(\varphi_j)$ | $E$ | $\varphi'$ | $w$ |
|---|---|---|---|---|---|
| known (RD 80) | 80 | 0.969 | 0.842 | 0.458 | 1 |
| new (RD 350) | 140 | 0.914 | 0.829 | 0.459 | 0.8 |

which gives:

| Mask | Won | Lost | Mask after a win | Mask after a miss |
|---|---|---|---|---|
| known (RD 80) | **+5.6** (705.6) | **−29.8** (670.2) | 394.4, RD 79.6 | 429.8, RD 79.6 |
| new (RD 350) | **+4.6** (704.6) | **−22.1** (677.9) | 328.3, RD 285.2 | 782.1, RD 285.2 |

A miss costs about five times what a win brings because a win was expected about five times out of six: at that rate, the two
balance and the level stays where it is. Only rated rounds are in this count, not the gaps skipped and then found with
the translation; one missed, then found with it, brings half a win. A round on a new mask is worth less, both ways, because the mask's
difficulty is less certain. Meanwhile the new mask moves a long way: it is the one still being measured.

## Replaying

Every function is pure and every answer is kept in an append-only log with the ratings before
and after it and the algorithm version. Replaying the log from the start gives the same ratings
back (the last answers that a weight depends on are in it); a change to any formula or constant on this page changes the version string.

## How long it takes to find your level

Everyone starts at {{GLICKO2.learnerRating}}: it is better to begin by succeeding. A simulation in
the tests (`apps/api/src/learning/levels.test.ts`) plays learners of several true levels from
there, 40 learners each, in a language that has proven masks at every level. Success is that of the first try, and half of the
gaps missed are then found with the translation:

| True level | Success over the first 10 rounds | Stays between 60 % and 85 % from about | Success after round 100 |
|---|---|---|---|
| 200 | 73 % | the first rounds | 69 % |
| 500 | 86 % | the first rounds | 77 % |
| 900 | 98 % | the first rounds | 71 % |
| 1300 | 99 % | round 11 | 71 % |

Where no gap has been played yet, but the sentences are rated, success settles between 71 and 75 %. When those ratings come from the votes of a few
people, they are less exact, and a beginner (200) finds 62 % of the gaps.

This needs masks at the learner's level. In a language nobody has played yet, whose corpus gives
no difficulties and whose sentences nobody has voted on, all new gaps start low: a strong learner keeps succeeding almost every time until
harder gaps are known.

Normal play draws from every corpus that has your studied language, including
the sentences of private plugins (see [plugins](/docs/plugins)).
