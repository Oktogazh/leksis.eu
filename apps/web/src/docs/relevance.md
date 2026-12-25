# Relevance

A gap can be rated for difficulty and still teach nothing. If everybody finds it as soon as they see the translation, it
tests whether you can guess a word from its meaning in another language, not whether you know the language you study.
**Relevance** is the number that says so. It is about the gap alone, never about you.

## What each round says

| What happened | Relevance of the gap | Your level, and the gap's difficulty |
|---|---|---|
| Right on the first try, from the sentence alone | **+1** | a full win |
| Wrong, then right with the translation | **0** | **half a win**: half the points of a full one |
| Skipped, then right with the translation | **−1** | unchanged |
| Missed or skipped again, even with the translation | **+1** | a full loss |
| Missed or skipped, and the sentence has no translation | nothing | a full loss |

Why these values:

- **Right from the sentence alone**: somebody knew it, so the gap can be known.
- **Missed even with the translation**: the meaning was not enough. The gap asks for real knowledge of the language.
- **Skipped, then right with the translation**: only the meaning was missing. The gap was guessed from it.
- **Wrong, then right with the translation**: you did try, and the translation put you right. This says one thing for the gap and one
  against, so it counts for nothing, and your effort is worth half the points.

Relevance is the sum of these, divided by the number of rounds: always between −1 and +1.

## Two gaps, ten rounds each

| | Right at once | Wrong, then right | Skipped, then right | Missed twice | Relevance |
|---|---|---|---|---|---|
| **A verb ending** | 6 | 1 | 1 | 2 | $(6 + 0 - 1 + 2) / 10 = +0.7$ |
| **A city's name** | 2 | 2 | 5 | 1 | $(2 + 0 - 5 + 1) / 10 = -0.2$ |

The first one stays: people know it or they don't. The second one leaves: the translation gives it away.

## When a gap leaves

A gap leaves for good, for everyone, once it has had at least {{LEARNING_SETTINGS.failMinRounds}} rounds and its relevance is
**{{LEARNING_SETTINGS.failRelevance}} or less**. It is then neither played nor made again. In simulations where people skip half of what they do not find, about 1 ordinary gap in 100
is lost this way, and 7 to 9 in 10 of the gaps that the translation gives away and that few find without it.

A gap also leaves as soon as somebody [reports it](/docs/exercise-settings#saying-what-is-wrong), whatever its relevance.

## Relevance is not difficulty

| | Difficulty | Relevance |
|---|---|---|
| The question | How strong must you be to find it? | Is it worth asking at all? |
| Used to | choose gaps at your level, and count your points | remove gaps |
| A hard gap | high | can be +1 or −1 |

An easy gap that everybody finds at once has a relevance of +1: it is a good gap, for beginners. A gap that nobody finds alone and everybody finds with
the translation is rated hard, and is worth nothing. How difficulty is computed is told in [the rating system](/docs/rating).

## Before 25 December 2026

A gap right at once counted 0, one found with the translation −1 whether you had tried or skipped, and that round was worth no points. A gap
left at −0.4 per round. Gaps already played keep their tally: the server did not know which first tries had been skipped. Levels are not computed
again either; the new rule counts from that day.
