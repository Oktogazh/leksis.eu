# ADR-0050 — The levels a corpus is for, and who edits it

- **Status:** **Accepted** on 2026-12-26; built.
- **Date:** 2026-12-26
- **Deciders:** Alan Kersaudy, who asked for the starter pack between 0 and 500, FLORES from 500, the levels on the corpus and not on the sentence, and a way for a bot to edit a corpus.
  What is marked *default* was chosen in the build.
- **Amends:** ADR-0047 (which sentences an exercise draws from), ADR-0041 and ADR-0042 (who edits a corpus).

## Decision

1. **A corpus may say the levels it is for**, `levels: { from, to }`, as levels of the people who play. Without them it is for everybody. FLORES says 500 to 1000.
2. **Below `from`, ordinary play leaves the corpus out.** `to` is not a limit: an easy sentence can still be played by anyone, and the draw prefers the difficulty that suits.
3. **A language is never closed to beginners** (*default*). Where the corpora for somebody's level have fewer than 40 sentences in the language (`levelSentences`), the corpora for higher levels are added, the lowest first.
   Most languages have FLORES alone: without this, nobody could begin them.
4. **What a person chose ignores levels**: one plugin, a course, the preview.
5. **A sentence nothing rates starts at the middle of its corpus's levels**: at the target of somebody of that level. In FLORES that is 450, where it was 200. Gaps already rated keep their rating.
6. **The levels are changed in the app**, on the page of the corpus. An import then leaves them alone.
7. **The owner of a plugin may let other accounts edit its sentences** (`maintainers`, 20 at most), a bot for instance. They add, change, remove and put back sentences, bring files, and set the levels.
   They do not close or delete anything, hide comments, name others, add a corpus, or change the plugin's title, summary, price or visibility.
8. **The app shows** who owns and edits a plugin, the levels of each corpus, the lowest and highest difficulty its files give, and the one of each sentence. The difficulty that comes from voters is
   not told: with a single voter it is that person's level.

## Consequences

- `scripts/push-corpus.mjs` publishes a directory through the same routes as the app, with the app password of a bot's account.
- The list of plugins does not carry the difficulties: reading them goes through every sentence.
- Somebody below 500 keeps the gaps of FLORES only in languages with fewer than 40 easier sentences.
