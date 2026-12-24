# The settings that build an exercise

An **item** is what an exercise is built on: a sentence of a corpus (a *segment*) or, later, a
dictionary headword treated as a very short sentence. Each item has one **exercise document**
listing every gap ("mask") ever tried on it, with its own rating and counts. Your browser
derives new masks on the fly; the server checks each one against the text before keeping it.
The numbers below come from `LEARNING_SETTINGS` in `packages/types/src/learning.ts`.

## Characters and words

Positions are counted in **grapheme clusters**: what a reader sees as one character, even when
Unicode needs several code points for it (an accented letter, an emoji, a Devanagari syllable).
A **letter** is one of them, except where a language writes one letter with several characters:
Breton counts `ch` and `c'h` as one letter each. Such a letter is hidden whole or not at all.

A **word** is what the text itself shows: it is cut at **every character that is not a letter**,
spaces, hyphens, parentheses and apostrophes alike. So `peut-être` is two words, and so are French
`l'eau` and Ukrainian `п'ять`. A gap never hides anything but letters. A word holding a digit is
never masked (numbers are not language).

One apostrophe does not cut: that of a **letter written with several characters**, such as Breton
`c'h` or Uzbek `o'`, however it is typed: `'`, `’`, `ʼ` or `ʻ`. No text shows those letters, so each
language has a list of its own (`packages/types/src/spelling.ts`).

Some scripts write no space between their words: Japanese, Chinese, Thai, Lao, Khmer, Burmese…
There, punctuation only separates clauses, and nothing in the text says where a word starts or ends.
Those scripts are listed. A word of another script among them (`NASA` in a Japanese sentence) is a
word like any other.

**The cuts are the same everywhere.** Browsers have a tool of their own to cut texts, but its answer
changes from one to the next and with their version. Leksis uses its own rules instead, in the
browser and on the server, down to what counts as one character (an accent goes with its letter, and
joined consonants of Hindi count as one).

## How a gap is made

