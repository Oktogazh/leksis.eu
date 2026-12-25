# How a gap is made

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

## Drawing a gap

A new gap is drawn **at random**, among those whose starting difficulty is in your range (see
[Which gap you play](/docs/next-exercise#which-gap-you-play)), in three steps:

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
reference for corrections. The page of a public corpus shows its sentences to anyone. That of a
private plugin does not: its sentences are only met by chance.
