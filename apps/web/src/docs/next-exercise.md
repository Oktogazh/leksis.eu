# Which exercise comes next

Leksis chooses a sentence, then a gap in it, so that you find most of them, but not all.

## Which gap you play

Every round aims at your **target**, a difficulty under your rating $r$:

```math
r_\text{target} = r - {{LEARNING_SETTINGS.targetOffset}}
```

Your **range** is every gap whose difficulty $r_\text{mask}$ is at most {{LEARNING_SETTINGS.nearMask}} points from it:

```math
\lvert r_\text{mask} - r_\text{target} \rvert \le {{LEARNING_SETTINGS.nearMask}}
```

Between two well-known ratings, your chance $P$ of finding a gap is

```math
P = \frac{1}{1 + 10^{-(r - r_\text{mask}) / 400}}
```

which gives 85 % at the target, 79 % at the hard end of the range and 89 % at the easy one. (It is the
[expected score](/docs/rating#glicko-2-step-by-step) $E$ with $g = 1$.)

**On the first try you find fewer: about 67 to 73 % of the gaps**, when the sentences have a translation. A gap you find only
with it costs nothing, or even brings half a win, so your rating settles higher than your first tries alone would put it: about 130 points, if half of
the gaps not found at first are then found, and half of them had been skipped. Those halves are assumptions, not measures. Without translations, you find 75 to 82 % of
the gaps once your level is settled.

**The lowered level only serves to choose the gap.** What a round is worth is computed from your real rating $r$, never from
$r_\text{target}$: see [the worked rounds](/docs/rating#once-your-level-is-settled).

A stored mask **suits** you when:

- its rating is in your range;
- it was **never rejected**: one learner reporting it is enough to remove it for everyone;
- it is not on a word taken for a name;
- you have not played it in your last {{LEARNING_SETTINGS.maskWindow}} rounds in the language.

You play, in this order:

1. **The suitable mask that was played most.** Its difficulty is the best known, so the round says the most
   about your level.
2. **A new gap**, when there is no suitable mask. It is drawn among those of the sentence that start in your
   range (see *How a gap is made*), at a place no mask of the sentence ever had.
3. **The closest there is**, mask or new gap, when nothing at all is in your range.

So the length of a new gap follows your level. On ordinary French sentences without a rating:

| Level | 1 letter | 2 | 3 | 4 or more | holding the first letter |
|---|---|---|---|---|---|
| 300 | 92 % | 8 % | 0 % | 0 % | 24 % |
| 400 | 0 % | 73 % | 24 % | 3 % | 21 % |
| 500 | 0 % | 19 % | 46 % | 35 % | 30 % |
| 600 | 0 % | 0 % | 10 % | 90 % | 42 % |
| 700 | 0 % | 0 % | 0 % | 100 % | 49 % |

One round moves a new mask far, often out of your range: it then serves learners of another level. So each
sentence gathers masks of many difficulties.

A new gap is not stored before you answer. It is sent with your answer, checked by the server,
and stored only if the round is **rated**: its first rating is the outcome of that round. A gap
you skip, then find with the translation, says nothing about its difficulty: it is not
stored at all. A gap you report after the correction is stored as **failed** in every case, so
it is never drawn again. A sentence whose document already holds {{LEARNING_SETTINGS.maxMasks}} masks gets no new one.

Until 2026-12-23, half of a settled learner's rounds were spent measuring masks, and a stored one-letter gap
was often replaced by a new one. The order above replaces both.

## Which sentence comes next

The server looks for a sentence in this order, and stops at the first it finds:

1. **A sentence with a suitable mask**: the one whose mask was played most; chance decides between equals.
2. **A sentence without a gap whose own rating is near your target**, at most {{LEARNING_SETTINGS.nearSentence}} points away, the
   closest first (rejected gaps do not count). Its rating is the one new gaps [start around](/docs/difficulty#starting-difficulty): its voters',
   else its corpus's. A sentence that nothing rates is not one of these.
3. **A sentence where a new gap can be made in your range.** First, at random, one that holds no mask in your
   range (rejected ones do not count); when each holds some, one of those with the fewest. The goal is to
   get as many suitable masks as possible out of every sentence.
4. **The closest**, when no sentence has anything in your range: 50 sentences near your target are compared,
   and the one with the closest gap is given.

In step 3, a sentence that is too easy or too hard to give a gap in your range is passed over, so the choice
is random only among the others.

Step 2 dates from 2026-12-24, and so does the target of {{LEARNING_SETTINGS.targetOffset}} points under your rating: it was 200 before.

A sentence you were given is left out for {{LEARNING_SETTINGS.recentWindow}} rounds, or for half as many rounds
as the language has sentences when that is fewer: 30 for a corpus of 60. If nothing else can be played, the one
you saw longest ago comes back.

When you [practise the finished lessons of a course](/docs/courses#practising-finished-lessons), the
same order applies, among the sentences of those lessons only. A sentence then comes back once all
the others have been given.

When you [play one plugin](/docs/plugins#public-and-private-plugins), the same order applies among its sentences only. What you
played elsewhere does not count: a sentence is left out for half as many rounds as the plugin has sentences in this language,
{{LEARNING_SETTINGS.recentWindow}} at most.

The sentences are the current ones of the certified corpora.
