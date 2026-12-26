# Corpora

A corpus is a repository of sentences brought into the `leksis` database by an importer
(ADR-0022 §6). It is not a PDS record: FLORES or a Bible is far too heavy for a PDS. This
directory holds the corpora Leksis ships, one sub-directory each, in the format below.

| Directory | Corpus | Lines committed? |
|---|---|---|
| `flores200/` | FLORES-200, dev + devtest merged: 2,009 addresses in 204 language varieties (CC BY-SA 4.0) | No. The importer reads the upstream archive; only the manifest is here, and the code table is `src/corpus/flores-codes.ts` |
| `uk-learning/` | Ukrainian learning corpus: 152 synthetic sentences (unreviewed, so `to-verify`) with French hints | Yes, a few dozen KB |
| `ta-first-words/` | 56 Tamil words of the course `../courses/tamil-first-words/`, with English hints (unreviewed, so `to-verify`) | Yes |
| `leksis-interface/` | The app's own texts, English and French, listed and translated but never played | Yes |
| `br-fluens/` | Breton sentences of the reviewed lessons of the course `../courses/fluens/`, with French hints (drafts are `to-verify`). An address never changes; new lessons add theirs at the end | Yes |

The **testset fixture** `lxc-learning` (10 addresses in the quarantined tags `qtp`/`qtq`) is in
the same format but lives at `scripts/fixtures/corpora/lxc-learning/`, outside this directory,
so the api image never carries it and no deploy imports it. Import it into a local database
only (`leksis-testset` skill, §3.6).

## The directory format (version 1)

```
<corpus>/
  manifest.json      the corpus, its plugin, and one file per language
  <tag>.jsonl        one JSON object per line, one line per address
```

### `manifest.json`

```json
{
  "format": 1,
  "id": "uk-learning",
  "title": "Ukrainian learning corpus",
  "summary": "Prose shown in Plugins.",
  "licence": "CC-BY-SA-4.0",
  "citation": "How to cite it.",
  "url": "https://…",
  "version": "1.0.0",
  "sourceLanguage": "uk",
  "addresses": 152,
  "description": [1, 3],
  "levels": { "from": 500, "to": 1000 },
  "difficultyBands": [{ "label": "B1–B2", "from": 600, "to": 800 }],
  "plugin": { "id": "uk-learning", "title": "…", "summary": "…", "visibility": "public", "price": null },
  "files": { "uk": "uk.jsonl", "fr": "fr.jsonl" },
  "upstream": { "adapter": "flores200", "url": "https://…", "sha256": "…" }
}
```

- `id` and `plugin.id`: lowercase letters, digits and hyphens. They are the document keys.
- `licence` (optional): an SPDX identifier. Left out when the sentences carry none; the app then
  shows nothing. `version`: bumped by every patch (ADR-0022 §11).
- `sourceLanguage` and every key of `files`: **lowercase BCP 47 tags** (`uk`, `zh-hans`).
- `purpose` (optional): `learning` (default, played as exercises) or `reference` (listed and
  translatable, never played — `leksis-interface`, built by `scripts/build-interface-corpus.mjs`).
  The source language must have a file.
- `priority` (optional): a whole number from 1. Translate gives the sentences of these corpora before the others, 1 first,
  until the language has them all and the person has judged them all.
- `addresses`: the size of the corpus. Every address is an integer from 1 to this number.
- `description` (optional): the first and last address that describe the corpus to a reader.
- `levels` (optional): the levels the corpus is for. Play draws from it once somebody reaches `from`, and its
  sentences without a difficulty start at the one that suits the middle of the range (ADR-0050).
- `difficultyBands` (optional): named ranges of starting difficulty, on the rating scale.
- `plugin`: the plugin the corpus belongs to; created on first import, the corpus added to it
  afterwards. `price` is display only (no payment code exists).
- `upstream` (optional): when the lines are not in the directory but read from an upstream
  archive at import time by the named adapter. `files` then names the files the adapter would
  emit, and `sha256` pins the archive.

### `<tag>.jsonl`

```json
{"address": 1, "text": "Мене звати Олена.", "state": "to-verify", "difficulty": 150, "tags": ["présent"]}
{"address": 1, "text": "Je m'appelle Olena.", "from": "uk", "label": "A1 1"}
```

| Field | Required | Meaning |
|---|---|---|
| `address` | yes | Integer in 1..`addresses`, unique within the file. The same address in two files is the same sentence. |
| `text` | yes | Non-empty, one line, no leading or trailing whitespace. |
| `from` | outside the source language | The language this text was translated from; it must have a line at the same address. The source language has no `from`. |
| `sourceHash` | no | The first 10 hex digits of the sha256 of the text it was translated from. Once that text has changed, the translation counts as `to-verify` and is no longer linked to the source. |
| `state` | no | `translated` (default) or `to-verify`. An address with no line is `to-translate`. |
| `label` | no | The upstream position (`dev 1`, `GEN 1:1`), provenance only. |
| `difficulty` | no | Starting difficulty on the rating scale. |
| `tags` | no | Free strings (grammar point, register). On a source line, `plural:two`, `plural:few`… mean that only languages with that plural form need it. |

A language file may be partial: missing addresses are a warning, not an error.

## What the importer writes

| Collection | One document per | Key |
|---|---|---|
| `plugins` | plugin | `plugin.id` |
| `corpora` | corpus | `id` |
| `editions` | corpus × language: per-address state, segment, source language; counts and completion | `{corpus}:{tag}` |
| `segments` | address × language × text; `current: false` once superseded | `{corpus}.{tag}.{address}.{sha256(text)[0:10]}` |
| `translations` (edges) | line with a `from`: source segment → this segment | hash of both ends |

