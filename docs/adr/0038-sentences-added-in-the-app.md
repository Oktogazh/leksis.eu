# ADR-0038 — The owner of a corpus adds sentences in the app

- **Status:** **Accepted** on 2026-12-25; built. §4 amended by ADR-0041.
- **Date:** 2026-12-25
- **Deciders:** Alan Kersaudy (`docs/plan/2026-12-25-public-by-default.md`, E4). What is marked *default* was chosen in the build.
- **Amends:** ADR-0022 §3 (a corpus comes only from files).

## Context

A sentence was added to a corpus by editing its files and importing them on the server. The owner of a corpus who reads a book wants to add a
sentence, its translation and its page when they meet it. An import makes the database follow the files, so a sentence they do not hold would be
archived, and a new line in the files could take its address.

## Decision

1. The sentences added in the app are segments of the same corpus, at addresses **above 1,000,000** (`ADDED_AFTER`). A manifest may not declare more
   addresses than that. *Default.* A second corpus, as the lessons of a course have, would have split one book in two.
2. An import neither archives these segments nor drops their rows from the editions, and counts the editions again with them.
3. Only the plugin's owner, checked by the account's token (ADR-0025). Not in the corpora written by the lessons of a course, nor in the app's own
   texts, whose keys are in its code.
4. A sentence is played, translated and voted on like the others. It can be removed as long as nobody wrote or voted on it: its segments are then
   kept with `current: false`, as an import does. Its address is not used again. *Default.*
5. The page is stored as the `label` of the segments, already shown with a sentence. *Default.*

## Consequences

- These sentences are in the database only, not in the files nor on the owner's PDS: a backup of the database is what keeps them. A record for each
  would let a corpus be rebuilt from the network; it waits until somebody other than the owner of the files uses this.
- The number of addresses shown for a corpus is that of its files.
