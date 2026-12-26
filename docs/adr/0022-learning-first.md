# ADR-0022 — Learning first: one app, one database, corpora as plugins

- **Status:** **Accepted** on 2026-12-20; built (v0.31.0); **amended 2026-12-21, 2026-12-22 and 2026-12-23** (below),
  and by [ADR-0023](0023-courses.md) (decisions 9 and 18: courses, practice on the PDS) and
  [ADR-0024](0024-progress-follows-the-account.md) (decision 18: levels on the PDS too). Decision 12 is
  carried out by [ADR-0026](0026-contributed-segments.md). The target, the choice of the sentence and the failing of a
  mask are amended by [ADR-0028](0028-sentence-first.md).
- **Date:** 2026-12-20
- **Deciders:** Alan Kersaudy
- **Supersedes:** ADR-0021's shape — the separate `apps/elo-api` and `apps/elo-web`, the separate
  `elo` database, the `elo.leksis.eu` exposure and the separate `test-elo` CI job. What ADR-0021
  kept server-side stays server-side (attempts never go through a PDS), and `packages/glicko`
  stays.
- **Builds on:** ADR-0014 (sources and example sentences), ADR-0021 (the cloze exercise).
- **Source:** `docs/plan/2026-12-20-learning-first.md` (Alan's answers of 20 December). Where an
  older ADR and that plan disagree, the plan wins.

## Context

ADR-0021 brought a cloze exercise into the monorepo as a guest: its own API, its own front, its
own database, its own host name. One day later the question changed. Leksis needs contributors
before its dictionary is complete, and the people most likely to contribute to a low-resource
language's dictionary are the people learning it. A learning app that rates its learners also
tells the project who knows a language well enough to be trusted with its translations — the
ability that the weighted-voting design was going to have to infer some other way.

So learning stops being a side project and becomes the front door. This inverts the white
paper's priority ladder (dictionary → corpora → translation → usage tools) on purpose: the
dictionary is not abandoned, it is put behind the learning app that will feed it.

## Decision

### Product

1. **Learning comes first.** `leksis.eu/` becomes the learning app. The dictionary is kept — no
   code deleted — and moves under `/dictionary`, out of the main navigation.
2. **Learners and teachers are the same people.** Ability is shown first by rating in the cloze
   exercises; consensus voting on proposals comes later and builds on that rating. This
   supersedes the weighted-voting design note when it is written up.
3. **A documentation section** at `/docs` explains, for newcomers, the philosophy, the rating
   algorithm in full, the corpus format, the settings that build an exercise, and how to build,
   load and (later) sell a plugin.
4. **The speakers' workshop** of ADR-0021 is set aside.

### One app, one database

5. Learning lives in `apps/web` and `apps/api`, in the `leksis` ArangoDB database. `apps/elo-api`,
   `apps/elo-web`, the `elo` database, the `elo.leksis.eu` Caddy block, `ELO_ADDRESS`,
   `ELO_DIDS_VALIDES` and the `test-elo` job are folded in or removed. `packages/glicko` stays.

### Corpora

6. **Corpora are not PDS records.** A corpus (FLORES, a Bible) is far too heavy for a PDS. It is
   a repository of sentences, in whatever upstream file format, brought in by an **importer** —
   a script now, an interface later where anyone may add their own segments.
7. **The first corpus is FLORES-200** (CC BY-SA 4.0): dev (997) and devtest (1,012) merged into
   one corpus of 2,009 addresses in 204 language codes. Belebele, ADR-0021's corpus, is not the
   first. A second corpus is the **Ukrainian learning corpus** (152 synthetic sentences), meant for
   learning Ukrainian; its translations help learners but it is not a source corpus for others.
8. **Languages are BCP 47 tags.** Upstream codes (`ukr_Cyrl`, `cmn_Hans`, …) are mapped by a
   table committed as code; every doubtful mapping is checked and listed for Alan. A corpus may
   contain languages that are not playable yet.
9. **Plugins.** Corpora are packaged like a skill or plugin library: a store where people browse,
   select, play, learn and — later — buy. A plugin holds one or more corpora and, later, media and
   lessons. Public by default; a teacher's plugin may be private and paid. **What evaluates stays
   accessible, what teaches may be private**: a private plugin's segments are still served to
   everyone, at random inside normal play, never browsable or selectable by plugin. Normal play
   draws from every available **certified** corpus, so playing both teaches the player and rates
   the masks.
10. **Who may upload and certify, for now**: Alan (`alankersaudy.bsky.social`) and the accounts
    on Leksis's own PDS (`pds.leksis.eu`), through an allow-list in configuration enforced by the
    importer and any upload route. Everything they upload is certified for normal play.
11. **Corpus versions** evolve as patches to a plugin (with conversion rules where needed), not
    as a new corpus. A superseded segment keeps `current: false`, as everywhere else in Leksis.
12. **Translations are graph edges** between segments (later entries too), not "same corpus, same
    address". Competing translations are several edges from one source. A **per-language corpus
    document** — an *edition*, one per corpus × language — tracks every address in that language
    (translated, to translate, to verify, translated from which language), which is what makes a
    corpus observable per language.
13. **Example sentences live in segments only.** Entries reference segments and no longer hold
    sentences. This is a dictionary change, made when dictionary work resumes; until then
    ADR-0014's example sentences stand.

### Exercises and ratings

14. **Exercises are derived on the fly by the front**, with a door open for richer kinds. Three
    mask kinds are tried at random: a whole word minus its first letter; part of a word; one letter
    inside a word. The hidden unit is a **Unicode grapheme cluster**; a language may declare its own
    `alphabet` (Breton `c'h` as one letter) as a typed, optional field on the language, unused when
    absent. Scripts without spaces or without an alphabet (Japanese, Chinese) are played through a
    **virtual keyboard**, declared per language (`keyboards[]`).
15. **Entries can be exercised**: an entry's headword is masked like a mini segment.
16. **One exercise document per item** (a segment, or an entry). It lists every mask tried on that
    item with its own rating and counts and a state — proven, trial or failed. The front fetches
    it: if it exists, it balances proven masks against new ones and never re-creates a failed one;
    if not, it creates it. Only masks that prove relevant stay playable; failed ones are kept only
    as "do not retry". One document per mask was weighed and rejected for now; it is the fallback
    if contention on hot items appears.
17. **Attempts** are logged per round in an append-only collection, server-side.
18. **No progress records on the PDS for now.** The PDS is the login. Only translations, media,
    definitions and votes will ever be published as records; ratings and attempts live in
    ArangoDB.
19. **Ratings are Glicko-2 with two changes**: an update is weighted by the mask's certainty (a
    miss on a mask whose rating is still uncertain costs the learner little), and a learner's
    rating never drops below 0.

