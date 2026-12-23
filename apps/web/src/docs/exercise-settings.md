# The settings that build an exercise

An **item** is what an exercise is built on: a sentence of a corpus (a *segment*) or, later, a
dictionary headword treated as a very short sentence. Each item has one **exercise document**
listing every gap ("mask") ever tried on it, with its own rating and counts. Your browser
derives new masks on the fly; the server checks each one against the text before keeping it.
The numbers below come from `LEARNING_SETTINGS` in `packages/types/src/learning.ts` and the
draw settings in `packages/glicko`.

## Characters and words

Positions are counted in **grapheme clusters**: what a reader sees as one character, even when
Unicode needs several code points for it (an accented letter, an emoji, a Devanagari syllable).
A **letter** is one of them, except where a language writes one letter with several characters:
Breton counts `ch` and `c'h` as one letter each. Such a letter is hidden whole or not at all.

A **word** is what the text itself shows: a run of letters between spaces and punctuation. So
`peut-être` is two words. A word holding a digit is never masked (numbers are not language).

An **apostrophe between two letters is part of its word**, whichever of `'` and `’` is written:
Breton `c'hoant`, Ukrainian `п'ять`, English `don't`, French `aujourd'hui`. The exception is a word
shortened before the next one: French `l'eau` is two words (`l` and `eau`), Breton `n'eo` too.
Nothing in a text tells the two apart, so each language has a list of its shortened words, and of
its letters of several characters (`packages/types/src/spelling.ts`). A language without a list keeps
its apostrophes inside the words. A gap never starts or ends on an apostrophe that is not part of a
letter, and answers accept `'` and `’` alike.

Some scripts write no space between their words: Japanese, Chinese, Thai, Khmer, Burmese… There,
punctuation only separates clauses, and nothing in the text says where a word starts or ends.
Which runs are like that is not a list of languages: the run is written twice in a row and given
to the language's own word segmentation (the Unicode library every browser and the server use).
An alphabetic script glues the two copies into one word ("auteurauteur"); a script that is
segmented with a dictionary cuts them apart ("大学|大学"). The test works for any language and
any script, including ones nobody thought of.

## How a gap is made

Decided 2026-12-21. A new gap is drawn **at random**, in three steps:

1. a random **word** of the sentence (in a run without spaces, a random character instead);
2. a random **number of letters** to hide, from one to all but one of the word's letters;
3. a random **start**, so that the hidden letters fit in the word.

Every length and every place is possible at every level. While your level is low the draw only leans
towards the shorter gaps (see [Which gap you play](#which-gap-you-play)).

So **at least one letter of the word always stays visible**, and the gap may sit at the start,
in the middle or at the end of the word. Long words are not preferred over short ones. In a run
without spaces, a gap is always **exactly one character**.

The gap's kind is read off its shape:

| Kind | What is hidden | Accepted answers |
|---|---|---|
| `letter` | one letter (the only kind in a script without spaces) | that letter |
| `word-minus-first` | the word after its first letter | the hidden part, or the whole word |
| `word-part` | any other two or more letters of the word | the hidden letters |

A gap is named by its kind and its position, `kind:start-end` (for example `letter:12-13`), so
the same gap on the same sentence is always the same mask, and a mask that failed is recognised
and never drawn again. Your browser draws the gap; the server checks it with the same rule
(`checkGap` in `packages/types/src/segmentation.ts`) before keeping it.

## How a gap is shown

**A gap never leaves you guessing where its word starts or ends, or how long it is.**

- In a script with spaces, the masked word is drawn as **one framed unit** that never breaks
  across two lines: its visible letters and the gap stay together, and the frame shows where the
  word begins and ends. What is written against the word, like `l'` or a comma, stays on its line.
- The gap shows **exactly one dash per missing character**, and accepts no more than it has dashes:
  a hidden Breton `c'h` shows three, one for each key to type.
- In a script without spaces, the gap (one character) is shown without a frame, since no word
  boundary is known there.

Masks made under earlier rules that the current rule no longer allows (for example several
characters hidden in a Japanese clause) are kept in their exercise documents for their history,
but no longer played.

The corpus and address a sentence comes from are shown only **after** you answer, as a
reference for corrections; the corpus pages show which languages a corpus has and how far each
is translated, never its sentences, which would give the answers away.

## Starting difficulty

A new mask starts with RD {{GLICKO2.rdNew}} and a difficulty that follows **how much of its word it
hides**:

```
start = D + {{LEARNING_SETTINGS.gapSpan}} · ( (h − 1) / (L − 1) − ½ )
```

where *h* is the number of hidden letters, *L* the number of letters of the word, and *D* the
sentence's difficulty: the one its corpus gives (`difficulty`, see
[the corpus format](/docs/corpus-format)), or {{LEARNING_SETTINGS.ungraded}} when it gives none. One
hidden letter starts {{LEARNING_SETTINGS.gapSpan}} / 2 points under the sentence, and the start rises
as fewer letters are left to help. In a sentence without a difficulty:

| Hidden | Start |
|---|---|
| one letter | 0 |
| two letters of eight | 57 |
| two letters of four | 133 |
| four letters of five | 300 |
| seven letters of eight | 343 |

In a script without spaces, where a gap is one character, it starts like one letter. After that, play
decides: see [the rating algorithm](/docs/rating).

Until 2026-12-23 the start depended on the gap's kind alone (0, 200 or 300; before 2026-12-22, 800,
1000 or 1100). Masks already played kept their rating.

