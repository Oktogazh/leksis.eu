# Leksis

A distributed, crowdsourced multilingual dictionary for low-resource languages,
built on the AT Protocol and ArangoDB. See [leksis.eu](https://leksis.eu).

> **Status:** In development, continuously released — `CHANGELOG.md`, the git
> tags and [docs/adr](docs/adr) are the source of truth for what exists.
>
> **Direction since 2026-12-20: learning first**
> ([ADR-0022](docs/adr/0022-learning-first.md)). `leksis.eu/` is becoming a
> language-learning app — cloze exercises on real sentences, rated with Glicko,
> drawn from corpora packaged as plugins (FLORES-200 first) — so that learners
> become the dictionary's contributors. The dictionary below is kept, nothing
> deleted, and lives under `/dictionary`; its loops pause meanwhile. The
> learning app is live since v0.31.0. Newest: a look of its own with colours one
> chooses ([ADR-0051](docs/adr/0051-daylight-its-colours-and-the-icon.md)) and a
> welcome for newcomers ([ADR-0052](docs/adr/0052-the-welcome-and-the-first-steps.md)).
>
> Content loops 1–5 are live (languages, entries, definitions, tree-shaped
> definitions with a grammatical-tag worklist, and **translations as a graph of
> senses** — [ADR-0011](docs/adr/0011-semantic-network.md)). Loop 6 is under way:
> contributors now have a page showing everything they have published, read
> straight from their own PDS, with the means to withdraw any of it
> ([ADR-0012](docs/adr/0012-contributor-page-and-record-deletion.md)); search is
> the unbuilt half. In parallel the **morphology arc** is through generation:
> a language declares its grammatical primitives, **which features define a
> headword** of each category, and the one abbreviation it prints for each — so
> an ordinary masculine noun and a collective noun cited in the plural are two
> categories, one step apart in the tree — while an `eu.leksis.paradigm` record
> draws the inflection tables cell by cell and carries the rules that fill them
> from the lemma. See
> [ADR-0006](docs/adr/0006-grammar-layer-primitives.md),
> [ADR-0007](docs/adr/0007-grammar-layer-inherent-combinations.md),
> [ADR-0016](docs/adr/0016-grammar-layer-rules.md),
> [ADR-0019](docs/adr/0019-category-axis-merge.md), which merged the separate
> axes and layout declarations ([ADR-0008](docs/adr/0008-grammar-layer-axes-and-single-sourced-labels.md),
> [ADR-0009](docs/adr/0009-grammar-layer-layout.md)) away, and
> [ADR-0020](docs/adr/0020-categories-without-axes.md), which removed the axis
> from the category too: what a word's forms vary over is the tables' business. Export —
> Hunspell, UniMorph, CoNLL-U — is the arc's last layer and is not built.
> Beside the grammar, a language also declares the rest of a dictionary's front
> matter — lexicographic labels (register, domain, usage) and plain
> abbreviations — and every label is keyed on the tag it names
> ([ADR-0010](docs/adr/0010-labelled-tags-and-lexicographic-labels.md)).
> Newest: **example sentences, and the sources they are cited from**. A
> definition can now show a sentence attesting the sense, and the work that
> sentence was taken from is a record of its own (`eu.leksis.source`, keyed on
> its OCLC number) — so a citation is written **once** and every entry quoting
> the work renders it from there, which is what makes correcting a citation
> possible at all when the citing entries live on strangers' servers. An entry
> cites the **number, never a record URI**, so a citation is valid before anybody
> has described the work and can only degrade, never break
> ([ADR-0014](docs/adr/0014-sources-and-example-sentences.md)).
>
> Work advances in **loops — units of work, not units of time.** An earlier
> plan framed these as calendar weeks; that framing is retired.

## Monorepo layout

```
apps/web        React + Vite + Tailwind frontend (served by nginx in prod)
apps/api        Hono + Node AppView API, ArangoDB connection, /health
packages/types  Shared TypeScript types
```

Tooling: **Turborepo** + **npm workspaces**. Deployed to a **single VPS** via
**docker-compose** (ArangoDB + API + web behind **Caddy**), released by
**GitHub Actions** on version tags. See
[docs/adr/0001-database-hosting.md](docs/adr/0001-database-hosting.md) for why.

## Prerequisites

- Node 20+ (22 recommended) for local dev
- Docker + Docker Compose for running the full stack
- A VPS (e.g. Hetzner CX22, ~€4/mo) for production

## Local development

Two ways to run it:

**A. Node directly** (fast iteration on the apps):

```bash
npm install
cp apps/api/.env.example apps/api/.env   # point ARANGO_URL at a local/remote ArangoDB
npm run db:init                          # create the database + empty collections
npm run dev                              # web on :5173, api on :8080
```

> **Testing login locally:** the dev server binds **http://127.0.0.1:5173**
> (not `localhost`) because AT Protocol's loopback OAuth callback always targets
> `127.0.0.1`. If you open `localhost`, the app redirects you to the `127.0.0.1`
> origin automatically so the whole login flow shares one origin. Production over
> HTTPS has no such constraint.

**B. Full stack via compose** (mirrors production, includes ArangoDB):

```bash
cp .env.example .env                     # set ARANGO_ROOT_PASSWORD
docker compose up -d --build
docker compose exec api npm run db:init  # once, to create collections
# web + API now served by Caddy on http://localhost  (API under /api)
```

Check the API: `curl localhost/api/health` (compose) or `curl localhost:8080/health` (Node).

## Deployment

One VPS, four containers (Caddy, web, api, arangodb). ArangoDB is never exposed
publicly — only the other containers reach it. See the
[CHANGELOG](./CHANGELOG.md) for the full server setup and CI/CD wiring.

See [CHANGELOG.md](./CHANGELOG.md) for what exists so far, and the development
timeline for what comes next.