A new gap is drawn **at random**, among those whose starting difficulty is in your range (see
[Which gap you play](#which-gap-you-play)), in three steps:

1. a random **word** of the sentence (in a script without spaces, a random character instead);
2. a random **number of letters** to hide, from one to all but one of the word's letters. The fewer, the likelier:
   hiding one letter is twice as likely as hiding two, and three times as likely as hiding three;
3. a random **start**, so that the hidden letters fit in the word.

A step only offers what leads to a gap in the range. Every place in a word is possible at every level; the
number of letters hidden follows your level.

So **at least one letter of the word always stays visible**, and the gap may sit at the start,
in the middle or at the end of the word. In a script without spaces, a gap is always **exactly one
character**.

**The higher your level, the likelier a long word.** Up to {{LEARNING_SETTINGS.longWords.from}}, all words
have the same chance. Above, the chance of a word of $L$ letters is proportional to ($\propto$)

```math
\text{chance} \propto L^k
```

where $k$ gains 1 every {{LEARNING_SETTINGS.longWords.step}} points of your level $r$, up to
{{LEARNING_SETTINGS.longWords.most}}. $\operatorname{clamp}(x, 0, 2)$ is $x$ kept between 0 and 2:

```math
k = \operatorname{clamp}\left(\frac{r - {{LEARNING_SETTINGS.longWords.from}}}{{{LEARNING_SETTINGS.longWords.step}}}, 0, {{LEARNING_SETTINGS.longWords.most}}\right)
```

At level 900, a word of ten letters is twice as likely as one of five; at 1500, four times.

**Names are hardly ever hidden**, since nobody can work out a family name from the sentence. A word that starts with a capital
is taken for a name, except at the start of a sentence, in a text written all in capitals, and in the languages that give every
noun a capital, like German. It weighs {{LEARNING_SETTINGS.nameWeight}} times as much as another word in the draw.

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

- In a script with spaces, the masked word is drawn as **one framed unit**, which goes whole
  to the next line and breaks only when it is longer than a line: its visible letters and the gap stay together, and the frame shows where the
  word begins and ends. What is written against the word, like `l'` or a comma, stays on its line.
  Its visible letters are coloured, so that a lone `l` is not taken for a parenthesis.
- The gap shows **exactly one dash per missing character**, and accepts no more than it has dashes:
  a hidden Breton `c'h` shows three, one for each key to type.
- What you type is written **like the rest of the sentence**, same font and same size, over its dashes.
  Letters that join, as in Arabic, join each other and the word around them.
- In a script without spaces, the gap (one character) is shown without a frame, since no word
  boundary is known there.

Masks made under earlier rules that the current rule no longer allows (for example several
characters hidden in a Japanese clause) are kept in their exercise documents for their history,
but no longer played.

The corpus and address a sentence comes from are shown only **after** you answer, as a
reference for corrections; the corpus pages show which languages a corpus has and how far each
is translated, never its sentences, which would give the answers away.

## Starting difficulty

A new mask starts with an $\mathrm{RD}$ (how unsure its rating is) of {{GLICKO2.rdNew}} and a difficulty that follows **how much of its word it
hides**:

```math
r_\text{start} = D + {{LEARNING_SETTINGS.gapSpan}} \cdot \left(\frac{h - 1}{L - 1} - \frac{1}{2}\right)
```

rounded to a whole number, where $h$ is the number of hidden letters, $L$ the number of letters of the word, and $D$ the
sentence's own rating. That comes from the people who [voted](/docs/plugins#votes-which-version-is-shown) on the text shown, once the
exercises have settled the level of some of them (the mean level of the lowest quarter); else from its corpus (`difficulty`, see
[the corpus format](/docs/corpus-format)); else it is {{LEARNING_SETTINGS.ungraded}}. One
hidden letter starts {{LEARNING_SETTINGS.gapSpan}} / 2 points under the sentence, and the start rises
as fewer letters are left to help. In a sentence without a rating:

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
  {{LEARNING_SETTINGS.failMinRounds}} rounds (rated rounds plus draws) and its relevance, divided by the number of those
  rounds, is −{{LEARNING_SETTINGS.failShare}} or lower, or as soon as one learner
  [reports it](#saying-what-is-wrong). A failed mask is never played and never re-created.

Trial and proven masks are played alike: what counts is how often a mask was played.

**Relevance** counts how often the translation decided the round: −1 each time a learner
found the gap only at the second try, with the translation (the gap was guessed from the meaning), +1
each time a learner missed it even with the translation (it tested real knowledge of
the language). A mask that keeps being guessed from the translation teaches nothing, so it
fails. Until 2026-12-24 a relevance of −3 was enough, whatever the number of rounds, which would have ended up removing
the most played masks.

An exercise document holds at most {{LEARNING_SETTINGS.maxMasks}} masks. Its own rating, used
as a rough guide only, is the mean rating (and mean RD) of its masks that have not failed. It
is created by the first rated round played on its sentence.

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

**On the first try you find fewer: about 68 to 73 % of the gaps**, when the sentences have a translation. A gap you find only
with it costs nothing, so your rating settles higher than your first tries alone would put it: about 120 points, if half of
the gaps missed at first are then found. That half is an assumption, not a measure. Without translations, you find 75 to 83 % of
the gaps once your level is settled.

**The lowered level only serves to choose the gap.** What a round is worth is computed from your real rating $r$, never from
$r_\text{target}$: see [the worked rounds](/docs/rating#once-your-level-is-settled).

A stored mask is **relevant** for you when:

- its rating is in your range;
- it was **never rejected**: one learner reporting it is enough to remove it for everyone;
- it is not on a word taken for a name;
- you have not played it in your last {{LEARNING_SETTINGS.maskWindow}} rounds in the language.

You play, in this order:

1. **The relevant mask that was played most.** Its difficulty is the best known, so the round says the most
   about your level.
2. **A new gap**, when there is no relevant mask. It is drawn among those of the sentence that start in your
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
you find only with the translation is a draw, which says nothing about it: it is not
stored at all. A gap you report after the correction is stored as **failed** in every case, so
it is never drawn again. A sentence whose document already holds {{LEARNING_SETTINGS.maxMasks}} masks gets no new one.

Until 2026-12-23, half of a settled learner's rounds were spent measuring masks, and a stored one-letter gap
was often replaced by a new one. The order above replaces both.

## Saying what is wrong

Once the answer is shown, whether you found it or not, the line **"Something wrong with this exercise?"** opens a list of reasons.
Choosing one records it with your answer; one reason can be given per round.

| Reason | What it means | What it does |
|---|---|---|
| **My answer fits too** | Another word, or another form, is just as right. Offered only after a wrong answer with letters in it. | The gap is removed. |
| **The sentence is wrong** | A mistake, or nobody would say it. | The gap is removed, and the sentence opens for correction. |
| **The translation is wrong** | It does not say the same thing as the sentence. Offered when there is one. | The gap stays. The translation opens for correction. |
| **You can only guess** | It tests luck, not knowing the language. | The gap is removed. |
| **The gap is badly placed** | It hides the wrong part of the word. | The gap is removed. |

A gap removed is never played nor made again, for anyone. When **two different learners** have each reported a
gap of the same sentence, not the same one, the sentence is excluded: no exercise is drawn, created or played on
it any more. One learner alone never removes a sentence, however many of its gaps they report. "My answer fits too" never counts for that, since it says the sentence is good, and neither does a wrong
translation. Since a sentence is identified by its exact text, a corrected version of it is a new sentence and is
not excluded.

A correction opens in [Translate](/docs/plugins#translating-a-corpus), with the text in the field and what the exercise
showed beside it. It follows the usual path of a proposed text, and needs an account to be published. "Back to … practice", or
Play, brings back the exercise as you left it.

**Your points.** What a right answer won stays won. A lost round is taken back, and your rating with it, if you
have earned the right to: every gap you find without the translation earns one **contest**, at most
{{LEARNING_SETTINGS.maxContests}} are kept, and taking a round back uses one. Without one, the reason counts all
the same and the points stay lost. A wrong translation never takes the round back.

Contests are counted by your browser only, so they could be cheated. That is accepted on purpose: a report can
only take an exercise away, and taking away exercises that are not worth playing is exactly what it is for.

## Which sentence comes next

The server looks for a sentence in this order, and stops at the first it finds:

1. **A sentence with a relevant mask**: the one whose mask was played most; chance decides between equals.
2. **A sentence without a gap whose own rating is near your target**, at most {{LEARNING_SETTINGS.nearSentence}} points away, the
   closest first (rejected gaps do not count). Its rating is the one new gaps [start around](#starting-difficulty): its voters',
   else its corpus's. A sentence that nothing rates is not one of these.
3. **A sentence where a new gap can be made in your range.** First, at random, one that holds no mask in your
   range (rejected ones do not count); when each holds some, one of those with the fewest. The goal is to
   get as many relevant masks as possible out of every sentence.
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

The sentences are the current ones of the certified corpora.

## How long it takes to find your level

Everyone starts at {{GLICKO2.learnerRating}}: it is better to begin by succeeding. A simulation in
the tests (`apps/api/src/learning/levels.test.ts`) plays learners of several true levels from
there, 40 learners each, in a language that has proven masks at every level. Success is that of the first try, and half of the
gaps missed are then found with the translation:

| True level | Success over the first 10 rounds | Stays between 65 % and 85 % from about | Success after round 100 |
|---|---|---|---|
| 200 | 72 % | the first rounds | 71 % |
| 500 | 84 % | the first rounds | 72 % |
| 900 | 98 % | the first rounds | 71 % |
| 1300 | 100 % | round 10 | 72 % |

Where no gap has been played yet, but the sentences are rated, success may fall to 55 to 65 % between rounds 10 and 50, while
the level found by the first right answers is too high; it then comes back. If learners found many more gaps with the
translation than assumed, 70 % of those missed, the first try would succeed only 56 to 63 % of the time.

This needs masks at the learner's level. In a language nobody has played yet, whose corpus gives
no difficulties and whose sentences nobody has voted on, all new gaps start low: a strong learner keeps succeeding almost every time until
harder gaps are known.

Normal play draws from every **certified** corpus that has your studied language, including
the sentences of private plugins (see [plugins](/docs/plugins)).

## The translation

A round has up to three steps:

1. **The sentence alone.** Nothing says whether it has a translation.
2. **After a miss or "Skip", a second try, with the translation.** Found then, the round is a draw: neither your rating nor the
   mask's moves. Missed again, it is an ordinary loss: your rating goes down, the mask's goes up. Either way the mask's
   relevance changes (see above).
3. **The answer**, and only there the means to say that something is wrong.

A sentence without a translation goes from the first step to the last: a miss is a loss at once.

The translation is shown in the first of these languages that has one: the one you chose under the
translation, which is remembered; inside a course, the one its lessons are written in; the language of the
interface; those you say you know; those of your browser; then any other. When your choice has none for
a sentence, the page says so and offers the other one. The server finds a translation by following
translation links between sentences, at most two steps away (through the corpus's source language, for
example).

Until 2026-12-24, the translation was behind a button from the start, and an answer one letter off gave a second try worth half
a point.

## Your rating, the virtual keyboard, playing offline

- One rating per **studied language**, not per pair of studied and hint languages.
- A virtual keyboard is offered for languages that have a layout (Ukrainian, Russian, French
  and Breton for now), and for any language whose record declares its own keyboard.
- Anyone with an account can write a language's keyboards, or correct them: in the dictionary, on the page of the
  language, "Edit the on-screen keyboards". Each line you write is a row of keys, with a space between two keys. A language
  can have four; Play shows the first.
- On a computer it shows at once. On a touch screen the device's own keyboard comes first: tap the
  sentence to open it. Ours stays closed until you ask for it, which is remembered for that language on that
  device; the two never show together.
- When the letters typed are from another alphabet than the sentence, the page says how to change keyboard,
  and offers ours if the language has one.
- Your browser keeps three ready rounds per language. If the network drops, you keep
  playing from them, and your answers are sent when it comes back. It also keeps the last keyboard you played with in
  each of your last ten languages, and replaces it when it has changed.