## The life of a mask

Every mask is in one of three states.

- **trial**: new, still being measured.
- **proven**: playable and trusted. A trial mask becomes proven after
  {{LEARNING_SETTINGS.provenPlays}} rated rounds once its RD is {{LEARNING_SETTINGS.provenRd}}
  or less.
- **failed**: kept only as "do not retry". A mask fails, at any time, once it has had at least
  {{LEARNING_SETTINGS.failMinRounds}} rounds (rated rounds plus draws) and its relevance is
  {{LEARNING_SETTINGS.failRelevance}} or lower. A failed mask is never played and never
  re-created.

**Relevance** counts how often the translation decided the round: −1 each time a learner
found the gap only after showing the translation (the gap was guessed from the meaning), +1
each time a learner missed it even with the translation shown (it tested real knowledge of
the language). A mask that keeps being guessed from the translation teaches nothing, so it
fails.

An exercise document holds at most {{LEARNING_SETTINGS.maxMasks}} masks. Its own rating, used
as a rough guide only, is the mean rating (and mean RD) of its masks that have not failed. It
is created by the first rated round played on its sentence.

## Which gap you play

Decided 2026-12-22. Every round aims at your **target**, a difficulty under your rating:

```
target = r − {{LEARNING_SETTINGS.targetOffset}}
```

A stored mask is played only when its rating is within **±{{LEARNING_SETTINGS.nearMask}}** of that target.
You find such gaps about 76 % of the time: 68 % at the hard end, 83 % at the easy one. The lowered level only
serves to choose the gap: what a round is worth is computed from your real rating. (Before 2026-12-23, the
target was 191 points under, ±150.)

**Who measures whom.** A round between a learner and a mask can only tell something new about one
of them if the other is already known. So the choice depends on how well *you* are known:

- **Your rating is still uncertain: you are being measured.** You play the *proven* mask closest
  to your target, whose difficulty is known. If there is none, a *trial* mask; if there is none
  either, a new gap.
- **Your rating is settled: you can measure masks.** In half of your rounds
  (share {{LEARNING_SETTINGS.calibrateShare}}), you are given a trial mask near your target or a
  new gap. The other rounds are played on proven masks, which keeps your own rating exact.

Your rating is **settled** when both are true:

- your RD is {{LEARNING_SETTINGS.settledRd}} or less;
- your mean score over your last {{LEARNING_SETTINGS.successWindow}} rated rounds is within
  ±{{LEARNING_SETTINGS.successBand}} of the 76 % expected.

If you suddenly succeed or fail much more than that, you are measured again.

**When a new gap is drawn**, your browser draws {{LEARNING_SETTINGS.gapTries}} random gaps (see *How a
gap is made*), leaves out those the document already holds, and plays one of the others. Those that
start at or under your target all have the same chance; above it, a gap is *e* (about 2.7) times less
likely for every {{LEARNING_SETTINGS.gapBias}} points:

```
weight = exp( −max(0, start − target) / {{LEARNING_SETTINGS.gapBias}} )
```

So a beginner mostly meets short gaps, but longer ones and first letters come from the first rounds;
from a level of about 550 the draw is purely random. On ordinary French sentences without a
difficulty:

| Level | 1 letter | 2 | 3 | 4 or more | holding the first letter |
|---|---|---|---|---|---|
| 200 | 71 % | 16 % | 7 % | 6 % | 32 % |
| 400 | 43 % | 24 % | 16 % | 17 % | 33 % |
| 800 and above | 38 % | 21 % | 15 % | 26 % | 34 % |

Most stored masks hide a single letter. So that they do not shut the others out, when the mask chosen
is one, a new gap is played instead in a share {{LEARNING_SETTINGS.varyLetters}} of the rounds, unless
it would start more than {{LEARNING_SETTINGS.nearMask}} under your target. This does not apply to scripts
without spaces.

A new gap is not stored before you answer. It is sent with your answer, checked by the server,
and stored only if the round is **rated**: its first rating is the outcome of that round. A gap
you find only after showing the translation is a draw, which says nothing about it: it is not
stored at all. A gap you contest after the correction is stored as **failed**, so it is never
drawn again.