### Data model (database `leksis`)

| Collection | Kind | Holds |
|---|---|---|
| `languages` | document (existing) | + `keyboards[]`, + optional `alphabet` |
| `entries` | document (existing) | unchanged for now |
| `plugins` | document | title, owner DID, visibility, price, certified, corpora[] |
| `corpora` | document | plugin, title, licence if any, source citation, version, size, description range, difficulty bands, source language |
| `editions` | document | one per corpus × language: per-address state, segment key, translated-from, counts, completion |
| `segments` | document | text, language, author (DID or import), version, current, origin {corpus, address} for provenance only |
| `translations` | **edge** | segment → segment (source → translation), preference |
| `exercises` | document | one per item: masks[] {kind, start, end (graphemes), answers[], rating, rd, vol, plays, correct, state} |
| `attempts` | document | append-only: exercise, mask, learner, answer, correct, hint, ratings before, playedAt, receivedAt |
| `learners` | document | session id, DID after login, ratings per language {r, rd, vol} floored at 0, known languages |

Media and lessons arrive with paid plugins, after the first release.

### Process

20. **Release gate.** The old testset is set aside, to be reviewed with Alan as its own project. A
    **new tiny testset** checks the learning section; the `docker compose build` gate stays.
21. **Infra files** (`docker-compose.yml`, `Caddyfile`, `.github/workflows`) may be changed by
    Claude without asking first; every change is reported to Alan.
22. **Payments**: Stripe, much later. No payment code now; the store may show a price.

### Defaults taken where the plan left a question open

