# ADR-0040 — A corpus's own language is worked on like the others

- **Status:** **Accepted** on 2026-12-26.
- **Date:** 2026-12-26
- **Deciders:** Alan Kersaudy (`docs/plan/next-run.md`, section 11). What is marked *default* was chosen in the build.
- **Amends:** ADR-0026 §2 (the record of a text) and §3 (what a correction of the original does to its translations); ADR-0029 (the ways into Write and Judge).

## Context

The texts of the interface could not be improved in English: no button, no progress, nothing in Judge. In French the button was missing too, for another reason:
the pages of a corpus offered to write only, so a language with every text written had no button left, however many of them waited for a judge.
Improving a text in its own language is translating it into a better version of that language: the same act, the same data.

## Decision

1. **Every language of a corpus has the same buttons, states and lists**, its own included. A language with something to write offers "Translate"; one with
   nothing to write and something to judge offers "Judge" (*default*). That the others are translated from it stays, as a line of information.
2. **The files say whether an original is verified**, as for any language: `state`, `translated` when left out (*default*). The interface corpus's English is
   now `to-verify`, as its French is. The originals of the other corpora stay as their files have them.
3. **A version names the text it was written from**: `replaces` on the record, served and shown in the history.
4. **"The meaning is the same"**: `sameMeaning` on `eu.leksis.segment`. The author of a new original can say it, unticked at first; its translations then stay
   verified. It holds from one version to the next, in both directions, and only between texts the corpus had.
5. **A version below 0 says nothing any more**: voting it down undoes what its author said of its meaning.
6. **What stays apart:** the list of the addresses comes from the corpus's own language, whose line stays when all its versions are below 0; when its text
   changes its translations are to verify again; `outdated` is never said of an original.
7. The app's own texts keep their rule: one that loses `{{count}}` is refused.

## Consequences

- The link made when a source changes is marked `carried` on `translations`: it says what a text is a hint for, not what it was made from.
- The published lexicon has to be published again for others to see `sameMeaning`. The app does not need it.
- Any language can be the source of a translation. The server applies `sameMeaning` to all; the page offers it for the corpus's own language only (*default*).
