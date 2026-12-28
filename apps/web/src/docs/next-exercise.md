# Which exercise comes next

Leksis chooses a sentence, then a gap in it, so that you find most of them, but not all.

## Which gap you play

Every round aims at your **target**, a difficulty under your rating $r$:

```math
r_\text{target} = r - {{LEARNING_SETTINGS.targetOffset}}
```

Your very first exercise in a language aims {{LEARNING_SETTINGS.firstEasier}} points lower still. If it needs a new gap,
that gap hides one letter, the last of a short word. The next ones are made easier too, less and less: after {{LEARNING_SETTINGS.firstRounds}} of them, everything is as below.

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

**On the first try you find fewer: about 70 to 76 % of the gaps**, when the sentences have a translation. A gap you find only
with it costs nothing, or even brings half a win, so your rating settles higher than your first tries alone would put it: about 100 to 140 points, if half of
the gaps not found at first are then found, and half of them had been skipped. Those halves are assumptions, not measures. Without translations, you find 75 to 86 % of
the gaps once your level is settled.

**The lowered level only serves to choose the gap.** What a round is worth is computed from your real rating $r$, never from
$r_\text{target}$: see [the worked rounds](/docs/rating#once-your-level-is-settled).

A stored mask **suits** you when:

- its rating is in your range;
- nobody [reported it](/docs/reporting): one learner is enough to remove it for everyone;
- it is not on a word taken for a name;
- you have not played it in your last {{LEARNING_SETTINGS.maskWindow}} rounds in the language.

You play, in this order:

1. **The suitable mask that was played most.** Its difficulty is the best known, so the round says the most
   about your level.
2. **A new gap**, when there is no suitable mask, at a place no mask of the sentence ever had. It is drawn by three draws that
   [lean with your level](/docs/gaps#drawing-a-gap), whatever its difficulty: some are easier than your range, some harder.
3. **The closest mask there is**, when the sentence is far from your level and a mask of it is closer.

One round moves a new mask far, often out of your range: it then serves learners of another level. So each
sentence gathers masks of many difficulties.

A new gap is not stored before you answer. It is sent with your answer, checked by the server,
and stored only if the round is **rated**: its first rating is the outcome of that round. A gap
you skip, then find with the translation, says nothing about its difficulty: it is not
stored at all. A gap you report after the correction is stored as **failed** in every case, so
it is never drawn again. A sentence whose document already holds {{LEARNING_SETTINGS.maxMasks}} masks gets no new one.

**A gap somebody else is playing is kept for them** for {{LEARNING_SETTINGS.reserveSeconds}} seconds, or until they answer. If the same sentence comes
to you, you get another gap, so sentences gather more of them when many people play. When nothing else is left, you get that gap all the same.
An answer that comes later still counts, and exercises kept in your browser for later hold nothing back.

## Which sentence comes next

The server looks for a sentence in this order, and stops at the first it finds:

1. **A sentence with a suitable mask**: the one whose mask was played most; chance decides between equals.
2. **A sentence without a gap whose own rating suits you**, the closest first (rejected gaps do not count).
3. **Any sentence that suits you**, at random among those that hold the fewest masks in your range. The goal is to
   get as many masks as possible out of every sentence.
4. **The closest**, when no sentence suits you: 50 are compared.

A sentence suits you when its own rating is at most {{LEARNING_SETTINGS.nearSentence}} points from the one wanted, $D_\text{wanted}$. That is the rating around which
[its new gaps start](/docs/difficulty#starting-difficulty): its voters', else its corpus's, else the middle of the levels its corpus is for, else {{LEARNING_SETTINGS.ungraded}}.

```math
D_\text{wanted} = r_\text{target} + {{LEARNING_SETTINGS.leanShare}} \cdot \frac{{{LEARNING_SETTINGS.gapSpan}}}{2} \cdot (1 - 2t)
```

where $t$ is [how far gaps lean](/docs/gaps#drawing-a-gap) at your level. A beginner's gaps lean to one letter, which is easy, so their sentences may be a little
harder than the target; at {{LEARNING_SETTINGS.leanFull}}, gaps lean to nearly the whole word, and sentences are a little easier. New gaps are then about at your target
on average.

A sentence you were given is left out for {{LEARNING_SETTINGS.recentWindow}} rounds, or for half as many rounds
as the language has sentences when that is fewer: 30 for a corpus of 60. If nothing else can be played, the one
you saw longest ago comes back.

When you [practise the finished lessons of a course](/docs/courses#practising-finished-lessons), the
same order applies, among the sentences of those lessons only. A sentence then comes back once all
the others have been given.

When you [play one plugin](/docs/plugins#public-and-private-plugins), the same order applies among its sentences only. What you
played elsewhere does not count: a sentence is left out for half as many rounds as the plugin has sentences in this language,
{{LEARNING_SETTINGS.recentWindow}} at most.

## Which corpora count

The sentences are the current ones of every corpus, except one kept for reference. A corpus may also say
[the levels it is for](/docs/corpus-format): below the first of them, its sentences are left out. FLORES, whose sentences are long, starts at 500.

When fewer than {{LEARNING_SETTINGS.levelSentences}} sentences are left in the language, the corpora for higher levels come back, the lowest first: a language
is never closed to beginners. Above the last level nothing is left out. A plugin you chose, and a course, ignore these levels.
