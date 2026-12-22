# Learning first: the plan of 20 December 2026

Status: **accepted by Alan on 2026-12-20** (his answers to the conflicts board, transcribed below).
It supersedes ADR-0021's "separate app, separate database" shape. The night run turns it into
ADR-0022 and code. Where this file and an older ADR disagree, this file wins.

Board with the maps: https://claude.ai/artifact/DNc3ajkyQEkiUqMHBJ4JFC (private to Alan).

## 1. Decisions (Alan, 20 Dec)

1. **Learning comes first.** The language-learning app is built before the dictionary is
   finished, so that learners become the dictionary's contributors. The dictionary is kept
   (no code deleted) but hidden as a sub-project: `leksis.eu/` becomes the learning app,
   the dictionary moves under `/dictionary`, out of the main navigation.
2. **One app, one database.** Learning lives in `apps/web` and `apps/api`, in the `leksis`
   ArangoDB database. `apps/elo-api`, `apps/elo-web`, the `elo` database, the
   `elo.leksis.eu` Caddy block, `ELO_ADDRESS` and the separate `test-elo` job are folded
   in or removed. `packages/glicko` stays.
3. **Corpora are not PDS records.** FLORES or a Bible are far too heavy for a PDS. A corpus
   is a Hugging-Face-like repository of sentences, in whatever file format, brought in by an
   **importer** (a script now, an interface later where anyone adds their own segments).
   *No conflict with "every linguistic resource is a user-authored record" (Alan, 21 Dec):*
   that rule covers **new** linguistic data, data that did not exist before (translations,
   grammatical descriptions, definitions, media, votes), which must live on the author's PDS
   so it stays public and in the wild. Text already published and available elsewhere (FLORES,
   a Bible) is not new data and has no reason to be copied into a PDS.
4. **The first corpus is FLORES-200, not Belebele.** It is well segmented: dev (997) and
   devtest (1,012) are merged into one corpus of 2,009 segments in 204 language codes.
   Licence CC BY-SA 4.0. Languages are stored as **BCP 47 tags** (IETF); the FLORES codes
   (`ukr_Cyrl`, `cmn_Hans`, …) are mapped, and any doubtful mapping is checked by a
   sub-agent and listed for Alan. A corpus may contain languages that are not playable yet.
   A second corpus: the **Ukrainian learning corpus** built from the 152 synthetic sentences
   (`~/Repos/labour-noz/livrables/T010/`, Ukrainian level work), meant for learning
   Ukrainian; its translations help learners but it is not a source corpus for others.
5. **Plugins.** Corpora are packaged like Claude's skill or plugin library: a store where
   people browse, select, play, learn, and buy private ones. A plugin holds one or more
   corpora and, later, media and lessons. Public by default; a teacher's plugin may be
   private and paid. **What evaluates stays accessible, what teaches may be private**:
   segments of a private plugin are still served to everyone, but only at random inside
   normal play, never browsable or selectable by plugin. Normal play draws items from every
   available **quality-certified** corpus, so playing both teaches the player and rates masks.
   Alan's Fluens Breton method will later become a plugin for Breton.
6. **Exercises are derived on the fly by the front** for now, with a door left open for
   richer exercises. Mask kinds to try at random: a whole word minus its first letter; part
   of a word; one letter inside a word. Scripts without spaces or alphabets (Japanese,
   Chinese) work through a **virtual keyboard** in the play interface.
