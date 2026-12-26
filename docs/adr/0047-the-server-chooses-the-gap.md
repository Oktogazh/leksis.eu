# ADR-0047 — The server chooses the gap, by leaning draws, and reserves it

- **Status:** **Accepted** on 2026-12-26; built.
- **Date:** 2026-12-26
- **Deciders:** Alan Kersaudy (`docs/plan/next-run.md`, sections 1, 2 and 12). What is marked *default* was chosen in the build.
- **Replaces:** ADR-0034 §1 (its relevance column), §4 and §5. Its half win stays.
- **Amends:** ADR-0022 (who draws a gap, the draw of a length), ADR-0028 (new gaps only in the range).

## Decision

1. **Only a person says that a gap is irrelevant**, by a report. What learners find or miss no longer removes a gap: finding it with the translation alone may just mean one
   was not good enough. The tally `relevance` stays in the documents, unread and unmoved. A report "you can only guess" marks the gap `irrelevant` (*default*: that reason only).
2. **Nothing of it leaves the server.** `GET /learn/next` gives the gap to play, and nothing of the others nor of what is known of this one; the answer to a round no longer
   gives the state of the gap; a gap that was removed is refused in the same words as one that cannot be. The three routes on `/learn/exercises` are gone: nothing used them.
3. **So the server chooses the gap**, for rounds kept offline too. The browser no longer draws any. A page opened before still draws and proposes its own.
4. **A new gap comes from three draws**, the word, the letters hidden, the place, each leaning with *t* = level / 1000, kept between 0 and 1. Half of the time any choice, all alike; the other
   half, the hardest with the chance *t*, else the easiest (longest or shortest word; all letters but one, or one; the beginning or the end). It stops at half, and
   at level 0 the word leans to the shortest (*defaults*). No choice is ever certain, none excluded. `longWords` is gone.
5. **The sentence, not the gap, keeps an exercise at the level.** A new gap is drawn whatever its difficulty; the sentence must be within `nearSentence` (90) points of what makes such gaps
   start about at the target: 100 above it at level 0, 100 under it from 1000. A stored gap in the range still comes first, and starting difficulties do not change (*default*).
6. **A gap given to somebody is kept from the others for 60 seconds** (`reservations`), or until the round is over. The gap, not the sentence (*default*): the next one to
   draw the sentence gets another gap. A reserved one is given when nothing else is left, a late answer counts, and a round fetched ahead (`ahead=1`) reserves nothing.

## Measures

291 French sentences of the starter pack, sentence near the target, 30,000 draws per level:

| Level | one letter | all but one | at the end | at the beginning | longest word | shortest |
|---|---|---|---|---|---|---|
| 0 | 84 % | 61 % | 70 % | 20 % | 15 % | 67 % |
| 500 | 59 % | 59 % | 44 % | 45 % | 40 % | 42 % |
| 1000, 1500 | 24 % | 67 % | 21 % | 71 % | 65 % | 17 % |

Before, at every level: one letter 0 %, all but one 27 to 39 %, longest word 44 to 64 %. A gap of one letter in a word of two is both "one letter" and "all but one".

Simulations, success on the first try once settled: 70 to 76 % with translations, 75 to 86 % without. Where the sentences are rated by a few voters, 62 % for a beginner. A fluent
player reaches 1358 after 20 rounds, against 1555 before, and passes 1800 by round 50 as before. The limits of these tests went from 65–85 % to 60–87 %, since gaps now vary around the target.

`GET /learn/next`, on the test database: median 10 ms among 60 sentences, 30 ms among 2000.

## Consequences

- New gaps start on average a little under the target: a letter always stays visible, and one letter hidden of two counts as the easiest.
- Many people on a small corpus make more gaps per sentence, up to `maxMasks`.
- **The gaps that the former rule removed stay removed.** Bringing them back changes data and waits for Alan's word: they are `failed` without being `contested`.
- The documentation says that a report removes a gap; its page on relevance is gone, and its address leads to "Something is wrong".
