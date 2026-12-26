# ADR-0029 — Translate: a home, and three pages under one bar

- **Status:** **Accepted** on 2026-12-24. Built: the home, the settings, Write, and the way from an exercise and back.
  Judge and Yours (decisions 8 to 11) are built too.
- **Date:** 2026-12-24
- **Deciders:** Alan Kersaudy (`docs/plan/night/PLAN-translate-and-leaderboards.md`, "The flow"). What is marked *default* was
  chosen in the build.
- **Amended by:** ADR-0040: a corpus's pages also lead to Judge, in its own language too.
- **Amends:** ADR-0026: its screens. The records, the votes (ADR-0027) and the outbox do not change.

## Context

Translating started from the page of a corpus, one corpus at a time. Correcting a sentence met in an exercise used another
screen, a window over the game. One screen for each task is enough, wherever one comes from.

## Decision

1. **Addresses.** `/translate?l=<language>` is the home; `/translate/<language>/write`, `/judge` and `/yours` are the pages.
   `corpus=` limits them to one corpus, and its absence means every corpus. `n=<corpus>.<address>` is the sentence open. The former
   `/corpus/<corpus>/translate/<language>` is rewritten to them.
2. **Write knows two cases**, an empty field or the text to correct (`fix`). It never shows somebody else's version, unless it is that text.
   Send always leads to Judge on that sentence.
3. **`GET /corpora/write` gives up to ten sentences**, with the texts that help to read them. There is no service worker: an
   open page goes on without a network with what it fetched ahead, kept in memory. What is written goes to the outbox of
   ADR-0026, which sends each text once.
4. **The server does not go back to the beginning.** At the end of the text, the browser asks again from the start, and then
   for the sentences it had skipped.
5. **An exercise left to be corrected is kept whole in the tab** (`play-return.ts`, `sessionStorage`): the round, its result, the answer
   and the scroll. It survives a reload and a login. It is forgotten when another exercise is asked for, or when somebody
   else is there. The answer to the reason given is kept with it, since it may come while one writes.
6. **The way back in the bar** lasts until one goes to the home of Translate (*default*). Play in the switch and in the menu leads
   to the exercise as long as it is kept.
7. **Settings are kept in the browser** with the drafts, and forgotten on logging out (*default*). Without a choice, the languages that
   help are the interface's, those the person knows and the browser's, three at most (*default*).

8. **Judge lists every version but those their author replaced**, the best first. Those below 0 come last with their score, as in
   the drawing, and can be voted on, since votes can bring them back (ADR-0027). They carry no other mark (*default*). A sentence
   whose versions are all below 0 is not offered in Judge: it is to write again.
9. **A vote shows at once, with the score it makes.** The browser takes out of the score what the account's last word weighed and adds
   what the new one will: the API gives both (`votes[].weight`, `weight`), **to the account itself only**, since a weight tells a
   level. Judge asks for the sentence with the account's word (`eu.leksis.corpus.getOwnVotes`, one use, as in ADR-0025); without it,
   the sentence shows all the same and a vote counts for 1 until it arrives. When the vote arrives nothing moves, unless
   somebody else voted or the level changed in between. The order stays as long as the sentence is open, so that no version moves away
   from under the finger (*default*).
10. **The same thumb again takes the vote back.** On one's own version the vote for it is the text itself: it cannot be taken back, and
    the page says so (*default*). One may vote against it.
11. **Yours says "not shown" when no version is** (*default*), since "another one is shown" would be false. The list is read again when a
    text or a vote arrives.

## Consequences

- What a vote weighs is told to nobody else, but the total of a version is public, and so is who voted. **With a single vote, its weight
  can be worked out from the score**, hence the level its author had when it arrived (ADR-0027, Consequences).
- `effects` stays in the answer, empty, for the pages still open on v0.40.0. It goes in the release after v0.41.0.
- A page loaded again without a network has no sentence to offer, as before: only the texts already kept are there.
- The level sent with "Near my level" is the one the browser shows. It only orders sentences; the weight of a vote stays the server's.
- Somebody else may write the same sentence between its fetch and Send. Both versions are kept, and votes decide.

## Amendment, 25 December 2026: corpora that go first

A manifest may carry `priority`, a whole number from 1. As long as one of those corpora has a sentence left for this person, "Any" chooses among the sentences of
the smallest number only; the level and the order chosen by the person apply within them. The level therefore gives way: a strong translator is given easy
sentences first. That is the aim, since a language without its everyday sentences is of no use to beginners. Skipping leads to the next corpora.
