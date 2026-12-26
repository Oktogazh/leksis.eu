# ADR-0042 — A plugin is added in the app, from its files

- **Status:** **Accepted** on 2026-12-26; built.
- **Date:** 2026-12-26
- **Deciders:** Alan Kersaudy asked for it, to add a corpus without the server. What is marked *default* was chosen in the build.
- **Amends:** ADR-0022 §6 (a corpus came in with a command only); ADR-0027 (the owner of a corpus could settle for a version).

## Decision

1. **Teach has "Add a plugin"**: `manifest.json` and its `.jsonl` files, chosen together. `POST /corpora/import` reads, checks and writes them with
   the code of `npm run import-corpus`.
2. **The same accounts may do it**, those of `CORPUS_UPLOADERS`; what they add is certified. The account is checked before the files are read.
3. **Checked first, written after a second yes.** `check: false` alone writes. A name another account holds is refused. *Default.*
4. The files may weigh 10 MB, one import runs at a time. Corpora read from an upstream archive, and courses, keep the command. *Default.*
5. **The editor of a corpus shows what people did** on each sentence, by language (versions, votes for and against, comments), and lists these
   sentences alone. Who did it is not shown there.
6. **The owner no longer settles for a version.** The button, its route and its method are gone: votes decide. The choices already stored still count.

## Consequences

- A corpus of the repository is imported again at each deploy: files sent from the app for one of these last until then.
- The files are not kept: their owner does.
