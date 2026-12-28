# ADR-0052 — The welcome, and the first steps

- **Status:** **Accepted** on 2026-12-28; built.
- **Date:** 2026-12-28
- **Deciders:** Alan Kersaudy (`docs/plan/2026-12-27-new-look-and-omnilingual.md`, his answers of 27 December). What is marked *default* was chosen in the build.
- **Amends:** ADR-0023 (amendment of 2026-12-23, §2: Learn only for who added a course; §5: finishing a lesson leads to Play), ADR-0039 (what a course not added opens), ADR-0028 (the
  first rounds).

## Context

Somebody new met an exercise of ordinary difficulty in a language they had not chosen, at a level of 300 they could not explain, and nothing told them there was a course. To log in
they needed an account they could not make from Leksis.

## Decision

1. **On a first visit, Play is the welcome.** It asks which languages, one or several, then shows in each the first word of a first sentence, to complete. The word is written in full above:
   nobody can fail to see what is asked. The level counts **from 0 to 300**. The rule that everybody begins at 300 does not change.
2. **The same word for everybody**: the first word of the first sentence of a corpus made for level 0 up (ADR-0050), its last one or two letters missing. `GET /learn/welcome` gives it. Nothing
   is written, and nothing counts. A language without such a corpus goes straight to Play.
3. **Who has played never sees it**: this browser says so, or their account. An account's server is waited for four seconds at most; without an answer, Play comes. Somebody who logged out, or
   whose login ran out, has played.
4. **The first five exercises in a language are easier**: the first aims 100 points lower and a new gap in it hides one letter, the last of a short word; the next ones less and less.
5. **Learn is in the menu once a public course teaches a language one practises**, and names those courses. Adding one stays a choice.
6. **"I have finished" leads to the sentences of the lesson without the course added**, for the lessons open to everybody. The server gives a session those it finished, nothing more.
7. **"Create an account" leads to Bluesky's sign-up** (*default*), and back to Leksis logged in. The password is typed there and nowhere else. It cannot be `pds.leksis.eu`: that server refuses
   visitors, and its accounts may upload corpora (ADR-0025). Opening it is a decision of its own.

## Consequences

- A link to a language (`/#cy`) opens Play in it, without the welcome, and the language chosen there is kept.
- Whoever leaves at "300" without going on sees the welcome again at their next visit.
- The first word is only as good as the first sentence of the corpus. The starter pack covers 109 languages; all but English are still to verify.
- When several corpora begin at level 0 in a language, the one whose name comes first gives the word.