Where nobody wrote (see below), segment keys being derived from the text, a re-import writes nothing, a changed text becomes
a new segment and archives the old one (`current: false`) with its edges, and nothing is ever
deleted. A changed `difficulty` is written on the stored segment and moves the masks nobody has
played to their new start; a mask already played keeps its rating. The values are absolute, so a
second run changes nothing, and a line without a `difficulty` leaves the stored one. Translations are graph edges, not "same address": the address is provenance only.

## What people write

Translations, corrections and votes are records on their authors' PDSs
([ADR-0026](../../../docs/adr/0026-contributed-segments.md)). **An import never overwrites or archives
them.** Where somebody wrote, the text of the files is one version among others: a changed line is shown if
the files' former text was, and waits beside the person's otherwise. To make a person's text the files' own, copy
it into the files. Languages added in the app, and whether the corpus is closed, are kept too.

After losing the database: `db:init`, the imports, then `npm run contributions:rebuild -w @leksis/api`, which
reads the records again from the PDSs (`-- --did <did>` for one account).

## Running it

```bash
# validate and plan only (no database connection)
npm run import-corpus -- corpora/uk-learning --uploader alankersaudy.bsky.social --dry-run

# write into the database named by ARANGO_URL / ARANGO_DB (apps/api/.env locally)
npm run import-corpus -- corpora/uk-learning --uploader alankersaudy.bsky.social

# FLORES: point --source at the upstream archive (sha256-checked, extracted to a temp
# directory and removed) or at its extracted directory; --emit writes the directory format
npm run import-corpus -- corpora/flores200 --uploader alankersaudy.bsky.social \
  --source /path/to/flores200_dataset.tar.gz [--emit /tmp/flores-dir]
```

Paths are relative to `apps/api`. The whole corpus is validated before anything is written.

**On the server.** The deploy job (`.github/workflows/ci.yml`) imports every corpus of this directory,
then the Breton course, inside the `api` container after `db:init`, on every tag; re-running an
unchanged one writes nothing. The new version is already serving by then, so a failed import turns the
deploy red without stopping the site; the imports after it do not run.
The api image carries the FLORES archive at `/opt/corpora/flores200_dataset.tar.gz`, fetched
and sha256-checked at build time (`apps/api/Dockerfile`), so git never holds the sentences.

**Who may import.** `--uploader` is resolved (handle → DID → DID document, both directions
verified) and must be on the allow-list (ADR-0022 §10): the `CORPUS_UPLOADERS` variable, a
comma-separated list of handles, DIDs and `pds:<origin>` entries, defaulting to
`alankersaudy.bsky.social,pds:https://pds.leksis.eu`. A `pds:<origin>` entry allows the accounts which
that server confirms it hosts, deactivated ones excepted; it is asked at each import, unless the list names the account
itself, as it does for the deploy's. Resolution fails closed, and so does a server that does not answer.

**Where it writes.** Only to `127.0.0.1`, `localhost` or the compose stack's internal
`arangodb` host, unless `--allow-remote` is passed.

## The interface corpus

`leksis-interface/en.jsonl` is made from `apps/web/src/i18n/locales/en.json`. The tests fail when the
two differ, or when a French text is missing or was made from an older English text. After changing
the English, from the repository root:

```bash
node scripts/build-interface-corpus.mjs                       # addresses, texts, version
node scripts/build-interface-corpus.mjs --texts fr texts.json # { "learn.next": "Suivant", … }
```

`texts.json` holds the texts written or read again, by i18n key (the `label` in `en.jsonl`); it is not
committed. Vocabulary and typography: `leksis-interface/GLOSSARY.fr.md`.

The app reads the translations from the database (`GET /interface/:tag`), so what is imported or
corrected there shows without a release. A text without translation shows in English. A language is
listed in the app from 1 % of the texts, with its completion, and chosen by itself for a browser in
that language from 80 % (`packages/types/src/interface.ts`).

## Courses

A plugin may also carry a **course**: lessons with a text, a recording and the sentences they
introduce ([ADR-0023](../../../docs/adr/0023-courses.md)). The courses Leksis ships are in
`apps/api/courses/`. A course is its own directory:

```
<course>/
  course.json          the course and its lessons, in order
  description.fr.md    optional
  lessons/01.fr.md     one Markdown file per lesson and text language
```

`scripts/fixtures/courses/lxc-learning/` is a complete small example. The fields and their limits
are in `packages/types/src/course.ts`. `plugin` is the same id as in the corpus manifest: import the
corpus first.

From the repository root (paths are relative to `apps/api`):

```bash
# Check everything, write nothing, no database needed. Lists what would be removed from the texts.
npm run import-course -- ../../scripts/fixtures/courses/lxc-learning --dry-run \
  --corpus ../../scripts/fixtures/corpora/lxc-learning

# Check and publish.
npm run import-course -- ../../scripts/fixtures/courses/lxc-learning --uploader testaccount.leksis.eu
```

The Breton course, corpus first (add `--dry-run`, and `--corpus corpora/br-fluens` on the course, to
write nothing):

```bash
npm run import-corpus -- corpora/br-fluens --uploader alankersaudy.bsky.social
npm run import-course -- courses/fluens --uploader alankersaudy.bsky.social
```

- `--corpus <dir>` (repeatable) names the corpora whose addresses a dry run checks. A real import
  checks them in the database.
- `--skip-media` does not contact the hosts of the recordings. Use it in a deploy.
- Importing the same course again writes nothing. A changed lesson becomes a new document and the
  old one keeps `current: false`.
- **A course edited in the app, or with a draft there, is left untouched**: the command says so and
  ends normally.
- Only the plugin's owner can import its course.