7. **Exercise documents** (Alan's idea, adopted as the default; alternatives in §3): **one
   exercise document per item** (a segment, or an entry treated as a "mini segment"). It
   lists every mask tried on that item with its own rating and counts, the proven ones and
   the failed (irrelevant) ones. The front fetches it: if it exists it balances proven
   masks against new ones and never re-creates a failed mask; if not, it creates one. Only
   masks that prove relevant are kept as playable; failed ones are kept only as "do not
   retry". Attempts are logged per round in an append-only collection.
8. **Translations are graph edges** between segments (and later entries), not "same corpus
   + same address". A **per-language corpus document** (corpus × language, an "edition")
   tracks every address of the corpus in that language: translated, to translate, to
   verify, the language it was translated from. That is what makes a corpus observable
   per language. Competing translations are several edges from the same source.
9. *(Amended 22 Dec: daily practice records do go on the PDS, see the plugin plan §4.)* **No progress records on the PDS for now.** The PDS is the login. Only translations,
   media, definitions and votes will ever be published as records. Ratings and attempts
   live in ArangoDB.
10. **Ratings.** Glicko-2, with two changes: an update is weighted by the mask's certainty
    (a miss on a mask whose rating is still uncertain costs the learner little), and a
    learner's rating never drops below 0.
11. **Learners and teachers are the same people.** Ability is shown first by rating in the
    cloze exercises; consensus voting on proposals comes later and builds on it. This
    supersedes the weighted-voting design note when it is written up.
12. **Example sentences live in segments only.** Entries reference segments; they no
    longer hold sentences (dictionary change, done when the dictionary resumes).
13. **Entries can be exercised**: an entry's headword can be masked like a mini segment.
14. **Corpus versions** evolve as patches to a plugin (with conversion rules when needed),
    not as a whole new corpus. Superseded segments keep `current: false`.
15. **Release gate.** The old testset is to be reviewed later with Alan (its own project).
    For now a **new tiny testset** checks the learning section. The `docker compose build`
    gate stays.
16. **Infra files** (`docker-compose.yml`, `Caddyfile`, `.github/workflows`) may be changed
    by Claude without asking first; every change must be reported to Alan.
17. **Publishing.** Alan asked for the change to land on master and to be published
    through the CI/CD pipeline (a `v*` tag deploys).
18. **Documentation section in the app** (`/docs`): the philosophy, the Glicko algorithm in
    full, the corpus format, the settings that build an exercise, and how to build, load
    and sell a plugin. Written for newcomers.
19. The speakers' workshop (old plan §10) is set aside.

## 2. Data model (all in database `leksis`)

| Collection | Kind | Holds |
|---|---|---|
| `languages` | document (existing) | + `keyboards[]` for the virtual keyboard |
| `entries` | document (existing) | unchanged tonight |
| `plugins` | document | id, title, owner DID, visibility (public/private), price, certified, corpora[] |
| `corpora` | document | id, plugin, title, licence, source citation, version, size (addresses), description range, difficulty bands, source language |
| `editions` | document | one per corpus × language: per-address state (translated / to translate / to verify), segment key, translated-from, counts, completion % |
| `segments` | document | text, language, author (DID or import), version, current, origin {corpus, address} for provenance only |
| `translations` | **edge** | segment → segment (source → translation), preference |
| `exercises` | document | one per item (segment or entry): masks[] {kind, start, end (graphemes), answers[], rating, rd, vol, plays, correct, state: proven / trial / failed} |
| `attempts` | document | append-only: exercise, mask, learner, answer, correct, hint shown, hint language, ratings before, playedAt, receivedAt |
| `learners` | document | session id, DID (after login), ratings per language {r, rd, vol} floor 0, known languages |

Media and lessons (`media`) come with paid plugins, after the first release.

## 3. Alternatives Claude was asked to weigh

- **Exercise documents.** (a) One document per item with all its masks (adopted): one
  fetch, failed masks remembered for free; risk = a hot document when many learners play
  the same item; mitigated because attempts are appended elsewhere and the document is
  updated by one small AQL `UPDATE`. (b) One document per mask: no contention, but the
  front needs a query to learn which masks failed. Revisit (b) if contention appears.
- **Mask generation.** Besides Alan's three kinds: masks chosen by frequency (hide a word
  that appears often in the corpus first) and masks aligned with a dictionary entry
  (the hidden word links to an entry). Both are proposals, not built tonight.

## 4. Alan's answers of 20 Dec evening (board, page "Priorities") — settled

- **Exercise document**: one per segment (and per entry), as in decision 7. Not one per mask.
- **Hidden character**: a Unicode grapheme cluster, with an option for a language to declare
  its own alphabet (e.g. Breton `c'h` as one letter) at the language level. Build the
  grapheme default now; leave a typed, optional `alphabet` declaration on the language
  (unused if absent).
- **Who may upload / certify corpora**: for now only Alan (`alankersaudy.bsky.social`) and
  the accounts managed on Leksis's own PDS (`pds.leksis.eu`). Enforce it in the importer and
  any upload route with an allow-list in configuration; everything those accounts upload is
  certified for normal play.
- **Payments**: Stripe, much later. Build no payment code now; the store may show a price.

## 5. Remaining defaults (the night run takes these without asking)

The night run takes the default named here and lists the question in its morning report.

- Where do corpus files live (default: the importer reads the upstream archive; the repo
  keeps only the manifest and the code mapping)?
- One rating per studied language, or per (studied, hint) pair (default: per studied language)?
