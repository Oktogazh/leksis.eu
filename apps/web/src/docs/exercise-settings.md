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
Later, a language will be able to declare its own alphabet, for example Breton counting `c'h`
as one letter; until then, the grapheme is the unit everywhere.

Words are found with the browser's and the server's Unicode word segmentation for the item's
language, so languages written without spaces (Japanese, Chinese) are split into words too.
Only word-like runs can be masked; your browser never proposes a word containing a digit.

## The three mask kinds

| Kind | What is hidden | What you type | Accepted answers |
|---|---|---|---|
| `word-minus-first` | a whole word except its first letter, which stays visible | the rest of the word | the hidden part, or the whole word |
| `word-part` | two or more letters inside one word, leaving at least two letters of it visible | the hidden letters | the hidden letters |
| `letter` | exactly one letter inside a word | that letter | that letter |

A mask is named by its kind and its position, `kind:start-end` (for example
`letter:12-13`), so the same gap on the same sentence is always the same mask, and a mask that
failed is recognised and never created again.

When your browser proposes masks, it prefers words of four letters or more (a two-letter word
is rarely the point of a sentence); a `word-part` mask needs a word of at least four letters,
the other kinds at least two.

## Starting difficulty

A new mask starts with RD {{GLICKO2.rdNew}} and a difficulty that depends on its kind:

| Kind | Without an item difficulty | Offset from the item's difficulty |
|---|---|---|
| `letter` | {{LEARNING_SETTINGS.maskStart.letter}} | {{LEARNING_SETTINGS.maskOffset.letter}} |
| `word-part` | {{LEARNING_SETTINGS.maskStart.word-part}} | {{LEARNING_SETTINGS.maskOffset.word-part}} |
| `word-minus-first` | {{LEARNING_SETTINGS.maskStart.word-minus-first}} | {{LEARNING_SETTINGS.maskOffset.word-minus-first}} |

A corpus line may give a starting `difficulty` (see [the corpus format](/docs/corpus-format));
the mask then starts at that difficulty plus its kind's offset. After that, play decides: see
[the rating algorithm](/docs/rating).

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
to draw the next item, is the mean rating (and mean RD) of its masks that have not failed.

## Which mask you play

When the item already has an exercise document, your browser draws a number between 0 and 1:

- below 0.5, and if the item has proven masks: the proven mask whose difficulty is closest to
  your rating;
- below 0.85, and if it has trial masks: a trial mask at random;
- otherwise: it proposes new masks, one of each kind in random order (up to four attempts per
  kind to find one the document does not hold yet), sends them to the server, and you play one
  of those the server accepted.

An item without an exercise document gets one the first time it is drawn, with the masks the
browser proposed. If nothing new can be proposed (a very short item), any mask that has not
failed is played.

## Which sentence comes next

The draw aims at the difficulty where you would succeed with probability
p = {{LEARNING_SETTINGS.targetSuccess}}:

```
target = r − 400 · log₁₀(p / (1 − p))        with p = {{LEARNING_SETTINGS.targetSuccess}}
```

that is, about 191 points below your rating. The server then:

1. takes up to 300 exercises of the language, at random, whose rating lies within ±350 of the
   target, and, if fewer than 30 are found, adds the 200 closest to it;
2. leaves out the last {{LEARNING_SETTINGS.recentWindow}} items you were given in this
   language;
3. with probability {{LEARNING_SETTINGS.freshShare}}, or when no exercise is left, offers a
   **fresh** item instead: a current sentence of a certified corpus that has no exercise
   document yet, close to the target if the corpus gave it a difficulty, with some randomness;
4. otherwise picks among the candidates at random, each weighted by a bell curve of width
   {{DRAW.largeurCloche}} points around the target (first moved, if needed, inside the range of
   the candidates' ratings):

```
weight = exp(−d² / 2)        d = (exercise rating − target) / {{DRAW.largeurCloche}}
```

   When both you and the exercise are still uncertain (both RD above
   {{DRAW.rdIncertainExercice}}), the weight is further multiplied by
   `clamp((200 − your RD) / 100, 0.05, 1)`: an uncertain learner is kept away from uncertain
   exercises, so that the two do not measure each other with noise.

Normal play draws from every **certified** corpus that has your studied language, including
the sentences of private plugins (see [plugins](/docs/plugins)).

## The hint

If you name a language you already know, the server looks for a translation of the sentence
into it by following translation links between sentences, at most two steps away (through the
corpus's source language, for example). Showing it is always allowed. A gap you then find is a
draw: neither your rating nor the mask's moves. A gap you miss even with it is an ordinary
loss. Either way the mask's relevance changes (see above).

## Your rating, the virtual keyboard, playing offline

- One rating per **studied language**, not per pair of studied and hint languages.
- A virtual keyboard is offered for languages that have a layout (Ukrainian, Russian, French
  and Breton for now); a language's record will later be able to carry its own keyboards.
- Your browser keeps three ready rounds per language. If the network drops, you keep
  playing from them, and your answers are sent when it comes back.