When no new gap can be drawn (a very short sentence, or a document already holding
{{LEARNING_SETTINGS.maxMasks}} masks), the closest playable mask is played, however far.

## Contesting an exercise

After a round you lost, the correction is shown first: what you wrote, struck through, beside the
expected answer. You may then **contest** the round, if you have earned the right to: every gap
you find without the translation earns one contest, and at most
{{LEARNING_SETTINGS.maxContests}} are kept. Two kinds of contest:

- **My answer fits this sentence too**: another word, or another form, fills the gap as well.
  Offered only if you typed letters. The mask fails at once, and your answer is kept with the
  contest. The sentence itself is not in doubt, so this never counts against it;
- **Unfit for learning**: the gap tests guessing rather than the language, or the sentence is
  misspelt, odd or wrong. You need not say which. The mask fails at once. When a **second** gap of
  the same sentence is contested this way, by you or by anyone else, the sentence is excluded: no
  exercise is drawn, created or played on it any more. Since a sentence is identified by its exact
  text, a corrected version of it, imported later, is a new sentence and is not excluded.

Each takes the round back: your rating moves back by what the round cost you, and the contest is
recorded with its reason. These records are the signal that a gap is contentious: that it
measured something other than knowledge of the language. Proposing a corrected
sentence is not possible yet; it needs a way to check corrections first.

Contests are counted by your browser only, so they could be cheated. That is accepted on
purpose: a contest can only take an exercise away, and taking away exercises that are not worth
playing is exactly what contests are for.

## Which sentence comes next

The server looks for a sentence in this order, and stops at the first it finds:

1. **You are being measured:** a sentence holding a proven mask near your target; then one holding
   a trial mask near it; then a fresh sentence.
2. **You are measuring:** a sentence holding a trial mask near your target; then a fresh sentence.
   With probability {{LEARNING_SETTINGS.freshShare}}, the fresh sentence comes first, so that new
   masks keep being made.
3. **Nothing near and nothing fresh:** any other sentence, played with a new gap.

The last {{LEARNING_SETTINGS.recentWindow}} sentences you were given in a language are left out,
unless nothing else remains: then the one you saw longest ago comes back.

When you [practise the finished lessons of a course](/docs/courses#practising-finished-lessons), the
same order applies, among the sentences of those lessons only. A sentence then comes back once all
the others have been given.

A **fresh** sentence is a current sentence of a certified corpus that has no exercise document
yet. Sentences whose new gaps would start near your target come first, with some randomness.

Among up to 300 sentences found by their masks, one is drawn at random, each weighted by a bell
curve of width {{DRAW.largeurCloche}} points around the target (first moved, if needed, inside the
range of the ratings found):

```
weight = exp(−d² / 2)        d = (mask rating − target) / {{DRAW.largeurCloche}}
```

When both you and the mask are uncertain (both RD above {{DRAW.rdIncertainExercice}}), the weight
is further multiplied by `clamp((200 − your RD) / 100, 0.05, 1)`.

## How long it takes to find your level

Everyone starts at {{GLICKO2.learnerRating}}: it is better to begin by succeeding. A simulation in
the tests (`apps/api/src/learning/levels.test.ts`) plays learners of several true levels from
there, 40 learners each, in a language that has proven masks at every level:

| True level | Success over the first 10 rounds | Stays between 65 % and 85 % from about | Success after round 100 |
|---|---|---|---|
| 200 | 66 % | the first rounds | 71 % |
| 500 | 83 % | the first rounds | 80 % |
| 900 | 95 % | round 10 | 80 % |
| 1300 | 100 % | round 20 | 83 % |

This needs masks at the learner's level. In a language nobody has played yet, whose corpus gives
no difficulties, all new gaps start low: a strong learner keeps succeeding almost every time until
harder gaps are known.

Normal play draws from every **certified** corpus that has your studied language, including
the sentences of private plugins (see [plugins](/docs/plugins)).

## The hint

The translation is shown in the first of these languages that has one: the one you chose under "Hint
in", which is remembered; inside a course, the one its lessons are written in; the language of the
interface; those you say you know; those of your browser; then any other. When your choice has none for
a sentence, the page says so and offers the other one. The server finds a translation by following
translation links between sentences, at most two steps away (through the corpus's source language, for
example). Showing it is always allowed. A gap you then find is a draw: neither your rating nor the mask's moves. A gap you miss even with it is an ordinary
loss. Either way the mask's relevance changes (see above).

## Your rating, the virtual keyboard, playing offline

- One rating per **studied language**, not per pair of studied and hint languages.
- A virtual keyboard is offered for languages that have a layout (Ukrainian, Russian, French
  and Breton for now); a language's record will later be able to carry its own keyboards.
- Your browser keeps three ready rounds per language. If the network drops, you keep
  playing from them, and your answers are sent when it comes back.
