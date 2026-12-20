# ADR-0021 — The cloze exercise (elo) lives in the monorepo, with its own database

- **Status:** **Superseded by [ADR-0022](0022-learning-first.md)** (2026-12-20) as to its shape:
  separate apps, separate `elo` database, `elo.leksis.eu` and the `test-elo` job are folded into
  `apps/web`, `apps/api` and the `leksis` database. Integrated on 2026-12-19, never released.
- **Date:** 2026-12-19
- **Deciders:** Alan Kersaudy
- **Builds on:** ADR-0014 (sources and example sentences), the weighted-voting design note.

## Context

Leksis describes words; it does not yet help anyone learn them. An omnilingual cloze exercise —
a letter or a word hidden in a real sentence, the learner finds it — had been prototyped offline
(nine single-file versions), then given a back end: a Hono API on ArangoDB, a static front, and a
speakers' workshop. It rates learners and exercises on one scale with **Glicko** (a Rasch logistic
regression with uncertainty), and logs every attempt with its prediction and its surprise in bits.

It shares Leksis's stack, its VPS, its ArangoDB server and its omnilingual aim, and its sentences
are meant to become dictionary examples (ADR-0014). Keeping it in a separate repository would
duplicate the infrastructure and the deploy pipeline for no gain.

## Decision

- **Three workspaces in the monorepo**: `packages/glicko` (the rating model, shared by API and
  front), `apps/elo-api` (Hono + arangojs), `apps/elo-web` (static front built with esbuild).
- **A separate database, `elo`**, on the same ArangoDB server. The API reads its own variable,
  `ELO_ARANGO_DB`, never `ARANGO_DB`, and refuses `leksis` and `_system`: a shared `.env` can
  never make the exercise write into the dictionary. The database can be dropped without
  touching Leksis.
- **Attempts never go through a PDS.** Only the server knows which exercise it issued; records
  on a PDS are forgeable and public. Every attempt is kept server-side in an append-only log,
  anonymously by default. Linguistic data (translations, sentences, corrections, new exercises)
  is written directly to the database by validated DIDs (`ELO_DIDS_VALIDES`), for now.
- **Exposure is fail-closed**, like the PDS and Aardvark: `ELO_ADDRESS` defaults to an internal
  listener; setting `ELO_ADDRESS=elo.leksis.eu` in `.env` publishes the exact-host Caddy block,
  which wins over the PDS wildcard. The name is on the `:9999` gateway's known hosts.
- **Corpus loading is not part of a deploy.** A deploy runs `db:init` (idempotent schema);
  loading Belebele (122 variants, about 300,000 sentences) is a manual, idempotent step
  documented in `docs/elo/README.md`.
- **CI** runs the exercise's tests against a real ArangoDB (`test-elo` job); a deploy needs both
  `verify` and `test-elo`.

## Consequences

- One pipeline: a broken exercise build blocks a Leksis release, and the reverse. The CI job
  keeps that visible on every push.
- The exercise's documentation and UI are in French, unlike the rest of the repository.
- Open: the real ATProto OAuth (simulated by a header in development), LM-measured surprise of
  each gap, a replay script for the attempt log, exercises for scripts written without spaces,
  and where the non-downloadable corpus sources live (they are not in this repository).
