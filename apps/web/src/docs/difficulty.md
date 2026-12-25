# The difficulty of a gap

Your level says what you know; the difficulty of a gap says how hard it is to find. Both are on the same scale, and every exercise moves both.

## Starting difficulty

A new mask starts with an $\mathrm{RD}$ (how unsure its rating is) of {{GLICKO2.rdNew}} and a difficulty that follows **how much of its word it
hides**:

```math
r_\text{start} = D + {{LEARNING_SETTINGS.gapSpan}} \cdot \left(\frac{h - 1}{L - 1} - \frac{1}{2}\right)
```

rounded to a whole number, where $h$ is the number of hidden letters, $L$ the number of letters of the word, and $D$ the
sentence's own rating. That comes from the people who [voted](/docs/votes) on the text shown, once the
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
  {{LEARNING_SETTINGS.failMinRounds}} rounds and its [relevance](/docs/relevance) is {{LEARNING_SETTINGS.failRelevance}} or less: the translation gives it away. Or as soon as one learner
  [reports it](/docs/reporting). A failed mask is never played and never re-created.

Trial and proven masks are played alike: what counts is how often a mask was played.

How relevance is counted, and why, has [its own page](/docs/relevance).

An exercise document holds at most {{LEARNING_SETTINGS.maxMasks}} masks. Its own rating, used
as a rough guide only, is the mean rating (and mean RD) of its masks that have not failed. It
is created by the first rated round played on its sentence.