- **Where corpus files live**: the importer reads the upstream archive; the repository keeps only
  the manifest and the code mapping (the Ukrainian learning corpus's 152 sentences excepted). Raw
  corpora are never committed.
- **One rating per studied language, or per (studied, hint) pair**: per studied language.

Both are recorded as open questions for Alan.

## Consequences

- The white paper's priority ladder is inverted for the learning app: usage tools now come before
  corpora and translation tools are finished. Deliberate, and to be recorded as an amendment to
  the white paper.
- Dictionary loops (content loop 6, morphology layer 6) pause; nothing is deleted, and the routes
  stay reachable under `/dictionary`.
- One database means the guard ADR-0021 relied on — the exercise refusing to write into `leksis` —
  disappears. Learning collections are new and disjoint from the dictionary's; the reviewer's
  archival guardrails apply to `segments` as to `entries`.
- Corpora and ratings live off-protocol. Data ownership for corpora is the importer's allow-list,
  not a PDS; this is a conscious exception to "every linguistic resource is a user-authored
  record", justified by size, and limited to imported corpora — translations, media, definitions
  and votes will still be records.
- A private plugin cannot hide its segments from evaluation, by design.
- ADR-0021's French-language UI and documentation are folded into the main app's i18n.

## Action items

1. Corpus format, validator and importer (FLORES adapter, BCP 47 mapping table, Ukrainian corpus).
2. Learning routes moved into `apps/api`; Glicko changes in `packages/glicko`; shared types.
3. Front: Learn as home, play screen with the three mask kinds and the virtual keyboard, store,
   corpus viewer, dictionary under `/dictionary`.
4. `/docs` section.
5. Fold-in cleanup: remove `apps/elo-*`, the `elo` service and Caddy block, `ELO_*` variables;
   merge `test-elo` into the main CI job; idempotent corpus import on deploy.
6. Tiny learning testset; `docker compose build` gate; release.
7. White-paper amendment recording the inverted priority ladder.

## Amendment — 2026-12-21: what is measured, how gaps are made, which gap is played (v0.33.0)

Decided by Alan Kersaudy on 2026-12-21, after the first field reports. Amends decisions 14 and 16.

**What is measured.** The exercises measure vocabulary knowledge in context, taken as an
observable trace of the latent trait that fluency is (vocabulary is among the best predictors of
reading, listening, writing and speaking proficiency). Every rule below exists to remove gaps that
measure guessing instead. The same measure across every language makes ratings comparable between
languages, and between teaching methods inside one language: methods are to be plugins written by
teachers, whose results become visible because their learners keep playing the same open
exercises. Written up for readers in `apps/web/src/docs/philosophy.md`.

1. **A word is cut by spaces and punctuation**, not by the dictionary segmentation of ICU (which
   cut names, compounds and conjugated verbs apart). A run of a script written without spaces is
   detected without a language list: the run written twice is given to the language's ICU word
   segmenter, which glues the copies in an alphabetic script and splits them in a dictionary one
   (`wordRuns` in `packages/types/src/segmentation.ts`, shared by the browser and the API).
2. **A gap is random and always leaves one letter of its word visible**: a random word, a random
   number of letters (one to all but one), a random start. No preference for long words. The rule
   that a `word-part` stays strictly inside its word (v0.32.0) is lifted: the frame drawn round
   the word shows where it starts and ends. **In a run without spaces, a gap is one character**,
   for fairness across writing systems (the entropy of one character there already defeats
   guessing). The kind is derived from the gap's shape and checked by the server.
3. **Which gap is played**: the stored mask closest to the learner's target when it lies within
   `LEARNING_SETTINGS.nearMask`; otherwise a new random gap. This replaces the measure / calibrate /
   create shares (`maskMix`) and the trial cap (`maxTrialMasks`) of v0.32.0.
4. **A new gap is created by its first rated round**: the browser sends it with the answer
   (`item` + `proposal` on `POST /learn/attempts`), the server checks and stores it then, with the
   rating that round gives it. A draw (found only with the translation) leaves no trace; a
   contested gap is stored as failed so it is never drawn again. `POST /learn/exercises` stays for
   tools and tests, unused by the app.
5. **The correction comes first, then the contest**: the learner's answer is shown struck through
   beside the expected one. A gap is contested either because the learner's answer fits too
   (`reason: "alternative"`) or because it tests guessing (`reason: "irrelevant"`); a sentence as
   unfit for learning, as before. The reason is stored on the attempt.
6. **A progress page** (`/progress`) shows the learner's rating in every language played on one
   radar: one ray per language, 0 at the centre.

### Open items (to do, not yet decided in detail)

- **Masks inside the segment document.** A mask belongs to a sentence's exact text: segments are
  content-addressed, and once sentences can evolve (competing translations proposed, one version
  discarded), every mask built on a discarded version must be discarded with it. Moving `masks`
  from the `exercises` collection onto the segment (or keying exercises strictly by segment
  version, which they already are) would make a mask's fate follow its sentence's by construction.
  To weigh when sentence versions arrive: the cost is a write on the segment for every round, on
  a collection that is otherwise read-mostly.
- **Learner-proposed corrections** of a sentence, after contesting it. Not a priority; needs a
  way to check a correction first (voting, or a rated reviewer).
- **A virtual keyboard for more scripts** (no layout for Arabic yet, seen in the field).
- **Edge cases of the run test, recorded, not fixed:** Tibetan separates syllables with a tsheg
  (punctuation), so each syllable counts as a spaced word; a lone Han character whose doubled
  form is a dictionary word (谢 → 谢谢) counts as a one-letter spaced word and is never masked;
  browser engines ship different segmentation data (Firefox uses ICU4X models), so a browser
  may draw a gap the server refuses: the round is then shown with a local verdict and not rated.

## Amendment — 2026-12-22: levels, and who measures whom

Decided by Alan Kersaudy on 2026-12-22 (`docs/plan/2026-12-22-christmas.md`, "Levels"). Amends
decisions 16 and 19, and point 3 of the amendment of 2026-12-21.

1. **A new learner starts at 200** (was 1000) and a new mask at 0, 200 or 300 by kind (was 800,
   1000, 1100). The target success rate stays 75 %, in a 70 to 80 % band. **No stored rating is
   rewritten**: learners and masks already rated keep their values. The algorithm version is
   `glicko2-weighted-1.1.0`.
2. **Who calibrates whom.** While a learner's rating is uncertain, they play masks whose difficulty
   is known: proven, then trial, then a new gap. Once settled (RD at most `settledRd`, mean score of
   the last `successWindow` rated rounds within `successBand` of the target), `calibrateShare` of
   their rounds go to trial masks and new gaps. The scores are kept on the learner (`outcomes`); a
   learner from before has none, and is measured until the window is full.
3. **The server decides what a round is for** (`aim`) and draws the sentence by its masks near the
   target, not by the exercise's mean rating. The browser picks the gap with the same shared rules
   (`packages/types/src/selection.ts`).
4. **A new gap is still random, but not harder than the learner can take**: it starts at most
   `newGapAbove` over the target when the sentence allows it.

Defaults taken in the build, all in `LEARNING_SETTINGS`: `settledRd` 100, `successWindow` 20,
`successBand` 0.1, `calibrateShare` 0.5, `newGapAbove` 75.

Known limits:

- **An unplayed language whose corpus gives no difficulties has no hard masks**, so a strong
  learner succeeds almost every time there (97 % and more in simulation from a true level of 900).
  Corpus difficulties, or rounds by other strong learners, are what fix it.
- ~~`uk-learning` still grades its sentences 1000 to 1500, on the old scale.~~ Lowered by 800: see
  "Alan's answers of the evening" below.

## Amendment — 2026-12-22: contesting a failed attempt

Decided by Alan Kersaudy on 2026-12-22 (`docs/plan/2026-12-22-christmas.md`, "Failed attempt").
Replaces point 5 of the amendment of 2026-12-21, except that the correction still comes first.

1. **"My answer fits this sentence too"** (`reason: "alternative"`) is offered only if letters were
   typed. It fails the mask.
2. **"Unfit for learning"** (`reason: "unfit"`) replaces "this gap tests guessing" and "this
   sentence is unfit". It is always shown, and fails the mask. When another mask of the same item
   was already contested as unfit, by any learner, the item is excluded.
3. **Old values stay as stored.** An attempt contested as `irrelevant`, or with `scope: "item"`,
   counts as unfit. A page loaded before this change still sends them, and gets the new rule.
   Items already excluded stay excluded.

Defaults taken in the build: an `alternative` contest does not count towards excluding the
sentence, since it says the sentence is good; contests are still earned, so with none left the
button is shown but disabled, with the reason beside it.

## Amendment — 2026-12-22: switching, hiding and history

Decided by Alan Kersaudy on 2026-12-22 (`docs/plan/2026-12-22-christmas.md`, "Progress and
languages"). Extends point 6 of the amendment of 2026-12-21.

1. **The languages practised are one click away** at the top of Learn, each with its rating, the
   most recent first.
2. **A language can be hidden** from the progress page and from that row (`hidden` on the learner),
   and shown again. Its ratings and attempts are untouched.
3. **Clicking a language on `/progress` opens its rating over time**, with its uncertainty. The
   curve is read from the append-only `attempts` log, so it goes back to the first round; nothing
   new is stored for it.

Defaults taken in the build: a round taken back
by a contest is not on the curve; the uncertainty drawn is the one after each round, so its growth
during a long absence is not drawn.

## Amendment — 2026-12-22: Alan's answers of the evening

Decided by Alan Kersaudy on 2026-12-22, after the first items of the night.

1. **A corpus may have no licence.** Sentences are linguistic data: his Breton ones carry none. The
   manifest leaves `licence` out and the app shows nothing in its place. Other corpora keep theirs,
   and the recordings of the Breton course stay under CC BY-NC-SA 4.0.
2. **The starting difficulties of `uk-learning` are lowered by 800**, to 200 to 700. The values are
   changed in the corpus files, and an import now brings a changed `difficulty` to the stored
   segment and to its masks nobody has played. It writes the file's value, never a subtraction, so it
   can run on every deploy. A mask with at least one rated round keeps its rating.
3. **Answering an exercise in a hidden language shows it again**, on the progress page and in the
   language bar. This replaces the first default of the amendment above.

## Amendment — 2026-12-23: gaps of every length at every level

Decided by Alan Kersaudy on 2026-12-23: "I thought we agreed on setting the number of gaps and their
position in the word randomly (potentially hiding the beginning of a word too), that is not what you
did, I thing the randomness could be biased a little to favor shorter gaps in the lower ranks". Point 2
of the amendment of 2026-12-21 stands; replaces point 4 of "levels, and who measures whom", which left
only single letters below a level of about 316, and the mask starts of its point 1.

1. **No drawn gap is rejected.** Word, number of letters and place are random at every level. A gap is
   only less likely the higher it starts above the learner's target: e times less for every `gapBias`
   (120) points. An easier gap is never held back, so the draw is uniform from a level of about 550.
2. **A new gap starts by how much of its word it hides**, not by its kind: from 200 under the
   sentence's difficulty for one letter, up with the share of the other letters hidden, over `gapSpan`
   (400). A sentence its corpus does not grade counts as 200 (`ungraded`). Played masks keep their
   rating; an import moves the unplayed ones of graded corpora to the new start.
3. **Stored letters do not shut the others out**: when the stored mask chosen hides one letter of a
   word, half of the rounds (`varyLetters`) play a new gap of the sentence instead, unless it would be
   too easy for the learner.

Cost, accepted: a true beginner succeeds 65 to 70 % of the time instead of 70 to 80 %.

## Amendment — 2026-12-23: the first rounds move the level much more

Asked by Alan Kersaudy on 2026-12-23, after seven right answers in French left him under 300: "the
factor K of the Elo calculation should be much larger in the begining". Amends decision 19. The rule is a
default taken in the build. Algorithm `glicko2-weighted-1.2.0`; no stored rating is rewritten.

**Cause.** The learner's update was multiplied by the mask's certainty, 0.1 for a mask nobody has played.
In a language without proven masks every round was worth a tenth, wins included.

1. **Answers that agree raise the weight, while the learner is uncertain** (`runRd`: nothing at RD 100,
   everything from 300): right answers in a row, fully at five (`runLength`); misses among the last five,
   none for one, half for two, fully for three. One lucky win or unlucky miss still moves little.
2. **Misses are raised too.** Raising wins alone put a true level of 200 near 460 after 50 rounds.
3. **During a run of wins the RD hardly falls**: each win says the level is higher, none says where it
   stops. Without this the climb slows before it arrives.
4. **A win on a mask far below proves nothing** (`farBelow`: full weight up to 500 points, none from
   700), so a level stops when a corpus has nothing harder. Misses still count there.
5. The mask's own update is unchanged. Settled learners (RD 100 or less) keep the old weight, except for
   wins far below their level.

Simulated on 200 players each, with the gaps of the amendment above (mean level after 7, 10, 20, 50 rounds):

| True level | Every gap new, before | Every gap new, after | Proven gaps, before | Proven gaps, after |
|---|---|---|---|---|
| 200 | 211, 214, 220, 227 | 255, 249, 199, 184 | | |
| 500 | 254, 273, 326, 408 | 467, 534, 627, 656 | | |
| 900 | 273, 298, 367, 500 | 577, 674, 810, 910 | | |
| 1300 | 275, 302, 375, 511 | 587, 692, 832, 928 | | |
| 1800 | 275, 302, 376, 513 | 586, 691, 840, 934 | 467, 546, 736, 1019 | 636, 806, 1239, 1579 |

A true level of 200 succeeds 68 % of the time in the first ten rounds and 64 % in the next ten (67 % before,
both). New gaps end up closer to their true difficulty when strong players play them (17 points under,
instead of 49), since they are no longer beaten by a level that is far too low.

Known limits: in a language where every gap is new, levels vary more in the first rounds (a true level of
200 stands between 0 and 610 after ten), and a true level of 500 settles near 670 instead of 545: its gaps
start at most at 400, so most of its rounds are won.

## Amendment — 2026-12-23: apostrophes, and letters of several characters

After a defect seen on leksis.eu: "C'hoant" was played as "C'" and "hoant". Amends point 1 of the amendment
of 2026-12-21 and carries out the `alphabet` of decision 14. The rule is a default taken in the build.

1. **An apostrophe between two letters belongs to its word**, as the platform's word segmentation has it,
   **except after a word the language elides** (French `l'eau`, Breton `n'eo`: two words).
2. **The elided words are data** (`packages/types/src/spelling.ts`), because no general rule separates them:
   ICU keeps "l'eau", "aujourd'hui", "c'hoant" and "п'ять" whole in every language; cutting them all is
   the defect; and neither the letters around the apostrophe ("l'eau", "п'ять") nor the language records say
   more. Languages without data keep the apostrophe inside the word, which suits the many low-resource
   languages where it is a letter or part of one (Guarani, Aymara, Uzbek, Hausa). Lists beyond br, fr and it
   were read off FLORES and wait for a speaker.
3. **A language may have letters of several characters** (Breton `ch`, `c'h`), in the same data. Such a
   letter counts as one for the length and the start of a gap, and is hidden whole or not at all. Positions
   stay grapheme indices, so nothing stored changes. The gap shows one dash per character to type.
4. **Stored gaps the rule no longer allows are not played** (`fitsRules`); nothing is rewritten.

Known limit: a word shortened on the right (Welsh `mae'r`) counts as one word with the one before it.

## Amendment — 2026-12-23: level rules

Ordered by Alan Kersaudy on 2026-12-23 (`docs/plan/night/QUEUE-2026-12-23.md`, item D1): start at about 300,
gaps 200 under the level, "larger K" whose fall stops, a usual win of a settled learner worth 8 points or
more. Amends decision 19 and "levels, and who measures whom". The way to reach them is a default taken in
the build. Algorithm `glicko2-weighted-1.3.0`; no stored rating is rewritten.

1. **A new learner starts at 300.** Existing levels are kept.
2. **The target is the level minus 200** (`targetOffset`; **300 since [ADR-0028](0028-sentence-first.md)**), and a mask is near within ±70 (`nearMask`). Only
   the choice uses it: points are computed from the real level.
3. **The learner's RD floor is 90** (was 60; **80 since the amendment "levels waver less"** below). The order said about 80, which gives 8.6 on a known mask but
   only 6.4 on a new one, and most masks will be new.
4. **A settled learner reads a mask's RD as at most 140** (`rdMaskSeen`), in the expected score and in the
   weight, which goes from 0.1 to 0.8 for a new mask. Raising the weight alone was tried: with the real RD of
   350 a new mask is expected to be missed too often, so levels creep up and success falls to 70 %. The rule
   comes in gradually as the learner's RD goes from 250 to 100, so first rounds are as before. One bad mask
   costs 24 points, less than a miss on a known one (33), and its own rating jumps out of the range at once.
5. **Runs of answers count in full from an RD of 250** (`runRd`, was 300): with a range of ±70 a fluent player
   meets no harder gap by luck any more, and climbed more slowly among known masks without this.

Simulated with the choice of sentences ordered the same day and not built yet (a mask in range, else a new
one), 60 players per case, after round 100 (`mix.test.ts`):

| World | New masks | Success | Win | Loss | Usual error |
|---|---|---|---|---|---|
| alone, no mask yet | 45 to 51 % | 73 to 75 % | +8.3 | −24 to −25 | ±79 to ±84 |
| alone, 200 known masks | 36 to 42 % | 74 to 75 % | +9.1 | −27 | ±63 to ±74 |
| alone, 800 known masks | 1 % | 75 % | +10.8 | −32 | ±66 to ±68 |
| 12 players, no mask yet | 21 to 30 % | 73 to 76 % | +8.3 | −24 to −25 | ±63 to ±90 |

A fluent player (true level 1800), after 7, 10, 20 and 50 rounds, before and after:

| World | v0.36.0 | Now |
|---|---|---|
| no mask yet | 611, 838, 1555, 1948 | 762, 1032, 1761, 1880 |
| no mask yet, sentences not graded | 587, 694, 835, 933 | 731, 884, 1020, 1057 |
| 800 known masks | 626, 783, 1197, 1548 | 772, 925, 1275, 1615 |

What the choice of sentences must respect: a new gap has to be drawn within the range, on a sentence that has
one there. On a sentence taken at random whatever its difficulty, a true level of 200 succeeds 49 % of the time.

## Amendment — 2026-12-23: choosing the sentence

*Amended by [ADR-0028](0028-sentence-first.md): before point 3, a sentence without a gap whose own rating is near the target.*

Ordered by Alan Kersaudy on 2026-12-23 (`docs/plan/night/QUEUE-2026-12-23.md`, item D2). Replaces "who
measures whom" (points 2 to 4 of the amendment of 2026-12-22 on levels), the one-letter variation and the bias
towards short gaps. Points marked (default) were taken in the build.

1. **A mask is relevant** when it is within `nearMask` of the target, was never rejected (one contest is
   enough) and was not played lately by this learner. The most played one is given first.
2. **"Lately" is 200 rounds for a mask** (`maskWindow`, read from the attempts log) and 80 for a sentence, or
   half of the language's sentences if fewer (default). With one window for both, a corpus of 60 sentences
   would give the same thirty gaps over and over and never make new ones.
3. **Without a relevant mask, a new gap is made in the range**, on a random sentence that holds no unrejected
   mask in the range, else on one of those with the fewest.
4. **"Random" is among the sentences where such a gap exists** (default). A new gap must be relevant, which a
   sentence of the wrong difficulty cannot give; with any sentence, a true level of 200 succeeds 49 % of
   the time. Without any such sentence, the closest mask or gap among 50 sentences near the target.
5. **The browser still picks the gap**, with the rule the server chose the sentence by (`chooseGap`). The
   server sends the ids of the masks played lately in that sentence; `aim` is gone.
6. The sentences of a course's lessons keep their rule: each comes round before any comes back.

The number of letters hidden now follows the level, since it sets where a gap starts: this amends "every
length possible at every level". Dictionary headwords have no round yet: only corpus sentences are drawn.

Simulated with the shipped choice, 60 players per case, after round 100 (`mix.test.ts`; replaces the table of
the amendment above, made with a model; itself replaced by the one of "levels waver less"):

| World | New masks | Success | Win | Loss | Usual error |
|---|---|---|---|---|---|
| alone, no mask yet | 82 to 85 % | 73 to 74 % | +8.5 | −24 to −25 | ±57 to ±70 |
| alone, 200 known masks | 75 to 81 % | 73 to 75 % | +8.7 | −25 | ±61 to ±66 |
| alone, 800 known masks | 53 to 56 % | 74 to 75 % | +9.5 | −28 | ±60 to ±63 |
| 12 players, no mask yet | 28 to 42 % | 73 to 76 % | +8.1 | −24 to −25 | ±57 to ±86 |

A fluent player (true level 1800) reaches 765, 1036, 1791 and 1873 after 7, 10, 20 and 50 rounds with no mask
yet; 733, 885, 1020 and 1057 where sentences are not graded; 764, 920, 1303 and 1646 among 800 known masks.
In a corpus of 60 sentences played by eight learners who reject one lost gap in five, relevant masks per
sentence go from 0 to 0.4, 0.9, 1.1 and 1.2 every 100 rounds (`draw.test.ts`).

## Amendment — 2026-12-23: gaps hide letters only, cut by rules of our own

Ordered by Alan Kersaudy on 2026-12-23 (`docs/plan/night/QUEUE-2026-12-23.md`, item D3). Replaces points 1 and 2
of "apostrophes, and letters of several characters", and the ICU test and "no preference for long words" of the
amendment of 2026-12-21. Points marked (default) were taken in the build.

1. **A word is cut at every character that is not a letter**, apostrophes included: "п'ять", "don't" and
   "aujourd'hui" are two words each. The only apostrophe kept is inside a letter of several characters: Breton
   `c'h`, and Uzbek `o'` and `g'` (default: without them most Uzbek words would be cut). The lists of elided
   words are gone. Digits still belong to the word they touch, which is then never masked.
2. **`Intl.Segmenter` no longer decides any cut of an exercise.** Its answer depends on the Unicode version of
   the platform: Node 22 (production) and Node 26 already disagree on Bengali, Hindi and Malayalam sentences of
   FLORES. `graphemes` (`packages/types/src/graphemes.ts`) applies the grapheme cluster rules of Unicode 17,
   which production used until now, so stored positions keep their meaning: same result on the 410,000
   sentences of FLORES. The comparison of answers and the on-screen keyboard use it too.
3. **The scripts without spaces are a list** (`UNSPACED`), not a question to ICU, and a run is cut where such a
   script meets another (default): "NASAの" is a word and a clause. A lone Han character is now playable.
4. **Longer words are likelier as the level rises** (`longWords`): a word's weight is its number of letters to
   the power 0 at level 300, 1 at 900, 2 at 1500 and above (default).
5. **The word's visible letters are bold and coloured** while the gap is open, and its frame no longer touches
   what surrounds it. Alan saw "(longueur)" fully hidden. No rule, old or new, allows that gap in any browser;
   the likely cause is the gap that leaves only "l", which read as part of the parenthesis.
6. **Stored gaps the new rules refuse stay stored and are never given.**

Same cuts and same gaps (142,637,691) on every sentence of the four shipped corpora in Node 22, Node 26, Chrome
159, Firefox 162 and the WebKit of macOS 26.7. Known limits: a glottal stop written with an apostrophe (Guarani,
Hausa, Samoan) cuts its word until its language's letters are listed; Tibetan syllables count as words.

Simulated again (`mix.test.ts`, 60 players per case): a settled win is worth +8.1 to +9.5, success 72.5 to 76 %, and a
fluent player reaches 766, 1035, 1767 and 1861 after 7, 10, 20 and 50 rounds with no mask yet.

## Amendment — 2026-12-23: the compact play screen

Ordered by Alan Kersaudy on 2026-12-23 (`docs/plan/night/QUEUE-2026-12-23.md`, item D4; drawings 1A, 2B and
`4-side-menu-play.png` of `mockups-2026-12-23/`). Points marked (default) were taken in the build.

1. **Play shows the languages, the sentence, its button and the translation line**, in that order. The title,
   the instructions, the link to the courses and the "Studying" selector are gone; a heading stays for screen
   readers (default). The days in a row, the notice about saving on the account and the line about the course
   practised are below the exercise (default).
2. **One button, right after the sentence**: Skip until every place is filled, then Check, then Next. Skip gives
   the answer and drops the letters typed (default: too few letters cannot be the answer). Enter checks a filled
   gap and never skips (default).
3. **A plus on the left of the languages opens the others.** The current language is always in the row, played
   or not (default).
4. **The points of the round show beside the verdict**, as in drawing 2B.
5. **On a phone, a sentence over 70 characters is written at 20 px, over 130 at 18 px**, instead of 24 (default).
   In a language written from right to left the sentence, its gap and its button follow that direction (default).

## Amendment — 2026-12-23: the phone's keyboard first

Ordered by Alan Kersaudy on 2026-12-23 (`docs/plan/night/QUEUE-2026-12-23.md`, item D5). It replaces, on touch
screens only, the virtual keyboard shown at once (§14). Points marked (default) were taken in the build.

1. **On a touch screen the device's keyboard is used and ours stays closed**, whatever was stored before. Ours,
   once asked for, is remembered for that language on that device (default). The field has `inputmode="none"`
   while ours shows, so the two never show together.
2. **A phone opens its keyboard only within a tap.** On arrival the gap has the focus, but a tap may be needed:
   anywhere on the sentence will do (default). The tap on Next gives the focus to a hidden field, which passes it
   to the next gap once that has loaded (default). While the correction shows, the keyboard is closed (default).
3. **Letters of another alphabet than the hidden ones bring a notice**, on a computer too (default): how to change
   keyboard on iOS, on Android or elsewhere, and ours if there is a layout. Opening ours from there removes
   those letters (default). Han, kana, bopomofo and hangul count as one alphabet, so the notice never says which
   one a gap hides; in alphabets often typed in Latin letters first, a text is judged once composed.
4. **The page never writes in the field while a text is being composed.** Android composes every word: its text is
   cut to the number of places when the composition ends, and when the answer is sent. No key code is read.

## Amendment — 2026-12-23: typed text like the sentence

Ordered by Alan Kersaudy on 2026-12-23 (`docs/plan/night/QUEUE-2026-12-23.md`, item D6; drawings 1A to 1C). It
replaces the bold of point 5 of "gaps that hide letters only". Points marked (default) were taken in the build.

1. **The letters typed have the sentence's font and size**, over one dash each, and one dash stays for each place
   left. The dashes under typed letters take the width of the letters, so the gap may grow or shrink a little
   while typing (default: equal places need a fixed-width font).
2. **The page draws the gap; the field above it is transparent** and keeps the caret, the selection and the
   keyboard's events. An input alone cannot put dashes under letters of unequal widths, nor join its letters to
   those outside it. The two may differ by a few pixels in Arabic, where only the drawing is joined to the word.
3. **Letters that join stay one text**, over as many equal dashes. Zero-width joiners, in the drawing only, give
   the letters on both sides of the gap the shape they have in the word (Arabic and N'Ko).
4. **The word's visible letters are coloured, no longer bold** (default): a lone "l" still differs from a
   parenthesis by its colour and its frame.
5. **A word longer than a line breaks** (default); a gap of more than 20 letters is written at 18 px on a phone, the
   size of the longest sentences (default).

## Amendment — 2026-12-23: saying what is wrong

Ordered by Alan Kersaudy on 2026-12-23 (`docs/plan/night/QUEUE-2026-12-23.md`, item D7; drawings 2B and 2C, without
the two links of 2C). It replaces points 1 and 2 of "contesting a failed attempt". Points marked (default) were taken
in the build.

1. **One line after every answer, right or wrong, opens the reasons**: `alternative`, `sentence`, `translation`,
   `guess`, `misplaced`. The reason chosen is stored on the attempt (`contested.reason`), one per round (default).
   `alternative` is offered only after a wrong answer with letters; `translation` only when there is one (default).
2. **`sentence` and `translation` open the correction of that text**, with other languages above the field: the
   person's own, then the corpus's own language and its most complete ones, up to three (default).
3. **`translation` changes nothing but the attempt** (`scope: "none"`): the gap stays, and so do the points, even
   when the translation had been shown (default). Every other reason fails the mask. A gap found with the
   translation is not stored by its round; reported, it is stored as failed, or it could be made again.
4. **The second gap reported still excludes the sentence**, as decided on 2026-12-22 for "unfit for learning", which
   `sentence`, `guess` and `misplaced` replace (default). `alternative` and `translation` do not count. Amended the
   same day, see "after the review": the two reports must come from two learners.
5. **A report is never refused for want of an earned contest** (default). The contest only pays for taking a lost
   round back; without one the page sends `keep` and the round stands. A right answer keeps its points (default).
   A round that stands is marked `contested.stands` and stays on the rating's curve.
6. **Old values.** Stored reasons are untouched, and `unfit` from a page loaded before is still accepted. An API older
   than the page answers 400 to the new reasons, and 409 to any after a right answer: nothing changes, the page
   says so, and the correction opens all the same.
7. **A course's practice keeps a sentence whose gaps were all rejected** (default): it left as soon as its only gap was,
   which nothing says of the sentence. Only an excluded one leaves.

## Amendment — 2026-12-23: choosing a language

Ordered by Alan Kersaudy on 2026-12-23 (`docs/plan/night/QUEUE-2026-12-23.md`, item D8; drawing 2A, with the plus on
the left). Points marked (default) were taken in the build.

1. **The dictionary's `LanguageSearchBar` lists the languages to practise and those of the hint**, all of them, by
   code. A language is found by its name in itself, its name in the interface language, or its code.
2. **To practise another one, the list takes the place of the exercise**; the plus is a cross meanwhile. The round
   is kept, letters typed included, unless another language is chosen.
3. **The hint's list opens under the sentence, which stays in view** (default), with "No hint" first and without the
   language studied. As before, a choice applies from the next round.
4. **Escape closes a list and gives the focus back to its button.** On a computer the search field has the focus on
   opening; on a touch screen it waits for a tap, since the keyboard would cover the list (default).

## Amendment — 2026-12-23: after the review

An independent review before the release found the points below. Points marked (default) were taken in the build.

1. **A sentence leaves the exercises only once two different learners have each reported a gap of it** (default).
   Anybody can play without an account, so one visitor could remove any sentence for everybody with two reports.
   One rejection still removes a gap, as ordered. Sentences already excluded stay so. A learner is a browser's
   session: this stops a careless person, not somebody who opens several sessions on purpose.
2. **A level saved without any round does not count** (default): `GET /learn/next` saves the starting level, so
   somebody who had only opened a language kept 200. Without rounds, here or on another device, the level is today's
   starting one. Nothing is rewritten in the database, and the levels of those who played are kept.
3. **A gap refused when its answer arrives costs no round**: rejected by somebody else meanwhile, a stored gap now
   shows its verdict, worked out by the browser, as a new gap did. Nothing is rated.
4. **U+02BC and U+02BB are apostrophes**, though Unicode counts them as letters: Ukrainian `п'ять` typed with the
   first gave a gap that hid only the apostrophe. In FLORES, 236 sentences hold one (Samoan 202, Assamese 11,
   Uzbek 9, Kanuri 6, Guarani 5, Scottish Gaelic 3); the cuts of all the others are unchanged. Whether the glottal
   stop is a letter in Guarani, Hausa and Samoan stays open.

## Amendment — 2026-12-23: names of languages

The app names a language from tables of its own, never from the browser (`apps/web/src/lib/language-names.ts`):
Chrome has no name for about 490 of the 641 languages one can add, and browsers differ. In order: the endonym on the
language's record, its name in itself (CLDR), its name in the interface language, its name in English, its tag.
English comes with the app; another language of the interface is a file downloaded when needed (French today), and
one without a table gets English. `scripts/build-language-names.mjs` writes the tables. CLDR's licence, Unicode
License v3, asks for its notice: `apps/web/public/unicode-license.txt`. The search still looks through the browser's
names as well, to find a language by its name in others; it never shows one as the language's name.

## Amendment — 2026-12-23: the docs in French, and texts that are data

Ordered by Alan Kersaudy on 2026-12-23 (`docs/plan/night/QUEUE-2026-12-23.md`, item E5). Points marked (default) were
taken in the build. Every French text is a draft, to verify.

1. **Short texts go through the interface corpus**, as the rest of the app: the descriptions of the plugins Leksis
   ships (`catalogue`), what the course check says (`courseCheck`), the errors of the API (`serverErrors`). They come
   from the server in English. A description or an error is recognised by its exact English
   (`apps/web/src/lib/data-texts.ts`), so one that changed on the server shows as it is, never with an outdated
   translation; the tests compare the English with the manifests and with `packages/types`. An issue of the check
   carries the name of its message and its values besides its English, which the importer and older pages go on using.
2. **The docs pages are files, one per page and language** (`apps/web/src/docs/fr/`) (default), not addresses of the
   corpus. A line of a corpus is one line: a page would be cut into hundreds of paragraphs, table rows and blocks of
   code, translated without what surrounds them, and every visitor in French would download them with the interface.
   The price: a docs page is corrected in the repository, not in the app.
3. **A translation cannot fall behind in silence.** `source.json` holds the hash of each part of the English it was made
   from. When the English changes, `scripts/docs-translations.mjs` names the parts, and the web tests fail until the
   translation follows and is recorded with `--done`. The tests also compare headings, links, settings and examples.
4. **The anchors of a page are those of the English one**, so that one link works in every language.
5. **English stands in** for a page without a translation, or one that cannot be downloaded, and the page says so.
6. **An error without a translation is named by its kind** in the other languages ("the server answered with an error
   (502)"); English shows the server's own words (default).

## Amendment — 2026-12-23: levels waver less

Alan Kersaudy refused, in words passed on by another session, the wider swing of an RD floor of 90 (±65 to ±90, for ±56 shown):
"No, your way to update the player's rating from their real rating was better because it it less biased toward
the discounted rating." Amends points 3 and 4 of "level rules". Algorithm `glicko2-weighted-1.4.0`; no stored
rating is rewritten.

1. **Points come from the real level, and always did**: the level lowered by 200 is read by the choice of the
   gap alone, on the server and in the browser, which counts no points. `real-level.test.ts` now plays a round
   through the service and fails if the lowered level is used.
2. **The learner's RD floor is 80** (was 90). A settled learner gets +8.6 and −26.4 on a known mask.
3. **A new mask keeps its reading** (`rdMaskSeen` 140, a weight of 0.8), and is worth +6.9 and −19.6. Less than
   8 (default): the order puts the swing first. Tried at a floor of 80: a reading of 100 gives +8.0 but ±64, 130
   gives ±60, 200 gives ±50 but +5.1 and up to 2 points less success. Floors of 78 and 82 give ±56 and ±58,
   within the noise of 80 (±57).

Simulated with the shipped choice, 60 players per case, after round 100 (`mix.test.ts`):

| World | New masks | Success | Win, loss, known mask | Win, loss, new mask | Usual error |
|---|---|---|---|---|---|
| alone, no mask yet | 83 to 85 % | 73 to 74 % | none known | +6.8, −19.4 | ±55 to ±59 |
| alone, 200 known masks | 76 to 82 % | 73 to 75 % | +8.6, −25.6 | +6.8, −19.4 | ±57 to ±62 |
| alone, 800 known masks | 54 to 60 % | 74 to 75 % | +8.6, −25.7 | +6.8, −19.4 | ±52 to ±58 |
| 12 players, no mask yet | 33 to 45 % | 74 to 76 % | none known | +6.9, −19.4 | ±54 to ±57; ±82 at a true level of 200 |

The last figure is mostly an offset: that beginner, sharing masks with three stronger levels, is rated about 60
points too low. It was the same with a floor of 90.

A fluent player (true level 1800) reaches 766, 1035, 1767 and 1861 after 7, 10, 20 and 50 rounds with no mask
yet; 733, 885, 1020 and 1057 where sentences are not graded; 764, 920, 1305 and 1631 among 800 known masks:
never slower than in v0.36.0 up to their true level.

## Amendment — 2026-12-23: equations in the docs

Ordered by Alan Kersaudy on 2026-12-23 (`docs/plan/night/QUEUE-2026-12-23.md`, item D10): "make sure that the documentation gives the
proper equations using LaTeX syntax". No rule changes, and the algorithm keeps its version. Points marked (default) were taken in the build.

1. **LaTeX in the Markdown source**, `$…$` in a line and a block of code named `math` on lines of its own (default): GitHub
   draws both too. A `{{NAME.path}}` setting works inside; LaTeX's own double braces are left alone. In French, numbers take
   a decimal comma in equations as in the text, and arguments are separated by semicolons.
2. **KaTeX draws them in the browser** (default), version pinned in `apps/web/package.json`, with its styles and fonts, served by us.
   It is a file of its own, downloaded only by a page that holds equations. When it cannot be had, the LaTeX shows. Its MIT
   licence asks for its notice: `apps/web/public/katex-license.txt`.
3. **The published equations are held against the code** (`apps/web/test/docs-equations.test.ts`). The test reads the LaTeX of the pages,
   computes whole rounds with it, and compares with `playRound2`, `rdAfterAbsence2`, `takeUp`, `gapStart` and the rest; the
   worked rounds are recomputed; French and English must hold the same equations. `test/latex.ts` reads only the LaTeX the
   docs use: an equation with something new needs it added there.

## Amendment — 2026-12-23: keyboards on the record, shorter gaps

1. **`keyboards` on `eu.leksis.language`** carries out §14: up to 4 keyboards, each a list of up to 8 rows. A row is one string whose
   keys are separated by a space, since a lexicon has no lists of lists; a key may write several characters. The space, delete and
   enter keys are the application's. Play reads them from the record, and shows the first.
2. **A malformed `keyboards` refuses the record**, as a malformed grammar does (ADR-0015). Nothing of it is indexed.
3. **A new gap hides fewer letters more often** (asked by Alan): among the gaps in range, the weight of one that hides `n` letters is
   `1/n`. The most played gaps grow slightly more slowly in large corpora, measured on six simulated worlds of 2,000 sentences.

## Amendment — 2026-12-24: three steps, and names left alone

Ordered by Alan Kersaudy on 2026-12-24. Points marked (default) were taken in the build.

1. **The sentence alone comes first**, with nothing about a translation: opening it would bias what the round says of the gap. A miss or
   a skip then gives a second try, with the translation shown. Right there: a draw, relevance −1. Wrong or skipped: 0, relevance +1.
   Both scores existed; only the way to them changed. **Without a translation there is no second try.**
2. **A new verdict, `retry`**, for the first step: logged, nothing rated, no solution sent. The request says whether a second try can
   follow (`retry`), since only the page knows whether it holds a translation. Pages opened before this release do not send it, and
   are scored by the former rule, "almost" included (default).
3. **"Something wrong" is on the last step only.**
4. **Names**: a capital inside a sentence marks one (`markNames`), and weighs `nameWeight` (0.05) in the draw of a new gap. Not at the
   start of a sentence, nor in a text all in capitals, nor in a language where every noun has one (`capitalNouns`: de, lb, nds, gsw,
   bar). A stored gap on a name is not relevant any more, and is kept (default).
5. **Expected, not measured**: a round found with the translation costs nothing any more, so ratings settle higher and the first try
   succeeds less often than the 76 % aimed at; and relevance falls faster, so more gaps end as failed. To be measured and set again
   with the masking algorithm. **Done in [ADR-0028](0028-sentence-first.md).**

## Amendment — 2026-12-26: no keyboard of our own

Leksis had four built-in layouts (Ukrainian, Russian, French, Breton), shown when a language's record declared none. They are gone (Alan, 26 December 2026): the
keyboard of a language is the one its record declares, and there is none otherwise. A new one starts empty in the editor.
