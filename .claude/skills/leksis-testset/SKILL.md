---
name: leksis-testset
description: >
  The Leksis **testset protocol** — a set of tests the agent itself runs against a small, deliberately feature-complete set of live eu.leksis.* fixture records (languages, entries, sources, and later paradigms and other lexicons) published under quarantined private-use language tags. Use this skill (a) as the MANDATORY final slice of every feature implementation — publish/refresh the fixture rows the feature added to the coverage matrix, then drive the affected flows in the browser against the manifest's expect lines — and (b) before ANY release tag, since a tag deploys to production (see leksis-evolution's pre-tag gate). Also use it when building, extending or resetting the fixture set itself: it defines the quarantine rule, the size budget, the on-record addressing convention, the manifest, and the coverage matrix every shipped design feature must appear in. It is NOT for importing real dictionary content — that is `leksis-ingest`, which this skill assumes you have read for the lexicon shapes and the PDS mechanics.
---

# Leksis testset — live fixture records, and the protocol that tests against them

## What this is, and when it runs

Originally this skill specified a fixture *bot* to be built in another project.
That bot was never built, and it turned out not to be needed: **the agent
reading this skill is the test runner.** It publishes and maintains the fixture
records itself — by running `scripts/publish-fixtures.ts` (§2.3), from the
account §4.1 names — and it drives the browser against them.

**When the protocol runs (decided 2026-08-14):**

1. **As the final slice of every feature.** A feature implementation plan ends
   with a dedicated verification slice: add the feature's rows to the coverage
   matrix (§3), publish/refresh the fixtures those rows need, regenerate the
   manifest, then drive the affected flows in the browser (§5) and assert
   against the `expect` lines. A feature without this slice is not finished.
2. **Before any release tag.** A tag deploys to production
   (`leksis-evolution`'s pre-tag gate), and a tag is only created at a
   feature's final slice — so in practice gate 1 and gate 2 are the same pass;
   the rule exists so no tag ever ships on a stale pass.

## What the fixture set is

Every ingestion bot exists to grow the dictionary. This record set exists to be
**looked at**. It is a fixed, small set of `eu.leksis.*` records whose only
purpose is to give a browsing agent a page it can open and assert against for
every feature the design has shipped.

The records are **live and public**. They go through the same PDS, the same
firehose and the same AppView as real content, and they appear in the real
language list. That is deliberate: a fixture that does not travel the whole
path proves nothing. It is also the reason for every rule below.

**And they are ephemeral.** The set is **published for a test run and torn down
when it ends** — it does not sit in the production index between sessions. The
lifecycle is one line:

```bash
npx tsx scripts/publish-fixtures.ts            # publish, sweep, write the manifest
#   … drive the flows in the browser against that manifest …
npx tsx scripts/publish-fixtures.ts --teardown # remove it all, blank the manifest
```

Three consequences, all load-bearing:

- **`entryKey`s are minted per run and never repeat** (they hash the creating
  record's URI), so **no URL in this skill is stable** and none is written down.
  The manifest the run writes is the only address book, and it is valid only
  until the teardown.
- **A session that wants to test must publish first.** There is nothing standing
  to open. That costs a couple of minutes and buys a production index that
  carries no fake dictionary between runs.
- **A committed manifest with `tornDownAt` is the correct resting state.** If you
  find one with entries in it, either a run is in progress or a session forgot to
  tear down — treat it as stale, not as an address book.

> Read **`leksis-ingest`** first. It holds the PDS mechanics (account, auth,
> rate limits, `applyWrites`), the exact lexicon shapes, the grammatical
> tagging model and the ingest validation rules. This skill adds only what is
> specific to fixtures, and never restates a shape.

## The two pressures, and how they resolve

| Pressure | Resolution |
|---|---|
| **Small** — an agent that pages through hundreds of records burns its context before it tests anything | Hard ceiling: **40 entries total**, across all fixture languages. Aim for the smallest set that covers the matrix. |
| **Complete** — a feature with no fixture is a feature nobody tests | The **coverage matrix** below is the checklist. Every shipped design feature has a row; a layer that ships without adding its rows is not finished. |
| **Findable** — in a future where thousands of real records exist, stumbling on a fixture by search is hopeless | Three mechanisms, all required: quarantined language tags, an on-record handle, and a regenerated manifest. |

The 40-entry ceiling is not arbitrary: `GET /entries?q=…` caps at **50
results** and an empty `q` returns **nothing** (there is no "list all"
endpoint), so 40 is what keeps the whole set retrievable in one call with
headroom.

---

## 1. Quarantine — the fixture languages

**Never publish a fixture under a real language tag.** ISO 639-3 reserves the
range `qaa`–`qtz` for local use and BCP 47 accepts it syntactically, so the
fixture set lives entirely inside it. Three languages, each with a job:

| tag | role | grammar |
|---|---|---|
| **`qtl`** | the **full** fixture language — everything that is supposed to work | layers 1 and 2 declared in the merged shape (primitives, inherence, and seven categories carrying their axes and defaults), seven paradigms with their own tables, `grammarIssues` **empty**, permanently |
| **`qtm`** | the **bare** language — the degrade path the design promises | **no `grammar` at all**; its entries carry tags nobody bound |
| **`qto`** | the **defective** language — the *refusal* test target | published coherent first, then rewritten with one row per `GrammarIssue` kind, on purpose |

Why three and not one: `qtm` proves the fallbacks (verbatim tag rendering, the
flat `otherForms` list, the flat picker) which are load-bearing promises of the
design and which a fully-declared language can never exercise. `qto` exists so
that a *deliberately broken* grammar never has to live on `qtl` — a bad version
still **cannot be un-published**, because a language's version *history*
accumulates for as long as the language exists, so a broken grammar published on
`qtl` sits in its history and its dashboard for the life of `qtl`. Think before
you publish a language version.

**What changed (ADR-0018, 2026-08-18): the language itself is no longer
permanent.** Deleting the last version of its record removes it from the index
entirely — `GET /languages`, the picker, `localLanguages`, its declared labels.
So a fourth fixture language is no longer a permanent addition to the production
language list, and the teardown genuinely empties the quarantine. Deletion is an
undo for the *language*, never for one bad *version* of it.

**`qto`'s job changed with ADR-0015 and its shape changed with it.** An
incoherent grammar is no longer indexed-and-flagged, so there is no repair
worklist for it to populate; what it now proves is the pair of properties the
refusal rests on. Publish a **coherent** `qto` first, then the defective rewrite:
the rewrite must be **refused** (the coherent version stays current, so `qto`
stays browsable), while the browser — which reads `getRecord` by rkey, and a
language record's rkey is its tag — reads the *defective* content and the binding
editor must list every defect and block Publish. One consolation in the new rule:
a refused version never enters the record's history at all, so the broken rewrite
is less permanent than a bad version used to be.

Reserve the next tags (`qtp`, `qtq`, …) for future lexicons rather than
crowding an existing fixture language.

**Each fixture language's endonym must announce itself.** The endonym is
required (a `translations` item whose `languageID` equals the record's `tag`)
and it is what a human sees in the live language picker — so make it say
`leksis test (full)` / `leksis test (bare)` / `leksis test (broken grammar)`,
in that language's own "spelling". Add an English translation too, so it reads
sensibly in the default UI locale. Nobody should ever mistake one of these for
a real language.

---

## 2. Addressing — how an agent finds the right page

Three layers, because each fails differently.

### 2.1 The handle, on the record

Every fixture entry carries a **handle** as a non-canonical orthography:

```
orthography: ["tavesk",  "lxt-07"]
              ^ a plausible word in the fake language, so the page renders realistically
                          ^ the handle: stable, greppable, and INDEXED for search
```

The AppView's search index is the lowercased orthographies **plus** the
`otherForms` spellings, and search is prefix-based — so
`GET /entries?q=lxt-&l=` returns **the entire fixture set with its entryKeys**,
in one call, forever. That is the whole trick, and it is why the handle goes in
`orthography` rather than in a field the index never sees.

Cost, accepted: the handle shows on the entry page as a spelling variant. For a
fixture that is a feature — the page announces which fixture it is — and it is
the only on-record slot that is both searchable and free.

### 2.2 The purpose, on the record

Every fixture declares **what it is for**, on the record, so an agent that
opens the page knows what it is supposed to be asserting:

```jsonc
references: [{ "text": "Leksis fixture lxt-07 — a lemma that carries nothing: the whole table is generated" }]
```

`references` renders at the bottom of the entry page and is record-only, so it
costs the index nothing. Two exceptions, both obvious once stated: a fixture
whose *point* is that `references` is absent declares its purpose in `notes`
instead; a fixture whose point is that **both** are absent is identified by its
handle and the manifest alone — there should be exactly one such fixture.

### 2.3 The manifest, in this repo

**`scripts/fixtures/manifest.json`**, written by **`scripts/publish-fixtures.ts`**
and **regenerated from the live API after every run** — because `entryKey` is
minted by the AppView (`{lang}-{orthoSlug8}-{hash4+}`, hashed from the record
URI) and nothing can know it before publishing:

```bash
npx tsx scripts/publish-fixtures.ts --check      # validate the fixtures, write nothing
npx tsx scripts/publish-fixtures.ts --manifest   # rebuild the manifest alone (no credentials)
npx tsx scripts/publish-fixtures.ts --sweep-dry  # list what a test session left behind
npx tsx scripts/publish-fixtures.ts --sweep      # delete it, sparing the declared set
npx tsx scripts/publish-fixtures.ts --teardown   # remove EVERYTHING — RUN THIS WHEN THE TEST ENDS
npx tsx scripts/publish-fixtures.ts              # publish everything, sweep, then rebuild it
npx tsx scripts/fixtures/preview.ts              # what each entry page will render, offline
```

The fixture content lives beside it in `scripts/fixtures/*.ts` — one file per
lexicon, each record carrying its own `covers` and `expect`, so the manifest is
derived rather than maintained. Three properties are worth knowing before
touching it:

- **`--check` runs the AppView's own validators** (`grammarIssues`,
  `validateDefinitions`, `validateSource`, `isValidParadigmRecord`,
  `paradigmIssues`) over every record, and a full publish refuses to start
  unless they all pass. That gate is not politeness: a language version archives
  forever, and one whose grammar is incoherent is refused at ingest, leaving the
  language silently on its previous version.
- **`preview.ts` derives the `expect` lines** by running the shared generator,
  `resolveParadigmTables` and `placeForms` exactly as the reader does. Writing them from the rules by
  eye is how a fixture set starts lying.
- **Entries are swept before republishing** — scoped to records carrying an
  `lxt-` handle, never the whole collection, because the publishing account is
  also the one a human logs the dev build in as. Languages, sources and
  paradigms have derived record keys and simply overwrite.

The manifest's shape:

```jsonc
{
  "generatedAt": "2026-08-03T10:00:00Z",
  "botDID": "did:plc:…",
  "languages": [
    { "tag": "qtl", "role": "full",   "url": "https://leksis.eu/language/qtl",
      "recordURI": "at://…" }
  ],
  "entries": [
    { "handle": "lxt-07", "languageID": "qtl",
      "entryKey": "qtl-tavesk-1b76",
      "url": "https://leksis.eu/entry/qtl-tavesk-1b76",
      "recordURI": "at://…",
      "covers": ["E-17", "P-01", "P-06"],
      "expect": "the table is drawn as authored and filled by generation; one cell is manual-only and one is structural filler"
    }
  ]
}
```

`covers` keys the coverage matrix; `expect` is one sentence of what a correct
page looks like, so a browsing agent has an assertion and not just a URL.

Rebuild it with `GET /entries?q=lxt-` + `GET /entries/<key>`, never by hand.

---

## 3. The coverage matrix

Every row must be exercised by at least one fixture. Handles are the bot's to
allocate and renumber; the **rows** are not optional. A layer that ships adds
its rows here in the same loop.

### 3.1 Language record — `qtl` (clean)

| # | Covers | Fixture requirement |
|---|---|---|
| L-01 | layer 1 `pos`, UD | at least two bound UD parts of speech (`NOUN`, `VERB`) |
| L-02 | layer 1 `features` + `values`, UD | a bound UD feature name and ≥2 of its values |
| L-03 | minted **value** on a UD feature | `scheme: "qtl"`, with a `references` row |
| L-04 | minted **feature name** + its values | e.g. an inflection-class feature, values `1`/`2` (a value may start with a digit) |
| L-05 | minted **part of speech** | one, with `references` — the reluctant case must still render |
| L-06 | **layered** feature name | a `Feature[psor]`-shaped name, bound with values |
| L-07 | label with `short` **and** `long` | the ordinary case (short shown, long on hover) |
| L-08 | label with `long` **only** | no abbreviated form — must never be treated as a conflict |
| L-09 | **conflicting** labels | two declarations sharing a `short` with different `long` → `conflictsWith` populated on `GET /languages/qtl/labels` |
| L-10 | bound label, **zero usage** | declared and used by no entry — `count: 0` is legitimate, not a bug |
| L-11 | layer 2 `inherent` on a bare POS | e.g. Gender inherent to `{NOUN}` |
| L-12 | layer 2 `inherent` on a **combination** | inherent to `{NOUN, Gender=…}` — sets narrowing depth |
| L-13 | a category identified by a feature nothing is cited **at** | a ≥2-atom `categories` row whose second atom names the form itself → renders as **one chip** (exact match). An infinitive is the natural case: there is no second flavour to tell it from |
| L-14 | a bundle **no category names** | atoms all bound, matching no declared category tag → renders as **several chips** (decomposition). The unenumerated combination staying authorable |
| L-16 | a category at **one** citation value | the ordinary case: a part of speech plus the value its headwords are cited at, named once — the value rides into the bundle of every entry created through it |
| L-17 | **two flavours, two categories** | the case the axis existed for, declared the way ADR-0020 declares it: `{NOUN, Gender=Masc, Number=Sing}` and `{NOUN, Gender=Masc, Number=Plur}` are two rows with two abbreviations (the *anv-kadarn stroll* beside the ordinary masculine noun), and the feature telling them apart is declared inherent one level up |
| L-18 | a category whose bundle carries a **minted value** | the row writes the minting scheme exactly as the entry editor does (`Number=Sgv`, scheme `qtl`), so the atom is bound, the chip finds its label and the selector finds the entry |
| L-19 | a **multivalue** value, bound | one value spanning two (`Fem,Masc`, `Person=1,2`), which is what a syncretic paradigm cell is addressed by and what gives the merged cell its heading |

### 3.2 Language records — `qtm` (bare) and `qto` (defective)

| # | Covers | Fixture requirement |
|---|---|---|
| L-20 | **no grammar at all** | `qtm` record with the endonym and no `grammar` key |
| L-21 | an abbreviation's three fields | `qtl`: a row whose ASCII `value` keys it, whose `short` is what the dictionary prints, and whose `note` says when to reach for it — the printed form is editable, the identity is not (ADR-0020) |
| L-22b | verbatim rendering | `qtm` entries carrying well-formed tags nobody bound → unbound-styled chips |
| L-22 | the tag worklist | those tags appear on `GET /languages/qtm/labels` as rows **with a count and no `long`** |
| L-30 | `unbound-feature` | `qto`: a value whose feature name is not bound |
| L-31 | `unbound-atom` | `qto`: a layer-2 row built on an unbound atom |
| L-32 | `duplicate` | `qto`: two `categories` rows keying the same category — which would make the label a reader sees depend on array order |
| L-33 | `ungrounded-combination` | `qto`: a named category no inherence chain reaches |
| L-40 | `lexicographic-in-grammar` | `qto`: a feature flagged `lexicographic` declared inherent to a category. "Archaic" is not something a word *is*, and the grammatical layers must never reach for that vocabulary (ADR-0010) |
| L-41 | `duplicate-abbreviation` | `qto`: two `abbreviations` rows under one `value` — two front-matter entries under one identity, which is what a lookup travels through (ADR-0010, re-keyed by ADR-0020) |

All of L-30…L-41 land in **one** `qto` record — they are rows in one `grammar`
object, and since ADR-0015 that record is **refused whole**, which is what these
rows assert: `GET /languages/qto/currentRecord` still points at the coherent
version, and the ingest log names all six kinds. The place each kind is
*read* is the binding editor's footer (U-16 below), because that is the surface a
contributor repairs them in.

**The kind list has shrunk twice.** ADR-0019 (2026-08-21) retired eight —
`single-item-binding`, `inherent-axis-conflict`, `empty-axis`,
`layout-unknown-axis`, `layout-repeated-axis`, `layout-foreign-coordinate`,
`empty-layout-block`, `layout-too-large` — with the `bindings`, `axes` and
`layout` arrays, and added six `category-*` ones of its own, so the count fell
from fourteen to twelve. ADR-0020 (2026-08-22) then removed those six with the
axis they were about, leaving **six in total**: everything that can go wrong
with a bundle, and nothing about what its forms do. The oversize-grid fixture
went with `MAX_LAYOUT_CELLS` at the first of the two: a table is written out cell
by cell rather than derived from axes, so nobody can produce a million cells by
declaring one more axis, and the successor cap (`MAX_TABLE_CELLS`) is a
`paradigmIssues` kind rather than a `grammarIssues` one.

**Verified 2026-08-16** on the fourteen-kind shape, rebuilt for the twelve-kind
one on 2026-08-21, and re-cut to six on 2026-08-22 (fixtures updated and
validated; the browser pass is owed). The rewrite was refused — `currentRecord` still
served the coherent version's cid — and opening the dialog on `qto` listed every
kind with Publish disabled. Note `qto`'s *history*
survives the teardown even though its record does not, so republishing the set
re-creates this state rather than starting it over. The publisher asserts the refusal itself and fails the run
if the defective version ever becomes current, so a regression in the ADR-0015
gate cannot pass silently.

One of these is worth constructing deliberately rather than by accident. L-32
`duplicate` is the kind that reports something a record can carry *and still
render* — two rows a reader cannot tell apart — so it is the one most likely to
be dismissed as noise. The fixture exists to prove the footer says it, because
the alternative is a language whose two labels mean the same thing and whose
contributors cannot find out why.

### 3.3 Entry records

| # | Covers | Fixture requirement |
|---|---|---|
| E-01 | the floor | one orthography, one flat definition, empty `categories`, nothing else |
| E-02 | orthography variants | ≥3 spellings, all searchable |
| E-03 | non-Latin script | an orthography with no ASCII alphanumerics (exercises the empty-slug `entryKey` path) |
| E-04 | `transcription` | an IPA string under the headword |
| E-05 | exact-match category | a category the language named as a combination → one chip |
| E-06 | decomposed category | a bundle whose parts are bound but whose combination is not → several chips |
| E-07 | unbound category | a well-formed tag nobody bound → verbatim, unbound-styled |
| E-08 | mixed bundle | one bound part + one unbound part in the same tag (partial decomposition) |
| E-09 | minted tag in use | a category carrying a `scheme: "qtl"` item |
| E-10 | definitions depth 1 | flat leaves `[1] [2] [3]` |
| E-11 | definitions depth 2, implicit grouping | leaves at `[0,1,1] [0,1,2] [0,2,1]`, **no** group items |
| E-12 | definitions depth 3, explicit groups | group nodes carrying `notes`, leaves beneath (`A. I. 1.`) |
| E-13 | sense-level categories | a group node with its own `categories` — a tag at the sense altitude |
| E-14 | node `notes` | free prose before a node's content |
| E-15 | entry-level `notes` | the evicted editorial label as prose (`arch.`), below the definitions |
| E-16 | `references` | one with a `url`, one without |
| E-17 | `otherForms` addressed by a bound feature | one form per value of a feature the language bound; each spelling searchable |
| E-18 | `otherForms` **off** the axis | a form whose tag matches no cell of any paradigm reaching it → stays in the flat list, not dropped |
| E-19 | inflected-form search | asserting `GET /entries?q=<a form spelling>` returns the parent entry |
| E-20 | `todo` queue | exactly **two** entries carrying `todo`, with 1 and 2 items — a known constant to assert the dashboard counter against |
| E-21 | version history | one entry with **≥3 versions** chained by `subject` (last-write-wins, archival) |
| E-22 | homonyms | two entries sharing `orthography[0]` in `qtl` → the entry page's homonym list |
| E-23 | withdrawal | `deleted: true` + `deletionReason` → absent from search, still served at `/entry/<key>` |
| E-24 | withdrawal + redirect | `deleted` + `redirectTo` pointing at E-22's survivor |
| E-25 | volume | one entry with ~8 definitions and ~6 other forms — table stress, and the ceiling on how big any single fixture gets. Its cells are almost all **asserted**, against E-27's almost all generated: the two states of one table, on one language |
| E-26 | the bare language | 2–3 `qtm` entries (covers L-21/L-22) |
| E-27 | forms filling an **authored** table | one entry whose `otherForms` cover most cells of a paradigm's table, with **at least one cell deliberately blank** — a manual-only cell, a rule that declined and a structural filler must not look the same |
| E-28 | a form carrying **more** than its cell address | the inherent gender, or a part of speech, repeated on the form's tag → it must still land in its cell (the placement's superset tolerance) |
| E-29 | a form matching **no cell** | a form whose address no cell of the reaching paradigm carries → the leftover list *below* the tables. Distinct from E-18, where no paradigm reaches the entry at all |
| E-30 | `definitions[].examples` — the three citation states | **one** entry, one leaf carrying three examples: one citing **S-01** with a `locator`, one **unsourced** (no `source` at all), one citing **S-02**'s number, which no source record describes. The whole point is that the three render differently on one line each: the short citation form, the sentence alone, and the bare `OCLC <n>` styled unresolved with a "describe it" invitation |
| E-31 | examples on a **second** leaf, same work | one more leaf citing **S-01** again, with a different locator — the per-number resolution cache, and the DRY claim: one description, two citations, and correcting the source corrects both |
| E-32 | the bundle carries every **identifying** feature | an entry created through a category is tagged with that category's whole bundle on the record itself, so it self-describes without the language record in hand. Verified on **two** entries whose categories differ only in the value they are cited at, which is the only way the row means anything |
| E-33 | the sibling **exact match** does not reach | the other flavour of E-32's category, and a paradigm selecting only one of the two → the sibling draws a different table (or none). Containment would have reached both, which is what the merge replaced |
| E-34 | a value no category names | a bundle carrying a value of an identifying feature that no category row names → the key **keeps** it (ADR-0020: the contributor said the word is cited so), and no paradigm selects that bundle, so the entry falls back to the flat list |

That is ~34 entries. Stay under 40.

### 3.4 Source records — the works examples cite

Sources are not entries and are not capped by the 40-entry ceiling, but the
same discipline applies: as few as cover the matrix.

**Quarantine, for a lexicon whose identity is a global registry.** A fixture
source must not claim a real work's OCLC number — a citation resolving to a
fixture description of somebody's actual book is worse than an unresolved one.
Two rules do it:

1. **Use a 16-digit number** (`MAX_OCLC_DIGITS`, the cap `normalizeOclc`
   enforces). Real OCLC numbers are around ten digits, so the top of the
   accepted range is empty by construction and will stay so far longer than
   this fixture set lives. Allocate them `9000000000000000n` (sixteen digits —
   the very top of the range `normalizeOclc` accepts).
2. **`languages` are fixture tags only** (`qtl` first), so the source is offered
   in no real language's entry editor and listed on no real dashboard.

The handle convention of §2.1 carries over to `citation.short`, since that is
what search matches and what every citing entry prints: put the handle in it
(`lxs-01`), so the fixture announces itself wherever it is rendered.

| # | Covers | Fixture requirement |
|---|---|---|
| S-01 | a described work, fully | all fields including `author`, `year`, `url`; `languages` = `["qtl", "qtm"]` (two, so the "offered to both" rule is visible); `citation.short` carries the handle |
| S-02 | **an undescribed number** | *no record at all* — a 16-digit number E-30 cites and nothing describes. Verified by **absence**, like L-59: `GET /sources/<n>/currentRecord` must 404 and `/source/<n>` must read as an invitation, not as a 404 |
| S-03 | the optional fields genuinely absent | a second described work with no `author`, no `year`, no `url` — "no author" must render as nothing, never as an empty row |
| S-04 | a source of the **bare** language | `languages: ["qtm"]` — a work can be cited from a language that has declared no grammar at all |

**Published and verified 2026-08-16** (then torn down, per §4.6 — the set is ephemeral). The three citation states rendered distinctly on one page:
the resolved short form with its locator, the unsourced sentence alone, and the
bare `OCLC …` styled unresolved beside its invitation to describe the work.

### 3.5 Paradigm records — layer 5's rules

The first fixture lexicon with **no searchable field**: the AppView indexes
pointers, and a paradigm has no orthography to carry a handle. So for this
lexicon **the manifest is the only index** (§6), the handles are `lxp-NN`, and
the on-record purpose text goes in `notes` — prose for other contributors, which
reaches no reader.

Seven records cover the layer. They are deliberately fewer than the entries they
act on, because what varies is which *entry* a paradigm meets, not how many
paradigms there are.

**The shape changed at ADR-0019 and these rows changed with it.** A paradigm now
carries its own tables, authored cell by cell, and names the headword bundles it
applies to by **exact match** rather than by containment — so the retired rows
are P-07 (constants pinned by a *layout* block, now simply part of a cell's
address), P-08's old reading (most-specific-selector precedence, which exact
match makes unreachable) and P-12's old reading (a layout block drawn although
no asserted form fills it, which is what every generated table now is).

| # | Covers | Fixture requirement |
|---|---|---|
| P-01 | generation from the lemma alone | a paradigm whose rules all start from `orthography[0]`, filling most of a table. The arc's promise: a regular word carries nothing |
| P-02 | several rules competing for one cell | two rules **in one cell** with different `match` conditions, the narrower written FIRST — order is semantics, and the first matching rule wins |
| P-03 | a required principal part, **supplied** | a `requires` row the entry answers, so the paradigm runs |
| P-04 | the same row, **missing** | a second entry of the same category lacking it → the paradigm is skipped ENTIRELY (never half-generated) and the entry lands on the dashboard's missing-forms queue carrying the rule's own message, unaltered |
| P-05 | syncretism | a **cell** whose address carries a multivalue coordinate (`Person=1,2`), merged across the positions it covers, holding ONE form — never printed twice, and never confusable with a cell nobody filled. Verified generated *and* asserted, since a spanning cell an entry fills is the other half of the same claim |
| P-06 | the three blank states, side by side | in one table: a cell with **no rules** (manual-only — an invitation), a cell whose rule **declined** for this lemma (the language's own "no form here"), and a `kind: "empty"` **filler** (a cell that cannot exist). The distinction the whole layer is drawn to preserve, now three-way rather than two |
| P-07 | a base chain | a rule based on a `requires` form, and a second based on THAT rule's target: a stem built once and inflected from |
| P-08 | **exact match**, seen from the reader | two entries of one category at different defaults, and a paradigm selecting only one bundle → it reaches that entry and **not** its sibling. What replaced most-specific precedence, and the reason two paradigms can never collide on a cell |
| P-09 | **several selectors on one record** | one set of tables serving two categories (a declension shared by two genders), reachable from both entries under **one** `paradigmKey` — the identity being the *sorted* selector set, so the order they were written in says nothing |
| P-10 | a selector nobody declared | a paradigm for a category the grammar declares nothing about and no entry carries → indexed, listed, and **inert**: a disagreement between two records, never a defect inside one. A paradigm arriving before its grammar is the same state |
| P-11 | an asserted form overriding a generated cell | an entry whose own `otherForms` occupy a cell a rule would otherwise fill — the entry wins, and is **marked** as asserted over a generated one, which is the third form state and the one that tells a rule wrong for a word from a rule wrong for the language |
| P-12 | **authored geometry** | in one record: a `title` cell spanning a whole table, a blank corner drawn as `empty` rather than as an untitled heading, and a merged form cell — the table shape the paradigm record took over from `grammar.layout` |

### 3.6 Learning — the corpus fixture `lxc-learning` (ADR-0022)

**Not a PDS record, and not ephemeral.** A corpus is local AppView data brought in by the
importer (ADR-0022 §3), so this fixture follows different rules from everything above:

- It lives in the repo, in the corpus directory format, at
  **`scripts/fixtures/corpora/lxc-learning/`** — outside `apps/api`, so the api image never
  carries it, and absent from the deploy's import list (`ci.yml` imports `uk-learning`,
  `leksis-interface`, `flores200`, `br-fluens`, `ta-first-words` and the courses `fluens` and `tamil-first-words` only). **It must never be imported on a production deploy.**
- It is imported into the **local** database only (the importer refuses a non-local host),
  with the dev test account as uploader — resolution only, nothing is written to its PDS:
  `npm run import-corpus -- ../../scripts/fixtures/corpora/lxc-learning --uploader testaccount.leksis.eu`
- **No teardown**: segment keys are content-addressed, so a re-import writes nothing and the
  URLs (`/plugins/lxc-learning`, `/corpus/lxc-learning`) are stable. It stays in the local
  database between sessions; nothing reaches production.
- **Quarantined tags `qtp` (studied, source) and `qtq` (hint)**, the next free ones after
  `qto` (§1), so the fixture never enters a real language's normal play. Size: 10 addresses
  in qtp, 8 in qtq (a partial edition on purpose); learning needs no login, so the browser
  pass writes only local learner/attempt documents.
- **The expect lines are in `scripts/fixtures/corpora/lxc-learning/expect.json`** (the
  manifest of this fixture), one per row below. Learning reads need no session: drive
  `/plugins`, `/plugins/lxc-learning`, `/corpus/lxc-learning`, `/` (qtp chosen from the plus, hint = qtq)
  and `/docs` against a local API (`LEKSIS_API=http://127.0.0.1:8080`), since production
  carries no fixture.

| # | Covers | Fixture requirement |
|---|---|---|
| C-01 | plugin card and filters | a public plugin **with a display price**, so its price shows and the Paid + language filters isolate it |
| C-02 | plugin page | one corpus, its licence (no licence card when the corpus has none), version, source language and uploader DID |
| C-03 | edition progress | two editions with all three states (translated, to verify, to translate) |
| C-04 | the corpus page | languages with their completion, summary and citation; **no sentence before a language is chosen**, then its table (`?l=`), readable by anyone (since ADR-0026). Those of a private plugin: 403 |
| C-05 | partial edition | the **partial** hint edition's progress bar shows to-verify and to-translate shares |
| C-06 | playable languages | both tags on `/corpora/languages` and in the list the plus opens, sorted by code and found by name or code; Escape or the cross closes it, back on the same round (automated: `play-screen.test.ts`) |
| C-07 | play, correct answer | the masked word is one framed unit with exactly one dash per missing letter, no count beside it, and the field accepts no more letters than dashes; no kind or source chip before answering; a fresh item plays a **new gap**, stored by the rated round; the rating moves up with the certainty weight shown; the exercise document and the reference (corpus · address) appear only after answering; one contest is earned. **The exercise is alone and centred**, without boxes beside it nor the streak |
| C-08 | the three steps | the sentence alone; after a miss or a skip, a second try with the qtq translation; right then: half the points of a win after a wrong answer, none after a skip; missed: the rating goes down; without a translation, the answer at once. Automated: `play-screen.test.ts`, `rounds.test.ts` |
| C-09 | play, a miss | the rating goes down (floor 0); the correction shows the learner's answer struck through beside the expected one |
| C-14 | saying what is wrong | after a right or a wrong answer, "Something wrong with this exercise?" lists the reasons, each explained, at the third step only; "My answer fits too" only after a miss with letters typed, "The translation is wrong" only with a hint. Each is stored on the attempt (`contested.reason`). The translation leaves the gap and the rating; the others fail the mask. The first gap reported leaves the sentence in play, and so do the others of the same learner; a second, different one reported by another learner writes an `itemExclusions` document and nulls the exercise's rating, `alternative` and `translation` never counting. After a miss, one contest is spent and the rating returns to its value before the round; with none banked the reason counts and the points stay lost. What each reason does is automated through the routes with `ROUNDS_TEST_DB` (`rounds.test.ts`), the page in `play-screen.test.ts` |
| C-15 | gap rules | `POST /learn/attempts` with a new gap (`item` + `proposal`): a `word-part` at a word's start is accepted, one hiding a whole word or whose kind does not match its shape is refused; answered after the translation (a draw), a new gap is not stored (`stored: false`) |
| C-10 | no hint available | addresses without a qtq line say so, and `/learn/next` returns `hint: null` |
| C-11 | docs | every chapter of the seven tabs of `/docs` renders with its numbers filled; the equations of `rating`, `gaps`, `difficulty` and `next-exercise` drawn, none cut, long ones scrolling in their own box at 375 px, light and dark, and no other page downloading KaTeX (their figures are automated, `docs-equations.test.ts`); an unknown slug has its own page; the search (a word without its accents, a result opening on its part), previous and next, the link beside a heading, the chapters behind a button at 375 px, `/docs/exercise-settings#starting-difficulty` leading to `difficulty` (automated: `docs-site.test.ts`); in French, each page in French with the note that it is a draft, and a link to a part of a page leading there |
| C-12 | idempotent import | a re-import writes nothing; a changed `difficulty` reaches the segment and its unplayed masks once, never a played one |
| C-13 | kept off production | not in the deploy's import list, not in the api image |
| C-16 | the language bar | rounds in several languages: named in themselves, rated, most recent first, one click to switch; wraps on desktop, one sideways-scrolling row at 375 px with no page overflow; on Play, the plus on its left and the current language always in it |
| C-17 | hiding a language | off the radar, the table and the bar, still in the list the plus opens, shown again with its rating, by "Show" or by answering an exercise in it; `PUT /learn/me` normalizes and refuses malformed tags |
| C-18 | a rating over time | curve, band and table from `GET /learn/me/history`; a round taken back by a contest leaves the curve |
| C-19 | names on the radar | twelve or more languages: none cut, none overlapping, at 1024 px and 375 px; an unnamed language shows its tag |
| C-20 | levels | a new learner starts at 300; seven right answers in a row in a language nobody has played take them past 600, a settled win is worth about 5 points (ADR-0028), points are counted from the real level, and the level shown never steps back at the start of a round; the simulations and the contest rules are automated (`npm test`) |
| C-21 | gap variety | new gaps lean with the level, never for certain: a new learner's hide one letter and the end of words more often, those from 1000 on the beginning, all letters but one and long words, and each still gets the others; the shares by level are automated (`levels.test.ts`). A sentence without a gap, rated by its voters or its corpus within 90 points of what suits the learner, comes before the unrated ones (`rounds.test.ts`), and rounds kept for offline play follow the same rule (`offline-choice.test.ts`). A contested gap never comes back, no sentence returns within half the corpus (at most 80 rounds): automated through the routes with `ROUNDS_TEST_DB` (`rounds.test.ts`) |
| C-22 | apostrophes, letters of several characters | words are cut at every non-letter: "aujourd'hui", "п'ять" and "l'eau" are two words, "C'hoant" one; Breton `c'h` is never cut and counts as one letter; the framed word stays on one line, its visible letters coloured |
| C-23 | the hint's language | the choice made by hand, else the course's, the interface's, those known, the browser's, any other; chosen from the same list as the plus, under the sentence, "No hint" first; one tap offers another when there is none |
| C-24 | the browser's title | follows the page and the interface language, on the docs and the logged-out editor too, also after leaving the docs. Automated (`plugins-page.test.ts`) |
| C-25 | the compact play screen | at 375×667 with a keyboard open, the sentence and its button show without scrolling, in English and French, long sentences included; Skip until every place is filled, then Check, then Next, in the same place; the button's states and the order of the screen are automated (`play-screen.test.ts`) |
| C-26 | the phone's keyboard first | on a phone, a tap on the sentence opens its keyboard and Next opens it again; ours stays closed until asked for, never beside the phone's; letters of another alphabet show how to change keyboard and offer ours, if the language's record declares one; long-press accents and Android's composed words are typed whole. The events are automated (`play-screen.test.ts`); which keyboard is open needs a simulator or a phone |
| C-27 | typed text like the sentence | in Latin, Cyrillic, Arabic and Japanese, the letters typed have the sentence's font and size, over one dash each, with one dash per place left; Arabic letters join each other and the word; the caret follows the last letter; at 375 px a long gap stays inside the card. The counts are automated (`play-screen.test.ts`), the looks are not |
| C-28 | a language's keyboards | from the language's page, with an account: several keyboards added, named, ordered, removed; the preview like Play's keyboard; each limit said row by row; combining signs, characters outside the basic plane, keys of several letters, a script written from right to left (its first key on the left); changes asked about before closing; only the keyboards change in the record; somebody else's change is never written over. The names and the grammar of the language follow the same rule, also just after one's own publication and from two tabs. Then in Play, and offline with the one kept, which follows a change and goes with a removal. Automated: `keyboards.test.ts` (web and api). In the browser, on a quarantined tag, at 375x667 and on a computer, light and dark: the three cards, a wide row scrolling in its field, sixteen keys in the preview, the buttons in reach with the phone's keyboard open, a long language name, VoiceOver or another screen reader |
| C-30 | what a letter is | from the language's page, with an account: letters written with several characters and the capitals of nouns, starting from what is followed today; each mistake said; changes asked about before closing; only `spelling` changes in the record, somebody else's is never written over. Then in Play: such a letter hidden whole or not at all, offline too; a stored gap that cuts one no longer played; a deleted record gives the former rule back. Automated: `spelling.test.ts` (api; its database part with `SPELLING_TEST_DB`) and `keyboards.test.ts` (web). In the browser, on a quarantined tag, at 375x667 and on a computer |
| C-29 | what removes a gap | a report, and nothing else; finding it with the translation alone does not. No answer of the API gives `relevance`, `state`, `contested`, `irrelevant` or the counts of a gap, nor the other gaps of the sentence; a removed gap is refused in the words of one that cannot be. Automated: `masks.test.ts`, `contest.test.ts`, `rounds.test.ts` |
| C-38 | two learners at once | the same small corpus on two devices: never the same gap of a sentence within a minute while another is left; after a round both are free again; offline rounds reserve nothing. Automated: `rounds.test.ts`, `draw.test.ts` |
| C-39 | stars of a course | with an account that added the course and finished a lesson: 3 stars, then 5, then taken back, each seen after a reload; nothing to rate logged out, before a lesson is finished, or for the owner; the card and the page show the number, and the mean from three ratings on; the record is `eu.leksis.rating` on the account, listed on its page. Automated: `ratings.test.ts`, `plugins-page.test.ts`, `contributions.test.ts` |
| C-40 | levels of a corpus, its editors | below level 500 Play gives no FLORES sentence in a language with 40 easier ones, and gives them in the others; the page of a corpus shows its levels and difficulties, the owner changes the levels, a reload shows them; the owner adds an account by its handle, which then sees the corpus in Teach without "Delete"; `push-corpus.mjs` checks, then writes with `--write`. Automated: `rounds.test.ts`, `contributions.test.ts`, `plugins-page.test.ts` |
| C-41 | the level moves in Play | a won exercise: the level counts up and a green "+n" rises from it; a lost one: it counts down and a red "−n" falls; at 375 and 1280 px, the number is not cut by the row; none with reduced motion. Automated: `play-screen.test.ts` |
| C-42 | the look, its colours, the icon, Settings | `/settings` in the menu: Daylight for whoever has not chosen, Classic exactly as before v0.59.0, five mixes and one's own, each held at once; the icon of the tab, `apple-touch-icon` and the manifest follow (`/api/icons/<hue>/…`); every button shows the keyboard's focus; the translation "Automatic" until one is chosen; 375 px and 1280 px, light and dark. On a real phone only: the icon of the home screen. Automated: `colours.test.ts`, `account-settings.test.ts`, `icons.test.ts` |
| C-43 | the welcome | a browser where nobody has played: languages, one word in each that has one, from 0 to 300, then Play with those languages in the row; nothing sent before; never again afterwards, nor for an account with progress, after a logout, or when the account's server does not answer (Play after 4 seconds); a link `/#cy` skips it, and the language chosen there is kept. Automated: `home.test.ts`, `welcome.test.ts`, `play-screen.test.ts`, `rounds.test.ts` |
| C-44 | easy first exercises | in a language never played, a new gap hides one letter, the last of a short word; the next four a little less so. Automated: `levels.test.ts`, `rounds.test.ts` |
| C-31 | sentences added in the app | from Teach, for the owner of a corpus only: a sentence, its translation, its page; the page kept for the next one; a sentence already there, too long or empty refused with its reason, nothing typed lost; at once in the corpus, in play and in Translate; removed as long as nobody else wrote or voted on it; the same files imported again change nothing of it, and a file cannot use an address above 1,000,000. At 375x667 and on a computer, in English and French. Automated: `contributions.test.ts` with `CONTRIBUTIONS_TEST_DB`, and the page in `add-sentences.test.ts` |
| C-32 | a corpus edited by its owner | from Teach: all its sentences with their translations, fifty at a time; a search without accents or capitals; one removed after a question (another question when somebody wrote on it), gone from the exercises, Translate and the count of its lessons, still out after an import of the files; found in "Removed" and put back with what people wrote; a stranger refused; 375 px, French. Automated: `add-sentences.test.ts`, `CONTRIBUTIONS_TEST_DB` |
| C-33 | a plugin added in the app | from Teach, "Add a plugin": the files of a corpus chosen together, without `manifest.json` refused, with an error said and no button, then added; the same files again offer to replace; a name of another account refused; an account not on the list has no button and is told so; in the editor of a corpus, what people did under a sentence, and the list of these sentences alone; no "Settle for this one" anywhere; 375 px, French. Automated: `add-sentences.test.ts`, `CONTRIBUTIONS_TEST_DB` |
| C-36 | translations from files | on the page of a corpus, "Add translations from files": a `.jsonl` named after its language is checked, with what it brings, then added; a wrong name, address or line is told and has no button; a language completed keeps the translations not named; what people wrote stays shown when it has the votes; 375 px, French. Automated: `add-sentences.test.ts`, `CONTRIBUTIONS_TEST_DB` |
| C-37 | a corpus or a plugin deleted | from Teach, "Delete": the sentences, texts of people, votes, comments, lessons and learners are counted first; Cancel changes nothing; then it is gone from Teach, Plugins, Play and Translate; its name can be used again; refused while other lessons practise on it; a corpus of the repository says it will come back. **On production, never on a corpus that is not a fixture.** Automated: the same |
| C-34 | a waiting lesson is announced | in Learn, on an added course with a rhythm: "Turn on notifications", the question of the browser, "on" and "Turn off"; none in a course without a rhythm or a preview; on an iPhone outside the home screen, the way to install; blocked, said so. The message once a day from 9:00 of the device, never twice, none once the lesson is done on any device, none after 14 days away; pressing it opens Learn; the number on the icon goes with the lesson done, and at logout. The real message is seen on a real phone only. Automated: `notices.test.ts` in both, `NOTICES_TEST_DB` |
| C-35 | playing one plugin | "Play this plugin" and, with a course, "Play all its sentences": every sentence is one of that plugin's, after Next, a reload and offline too; the band names it at the top; changing language stays in it, among its own; "Play everything" leaves it; a private plugin and the app's texts have no such button (automated: `rounds.test.ts`, `play-screen.test.ts`, `plugins-page.test.ts`) |

**Courses, progress on the account, leaderboards, search, French** (ADR-0023 to 0025, 0030, 0031). Same rules. The course fixture
is `scripts/fixtures/courses/lxc-learning`, imported after the corpus:
`npm run import-course -- ../../scripts/fixtures/courses/lxc-learning --uploader testaccount.leksis.eu`.
K-09 publishes from the app, and imports then leave the course alone: run it on a scratch database, or
clear the course's documents by hand. Signed-in rows use `scripts/stand-in-pds.mjs` (its header says how),
never a real account; a restart of it changes its keys, so restart the API too.

| # | Covers | Fixture requirement |
|---|---|---|
| K-01 | a course on its plugin's page | lessons, rhythm, adding, removing without losing progress |
| K-02 | the lesson page | sanitised text, timecodes, lesson links, heard in full, a lesson without a recording |
| K-03 | Learn and the lesson to take next | `/learn`, in the menu and the switch for those who added a course, or practise a language that a public one teaches; the day by rhythm; the course last opened first, a list to switch; "I have finished" leads to Play |
| K-04 | practising finished lessons | only their sentences, all before any comes back; the three refusals; the lessons open to everybody, once finished, without adding the course (`editor.test.ts`) |
| K-05 | practice days | the grid, its two levels, the streak ("Streak of X days", on Progress only), at 375 px too |
| K-06 | public by default (ADR-0032) | **logged out, no public record**; logged in, the progress is saved without a question, on Play and on Progress; the login window says what becomes public. Automated: `practice.test.ts`, `account.test.ts` |
| K-07 | two devices | levels and rounds add up; a device that opens again finds them. A course of 1,000 lessons, and an account near its server's size limit, are automated (`practice.test.ts`, `progress.test.ts`) |
| K-08 | who may edit | nobody but the plugin's owner, checked by the server |
| K-09 | the course editor | drafts seen by the owner only, the check, publication, imports kept off; a deleted lesson's name refused to a new one, one taken out since the last publication brought back (automated with `EDITOR_TEST_DB`, and `lesson-list.test.ts`) |
| K-10 | dictionary search by address | one call, no "Add …" before an answer, a failed search run again |
| K-11 | the app in French | from the interface corpus in the database; the descriptions of the plugins and the messages of the course check too |
| K-12 | the deploy's imports | on the previous release's data, twice |
| K-13 | the side menu | with and without a course, logged in or not, Play, Translate and Learn, a line, then Progress, Leaderboards, Activity, Plugins, Teach, Docs, a line and the dictionary, Teach lit on the pages of one's own courses, at 375 px, 1024 px and 1280 px (always open), in English and French; Escape, a click beside it and "back" close it, Tab stays inside, the focus goes back to its button |
| K-14 | My library | at the top of `/plugins`, only for those who added a course; opens the course in Learn |
| K-15 | the learners' view | from the editor, for the owner only: the draft on the course page, in Learn, on a lesson (recording, moments, links) and in its exercises, always marked "Preview", at 375 px too; nothing stored; back to the same place of the editor. Automated: the routes with `EDITOR_TEST_DB` (`editor.test.ts`), the pages in `preview.test.ts` |
| K-16 | an earlier version of a course | from the editor, for the owner only: every publication with what changed; one looked at in the learners' view; one brought back as the draft, after a warning when there are unpublished changes, refused if they changed since; published as a new version, a deleted lesson back at its address with its learners' "done"; no revision rewritten. Automated: the same two files as K-15 |
| K-17 | starting a course | from Teach, for the accounts that may upload only (the server decides, and an account counts as hosted on our PDS only when that PDS confirms it: `uploaders.test.ts`; another account and a visitor get an explanation); an address taken, reserved or one's own; the empty draft in the editor, the check, the learners' view and the versions list; seen by nobody else before publication; deleted, or published as 1.0.0, without a corpus; 375 px too. In `qtr`, removed afterwards: a published one by hand, from `plugins`, `courses`, `courseRevisions` and `lessons`. Automated: the same two files as K-15 |
| K-18 | sentences from a recording | in the editor of a lesson with a recording: marked while it plays, or taken from a moment of the text; written, translated, heard alone, corrected in seconds and from the keyboard; an end before the start refused; the check; in the exercises of the learners' view, then, published, in `<plugin>-lessons` and in the practice of the lesson; taken out, then back at the same address with an earlier version; a course without a corpus; 375 px too, in French. Afterwards, remove `lxc-learning-lessons` by hand (`corpora`, `editions`, `segments`, `translations`, and its name in `plugins.corpora`). Automated: `editor.test.ts`, `courses.test.ts`, `preview.test.ts` |
| K-19 | the leaderboards | every account that logged in, and nobody else; one not in use now is left out until it is again, a deleted one for good; the six lists, ties, periods, a language hidden on any linked device, whatever linked it; one's own place. Automated: `LEADERBOARDS_TEST_DB=leksis_leaderboards_test` (`leaderboards.test.ts` of the api), and the page in English and French (`leaderboards.test.ts` of the web). In the browser, at 375x667 and on a computer, light and dark: one's row stays in view while a long list goes by, long names, a language written from right to left, the menu of the lists, the chips on several lines |
| K-20 | who follows a course | from the editor of a published course, for its owner only: one line per account, with its name; browsers without an account not counted; an account not in use now, or that had hidden its name, counted without a line, the latter until it adds the course again; the owner's own visits left out, no course added yet; no rating in a language hidden on any linked device. Automated: `LEARNERS_TEST_DB=leksis_learners_test` (`learners.test.ts` of the api), `EDITOR_TEST_DB` for strangers, and the page in English and French (`learners.test.ts` of the web). In the browser, at 375x667 and on a computer, light and dark: a long name, one written from right to left, more than 50 learners |
| K-21 | the activity page | `/activity`, for a visitor too, linked in the footer: the week, then growth; under five people never a figure, nor a bar, nor an order that tells who has more; two browsers of an account are one; without an account, only the sessions of the week (one browser, one day, an exercise done) and their languages; private plugins left out; counted once a night, and at once when the server starts without the count of the day. Automated: `activity.test.ts` (web, and api with `ACTIVITY_TEST_DB=leksis_activity_test`). In the browser, at 375x667 and on a computer |
| K-21 | a link to Play in one language | `/#br` logged out, logged in and on a first visit; the code changed in the address bar; capitals; a language hidden before; a code with nothing to play says so, with the list; a login coming back with `#state=…` is not taken for one, and the language survives it. Automated: `menu.test.ts` |
| K-22 | "Delete my Leksis data" | the name of the account typed whole; a failure half-way taken up again, or given up and saving goes on; a second tab open on the account starts afresh; then **look at the account's own server, not at the page**: no `eu.leksis.*` record left, no session of the account in `learners`, nothing in the browser, logged out and told so; another account untouched. With a stand-in account whose DID a real server holds too, which is how the records were once listed from the wrong one. Automated: `delete-data.test.ts`; the server's part with `LEARNERS_TEST_DB` and `LEADERBOARDS_TEST_DB` |
| K-23 | terms of use and privacy | `/docs/privacy` in English and French, from the footer and from the login window (in a new tab), at 375 px; what it says is still true: read it again whenever what is public, kept or deleted changes |
| K-24 | Teach | with a course published, changed since, never published; without one; for an account that may not start one; logged out; 375 px and computer; the "back" links of the editor's pages. Automated: `preview.test.ts`, `menu.test.ts`, `EDITOR_TEST_DB` |
| K-21 | staying logged in | an account whose server cannot be reached: "Reconnecting…" in the header and the menu, no login asked for, "Log in" offered after about 15 seconds while the tries go on, connected without a reload once the server is back; the account still known in a new tab; the exercise unchanged and an open login prompt closed when it connects; logging out holds after a reload. A session is planted in IndexedDB (`@atproto-oauth-client`, store `session`) with an issuer that does not exist and an expired token, `VITE_DEV_*` out of the way with `?anon=1` first. Automated: `restore.test.ts`. On a real phone: a new tab in Firefox and Safari, the app killed during a refresh |
| K-22 | Leksis on the home screen | the manifest and its icons served by the web image with their types; installed on an iPhone and an Android, then logging in from inside. Automated but for the phones: `install.test.ts` |
| K-23 | the header and right to left | the buttons at the end of the line at 375 px, 1024 px and 1400 px, mirrored with `dir="rtl"`, no sideways scroll; plugins by their name only |
| K-25 | the account is the storage (ADR-0033) | the theme, the last language and Translate's settings found again in another browser; what was done logged out joins an account without progress, and is dropped by one that has some; logging out saves, then leaves only the keys and what is unsent. Automated: `account-settings.test.ts`, `logout.test.ts`, `practice.test.ts` |
| K-28 | one way back | on every page that is not in the menu, first at the top left, "← " and the name of its parent: no other arrow; none on the pages of the menu; in a preview, in its band; the text being written still asked about; at 375 px and on a computer, logged in and out. Automated but for the looks: `preview.test.ts` goes through every address |
| K-26 | the red dot | on the corner of Learn in the switch, on every page, while a lesson of a course with a rhythm is recommended for today; gone once it is finished; read aloud as words. Automated: `notices.test.ts` |
| K-27 | logging in with the server's key | asked for with a signature, a session opened before the key renewed without a new login, our server down: kept and tried again. Automated: `server-key.test.ts` (web, the library whole in front of the API's routes), `oauth.test.ts` (api, `OAUTH_TEST_DB=leksis_oauth_test`). After a release that touches it, on leksis.eu: `/api/oauth/jwks.json` answers, and logging in reaches the account's own page |
| K-29 | sharing | "Share" on a plugin, in Learn and on a lesson: the phone's own sheet, the link copied on a computer, shown to be copied when the browser refuses; none on a private plugin nor in a preview; the link works logged out. Automated but for the phones: `plugins-page.test.ts` |
| K-30 | chapters of a course | headings over the lessons on the course page and in Learn, with "Go to" from two chapters on, at 375 px too; in the editor added before a lesson, named in each language, moved, removed; a removed lesson gives its chapter to the next; a version older than chapters still opens. Automated: `lesson-list.test.ts`, `preview.test.ts`, `editor.test.ts` |
| K-31 | free lessons | the number set in the editor (empty: 7; 0: none), published, and in the exported files; those lessons for everybody, a lock on the others, "with an account" or "once the course is added"; a closed lesson by its link, logged out, back to it after the login, then open once added; the owner; a course added without an account, before that was refused, is taken off by `db:init`; the text and the recording never in the answer. Automated: `EDITOR_TEST_DB` (`editor.test.ts`), `preview.test.ts` |
| K-32 | Learn suggests a course | without any course added, once a language that a public course teaches is practised or chosen in the welcome: Learn appears and names the course; gone if the language is hidden. Automated: `play-screen.test.ts`, `menu.test.ts` |
| K-33 | "Create an account" | in the login window: it reaches Bluesky's sign-up page, from which one comes back logged in; **stop there, an account is never created in a test**. Automated: `play-screen.test.ts` (the button, English and French) |

**Translating, judging, commenting** (ADR-0026, ADR-0027, ADR-0029). On a scratch database holding `flores200`, `leksis-interface`,
`uk-learning` and the two fixtures, **never on production, and never a language somebody is waiting to add himself**.
Records come from the three stand-in accounts, through the stand-in firehose. The API part of every row is
automated: `CONTRIBUTIONS_TEST_DB=leksis_contributions_test`, see `contributions.test.ts`.

| # | Covers | Fixture requirement |
|---|---|---|
| T-01 | Plugins and adding a language | what can be translated comes first; a language found by its name in another language; added in one tap |
| T-02 | Write | from the home, ten sentences from the keyboard, each stored once; Send leads to Judge on that sentence; the draft, the place and the settings are kept; "more languages" and its search. At 375x667 with the phone's keyboard open, the field and its buttons show; a right-to-left language; the changed words marked right under their letters. Automated but for the looks: `translate.test.ts` |
| T-03 | logged out, offline, session over | nothing written without a login, nothing lost nor sent twice; offline, Write goes on with the sentences fetched ahead; the texts go with the login asked for there (once a visit), and are only proposed to any other. Automated: `translate.test.ts`, `translations.test.ts` |
| T-04 | several versions by one person | each stays, beside the others, in Judge at once and after a reload; the older one shows at equal scores; "Remove", after a question, takes one out: its record, its segment, its links and its exercise are gone, the attempts stay. Automated: `contributions.test.ts`, `choosing.test.ts`, `translate.test.ts` |
| T-05 | votes in Judge | a second version waits at the same score, one vote for it shows it; a vote moves the score of that version only and nobody's level (`contributions.test.ts`), at once and without a jump when it arrives; changed, taken back; a vote in its former shape (`preferred`, `over`) still counts, and is replaced by the next one |
| T-06 | "More", in Judge | neighbours, history, other languages, correcting the original (it opens in Write) |
| T-07 | the owner | closes and opens; nobody else can; their version is an option like the others |
| T-08 | comments | seen by all, deleted by their author, hidden by the owner of the corpus |
| T-09 | the table | the four filters, for a visitor too, at 375 px; a sentence with a text opens in Judge, one without in Write |
| T-10 | correcting after an exercise | "The sentence is wrong" and "The translation is wrong" open that text in Write, what was read beside it first; sending the correction also votes against the text shown, unless it is one's own: Judge then asks whether to remove the former one, and keeps both without an answer; "← … exercise", in Judge too, and Play lead back to the end of the exercise as it was, scroll included, after a reload and a login too; the next exercise forgets it. The field holds the text that was shown, even when one's own correction no longer is. Automated: `translate.test.ts` |
| T-11 | the interface | a text shows without a release, English included, over the bundled one; one that loses `{{count}}` is refused |
| T-12 | hostile records | malformed, oversized, forged or too many: refused, and the next ones still arrive |
| T-13 | imports on contributions | the deploy's sequence, twice, with contributions between and during: none lost, played gaps keep their rating |
| T-14 | the database restarts | while people write: no text lost; an API started without it keeps its place in the firehose |
| T-15 | scores | a vote weighs by the level settled when it arrived, 1 otherwise, and never changes afterwards; below 0 a text comes last, is still shown when it is the best, and is not played; a replay in any order gives the same scores (`consensus.test.ts`, `contributions.test.ts`) |
| T-16 | whose level | logging in attaches the session to the account, without a question; a session that leaves an account for another one has its levels weigh 1 until confirmed (`ROUNDS_TEST_DB`); a closed account's sessions are nobody's. What a vote weighs is told to its author only. Automated: `practice.test.ts`, `account.test.ts`, `contributions.test.ts` |
| T-17 | what there is to do | a complete corpus is all to judge; one judged or written by the account does not come back until somebody else writes another version; Write gives sentences to say better once none is missing. `/corpora/work`, `/corpora/judge` (one in five from anywhere, then the kinds 8:4:2:1, `judge.test.ts`), `/corpora/write` and `/corpora/written`; a large corpus is never rated whole, and 3,000 calls an hour per address (`judge.test.ts`) |
| T-18 | the home of Translate | languages with their levels, "Any" first, what is left per corpus, a corpus with a `priority` before the others and marked "First" while something is left in it, its sentences given first by "Any"; the settings panel on the right closed by the cross, Escape or a tap beside, and remembered; the plus. At 375x667 and on a computer, in English and French, with long corpus and language names; the three entries of the top switch fit. Automated but for the looks: `translate.test.ts` |
| T-19 | the page Judge | best first, below 0 last; thumbs with a name and a pressed state, filled when pressed; "yours"; "Write a better one"; which of the two buttons is filled, also after Send and from Play; offline, logged out, refused, closed, nothing left. At 375x667 and on a computer, light and dark, with a long version and a right-to-left language. Automated but for the looks: `translate.test.ts`, `choosing.test.ts` |
| T-20 | the page Yours | the sentence in a language that helps, the text, its score, "the one shown", or "another one is shown"; a text just sent stays in the list; a tap opens it in Judge. Same sizes and themes. Automated but for the looks: `translate.test.ts` |
| T-21 | the original sentences | on the interface's page, English and French each have "Judge" while something waits there, "Translate" while something is missing; the same four lists; an original opens in Judge, "Write a better one" asks nothing of the meaning; its translations stay verified, whichever version is shown; a text changed in the files sends them back to verify; the history says what it was written from. Automated: `contributions.test.ts` (with `CONTRIBUTIONS_TEST_DB`), `plugins-page.test.ts`, `translate.test.ts` |

**Verified 2026-12-20** (night item 8): every row passed in the browser against a local API,
except C-10 and C-12, checked with curl and the importer.
**Verified 2026-12-21** (v0.32.0 gate, first field report): every row passed against a local
API, C-01 to C-11 and C-14 in the browser, C-12 with the importer, C-13 against `ci.yml` and the
Dockerfile, C-15 with curl.
**Verified 2026-12-21** (v0.33.0 gate, random gaps): rows rerun against a local API after the gap
rules and the selection changed; see the CHANGELOG section "Learning, random gaps".
**Verified 2026-12-22** (v0.34.0 gate): every row passed against a local API, logged out: C-01 to
C-11, C-14 and C-16 to C-19 in the browser, C-12 with the importer, C-13 against `ci.yml` and the
built api image, C-15 and C-20 with a script on the API. The `itemExclusions` document of C-14 was
not read in the database: the exclusion was seen from the API (`excluded`, rating null, refused, and
never drawn).

**Verified 2026-12-23** (v0.35.0 gate): C and K rows against the built images on a scratch database holding
v0.34.0's data, logged out in the browser, except C-12, C-15, C-20 and K-12 with scripts. K-06 to K-09 with
the stand-in PDS and the dev web app, not a real account. Not run in the browser: C-21 (automated), K-06's
refusal (automated), and playing on a real phone, in Safari or in Firefox.

**Verified 2026-12-23** (v0.36.0 gate): against the built images, on a scratch database that held v0.35.0's
data. T-01 to T-11 in the browser or with scripts, signed in as the stand-in accounts on the dev web app;
T-12 automated; T-13 and T-14 with scripts. Of T-03, only the login prompt, the kept text and giving the
login up were seen in the browser, the rest is automated. C-01, C-03, C-04, C-06 to C-09, C-11 to C-15, C-18,
C-20, C-22, C-24, K-02, K-05, K-10 to K-12 run again. **Not run again for this gate**: C-16, C-17's screen,
C-19, C-23's offer of another language, K-01's removal, K-03, K-04's order, K-06, K-07, K-09; C-02, C-05,
C-10, C-21 and K-08 seen in part only. No real account, no real phone, no Safari, no Firefox.

**Verified 2026-12-23** (v0.37.0, **after its release**, by Alan's decision): against the local API, the dev web app and the
stand-in accounts, logged out and in, English and French, 375 px and computer size. Every C, K and T row passed in the
browser or with scripts, except the following. **Not run**: K-12, T-13, T-14 (each needs a second database, the last two also
the built images). **Automated only**: C-21, T-12, C-14's exclusion by two learners, the 403 of C-04. **In part**: C-26 (no
phone's keyboard), C-25 (no keyboard open), C-06 (at 375 px the list was not searched by typing), K-10 (the network failure was
simulated in the page), T-01 (on `lxc-learning`, not FLORES), T-11 (the refusal only). Two faults found and fixed after the
release: see the CHANGELOG section "Fixes from the logged-in check". No real account, no real phone, no Safari, no Firefox.

**Verified 2026-12-24** (v0.39.0 gate): against the local API, logged out, in French, at 375 px and computer size: C-07 to C-10, C-04,
C-11 (two pages), the reasons of C-14 (listed, none sent), K-05, and the page of the Tamil course, in the browser; C-12 and C-13 with the importer
and `ci.yml`; a language's `keyboards` through the stand-in PDS (indexed, a malformed one refused). Automated: C-14, C-15, C-20, C-21, K-08,
K-09, T-01 to T-12's API part. **Not run: the dictionary fixtures (§3.1 to 3.5)**, the PDS answering 403 to this network, and the other rows.

**Verified 2026-12-24** (v0.41.0 gate): on a scratch database, in the browser pane, with the stand-in accounts, then logged out
against the local API; step by step in `docs/plan/night/BROWSER-CHECKS-translate.md`. Passed in the browser: C-07, C-08, C-11 (three pages),
C-14 (the list, and its two corrections), C-20, C-28 (phone size), K-15, K-18, K-19, K-20, T-02, T-03, T-05 to T-10, T-16, T-18 to T-20. Five small faults found and fixed.
**Not run**: a real phone or its keyboard (C-26, T-02), VoiceOver (C-28, T-19), Safari, Firefox, the dictionary fixtures (§3.1 to 3.5), T-13, T-14, K-12, and
the rows not named here.

**Verified 2026-12-25** (v0.42.0 gate): K-21 with a planted session, against production's API, logged out then in with it; K-22 against the
built web image; K-23, C-01, C-02, K-01 (the page only), K-13 (375 px and 1400 px, logged in) and T-18's home with a stand-in account on the local API, in French, dark theme,
the plugin's page in the light one too;
three rounds of Play; the interface corpus imported twice, the second time writing nothing (C-12). **Not run**: a real phone (K-21, K-22),
Safari, Firefox, the dictionary fixtures (§3.1 to 3.5, no code of theirs changed), and the rows not named here.

**Verified 2026-12-25** (A6, B and H of `docs/plan/2026-12-25-public-by-default.md`, not a release gate): with the stand-in accounts and logged out, K-21 at phone size,
K-22 three times, once with a second tab, K-23 in French at 375 px, K-24 in French at 375 px and in English on a computer, K-19 with an empty list. Automated only: K-06, K-20, K-24 without a course. **Not run**:
the other rows, a real account, a real phone, Safari, Firefox.

**Verified 2026-12-25** (v0.44.0 gate): K-25 and K-26 at phone size with a stand-in account, in English, light and dark, the next day simulated by moving the page's
clock. **Not run**: the other rows by hand, a real account, a real phone, Safari, Firefox.

**Verified 2026-12-25** (v0.45.0 gate): in the browser pane at phone size, with a stand-in account: C-08 (tried and wrong, then right with the
translation: +7, half the points) and the Relevance page of C-11 in English. Automated: C-08 with a skip, C-29, T-10's vote against, C-11 in French.
**Not run**: a gap leaving after six rounds seen in the page, a real phone, Safari, Firefox, and the rows not named here.

**Verified 2026-12-25** (v0.46.0 gate): T-18's "First" card and the sentence "Any" gives, in the browser at phone size, with the starter pack imported
locally. The order itself is automated (`judge.test.ts`, `contributions.test.ts` with its database).

**Verified 2026-12-25** (v0.47.0 gate): K-21 in the browser at phone size, in English, on the local database; the rest automated.

**Verified 2026-12-26** (v0.51.0 gate): K-21 (activity), K-31, C-28 (a new keyboard starts empty) and T-21 in the browser with the stand-in accounts, on a copy of the
local database, computer and 375 px, English and French; the web and API tests and the eight database suites. **Not run**: a real phone, the dictionary fixtures.

**Verified 2026-12-28** (v0.59.0 gate): C-42 to C-44, K-03, K-04, K-13, K-32 and K-33 (up to Bluesky's page) in the browser with the stand-in accounts and logged out, on the local
database, at 375 px and 1280 px, English and French, light and dark, both looks; the web and API tests, the nine database suites, and an independent review whose findings were fixed and
tested. **Not run**: a real phone (the icon on a home screen), Safari, Firefox, the dictionary fixtures (none of their code changed).

**C-14 uses the fixture up.** Each run where two learners report a gap of the same sentence removes one of the ten qtp
sentences from play in the local database, for good. Play it once per gate; when few are left, the
qtp documents of `exercises`, `itemExclusions` and `attempts` must be cleared by hand.

**Clearing translations of the fixture by hand** takes more than its `contributions` and `sentenceVersions`: the rows of
`editions` keep `contributed: true`, and the next proposal then replaces the corpus's text at once, as if it were the first
one. Remove that mark, restore `segments` and `translations`, then import the corpus again.

---

## 4. Publishing rules

0. **Run it with the script**, `scripts/publish-fixtures.ts` (§2.3). The rules
   below are what it implements; they are here so the next person can tell
   whether it still implements them, not so anyone publishes by hand.
1. **Its own account — not yet true, and recorded as a deviation.** The rule is
   a dedicated PDS account, so a full reset never touches an ingestion bot's
   records and every fixture is attributable by DID. **As built (2026-08-16) the
   set is published from `testaccount.leksis.eu`**, the dev-session account: no
   fixture bot existed, and an agent may not create PDS accounts. Two
   consequences to live with until one exists. A human's own test entries share
   the repo, which is why the sweep in rule 5 is scoped to the `lxt-` handle
   rather than to the collection. And every fixture is attributable to the same
   DID a human authors from, so "who wrote this" cannot be read off the record —
   the handle and the manifest are the only identification. Creating
   `testbot.leksis.eu` and re-running the publisher is all it would take to fix.
2. **Language records first**, then sources, then entries, **then paradigms** —
   same reason as any
   import: tags published before the declarations naming them render verbatim until the
   language catches up, which would make half the fixtures temporarily wrong,
   and an example published before its source cites a number that resolves to
   nothing. Note the second case is *not* an error — a citation to an
   undescribed number is valid and is S-02's whole subject — but a fixture that
   is meant to show a resolved citation should not spend its first minutes
   showing an unresolved one. Paradigms go **last** for a reason of their own:
   the expansion job's cheap path is "the entries this selector reaches now", so
   publishing rules after their entries exercises it instead of the sweep that
   catches up later.
3. **Publish in a deliberate order and record it.** The language dashboard's
   activity feed is ordered by index time; a run that publishes everything at
   once makes the feed a single burst. If a fixture needs to test the feed,
   publish it last and note that in `expect`.
4. **Every `qtl` version must actually index** — since ADR-0015 an incoherent
   grammar is refused, so a run that publishes one leaves `qtl` silently on its
   previous version. There is no `grammarIssues` field to check any more: confirm
   `GET /languages/qtl/currentRecord` returns the `cid` you just wrote (and watch
   the ingest log, which names the offending rows when it refuses). Treat a stale
   `cid` as a failed run.
5. **A re-run replaces, it never doubles.** An entry's record key is a TID and
   cannot be derived from its handle, so the publisher sweeps the previous run's
   entries before writing new ones — **scoped to records carrying an `lxt-`
   handle** (see rule 1), never the whole collection. Languages, sources and
   paradigms need no sweep: their keys are derived (the tag, the OCLC number, the
   selector hash), so republishing overwrites in place. Note this means a normal
   publish is safe to run twice; it is `--teardown` that ends a run, not a
   republish. And a fixture language's *history* accumulates whatever you do,
   which is exactly why `qto` carries the deliberate breakage and `qtl` never
   does.
7. **Never `subject`-reference a record outside the fixture set**, and never
   publish a fixture entry under a real `languageID`. A `subject` pointing at a
   real entry would make the fixture a proposed edit to real content.
8. **Regenerate `manifest.json` at the end of every run**, from the live API.
   A stale manifest is worse than none: it sends an agent to a 404 and the
   agent reports a regression that does not exist.

---

## 5. How a browsing agent uses the set

The protocol, in order — put this in the test session's prompt, not in the
agent's guesswork:

0. **Decide which AppView the run reads back from, and say so.** The publisher
   writes to the **real PDS** either way — that is what makes a fixture travel
   the whole path — but it reads the index back through `LEKSIS_API`, which
   defaults to production. **A run verifying a release that changes a lexicon
   must point at a local AppView** (`LEKSIS_API=http://127.0.0.1:8080
   LEKSIS_SITE=http://127.0.0.1:5173`, with the `api` and `web-local-api`
   preview servers up), because production is still on the *previous* release
   and cannot index the new shapes — the run would fail on its first
   `waitForLanguage` and prove nothing. Verified on ADR-0019's slice 6: the live
   AppView indexed the languages and entries and **refused all seven
   paradigms**, whose v2 shape its lexicon did not know. That refusal is worth
   *watching for* — it is the cleanest evidence a change really is breaking —
   but it is not the pass. Tear down as usual afterwards, and confirm the
   teardown in **both** indexes.

1. **Publish the set, then read the manifest it writes.** The set is ephemeral,
   so at rest there is nothing to open and `scripts/fixtures/manifest.json`
   carries `tornDownAt` with empty arrays. Run
   `npx tsx scripts/publish-fixtures.ts`; it validates, publishes, sweeps and
   writes the manifest with this run's `entryKey`s — which are minted fresh
   every time and cannot be predicted. (`--manifest` rebuilds it without
   publishing, for a run already in progress; it reads the *repo* rather than
   search, because a withdrawn entry is absent from search by design.)
2. **Open the specific page** the test needs — `/entry/<entryKey>` or
   `/language/<tag>` — never a blind search, and never "the first result".
3. **Assert against `expect`**, not against a screenshot from a previous
   session.
4. **Fixtures are live records that anybody may overwrite** (records prove
   authorship, not ownership). If a page contradicts the manifest, re-read the
   record from the PDS before concluding the app regressed — someone may have
   published a newer version of that entry, which is itself legal behaviour.
5. **Editing a fixture mid-run invalidates the rest of the run.** The set is
   torn down afterwards, so a stray edit no longer haunts *later* sessions — but
   it does desynchronise the manifest you are still asserting against. If a test
   needs to write, write a **new** record and let rule 6 remove it; if you must
   overwrite a fixture, regenerate the manifest (`--manifest`) before trusting
   another `expect` line.
6. **Tear the set down when the test ends. Always.** `--teardown` removes every
   record inside the quarantine — the declared set included — and blanks the
   manifest. This is a **habit, not a judgement call**: the set is ephemeral by
   design (see "What the fixture set is"), and anything left standing sits in the
   *production* index as a fake dictionary that real users can search.
   `--sweep` is the narrower form, sparing what the set declares, and a full
   publish runs it automatically so a run's own leftovers never survive it.
   - **Confirm it landed**, the same way a publish is confirmed: `GET
     /entries?q=lxt-` returns `{"entries":[]}` and
     `GET /languages/qtl/paradigms` returns none. Deletions travel the firehose
     like anything else and take a few seconds.
   - **The languages go too, since ADR-0018** (2026-08-18). This bullet used to
     read "the languages do not go" — `eu.leksis.language` versions archived
     rather than un-publishing, so `qtl`/`qtm`/`qto` stayed on `GET /languages`
     and in the picker permanently, whatever you deleted. They no longer do:
     deleting the last version of a language record removes it from the index,
     and a teardown now empties the quarantine completely. **Confirm it**, the
     same way as the rest — `GET /languages` must carry no `qt*` tag. Verified
     end to end on 2026-08-18; before that run, three fixture languages had been
     sitting in the production language list since the set was first published,
     each pointing at a record that no longer existed.
   - **The boundary is the quarantine, not the account.** Only `qtl`/`qtm`/`qto`
     records and 16-digit sources are touched, because this account is also the
     one a human logs the dev build in as — their `br` work is never in scope.
   - **It still cannot un-publish one *version* of a language.** Deleting the
     record takes the whole language with it; there is no operation that removes
     a single bad version and leaves the language standing. Think before
     publishing a language version; do not rely on this to undo one.
   - `--sweep-dry` lists what would go, and both print the number of records
     scanned, so "nothing left behind" cannot be confused with "scanned nothing".

---

## 6. Extending the set when a new lexicon ships

Layer 5 brings `eu.leksis.paradigm`; loop 5 brings translations; later loops
bring sentences, corpora, ballots and the UI's own interface translations.
Each of them gets fixtures under the same four rules — **quarantined tag,
on-record handle, on-record purpose, manifest row** — plus one thing to decide
deliberately:

**Does the new record type have a searchable field?** The handle trick works
because entry orthographies are indexed. A record type the AppView indexes
differently (or not at all) has no equivalent, and for it **the manifest is the
only index** — so it must be regenerated from whatever endpoint does serve it,
and the fixture's on-record purpose text matters more, not less.

**Layer 5 answered it first, and the answer was no** (2026-08-16).
`eu.leksis.paradigm` has nothing searchable: the AppView serves pointers, and a
paradigm has no orthography a handle could ride on. So its fixtures are addressed
by `GET /languages/:tag/paradigms` plus the manifest, their handles (`lxp-NN`)
live in `notes`, and the manifest carries the `paradigmKey` — which, being
derived from the selector, is at least *predictable* where an `entryKey` is not.
Expect that shape for every lexicon after this one: entries are the exception,
not the rule.

Add the new rows to the coverage matrix in §3 in the same loop that ships the
layer. A shipped feature with no fixture row is the failure mode this whole
skill exists to prevent.

---

## 7. Pending UI verification — the debt this set cannot pay

Every fixture above is a **record**, so it proves what a *reader* sees. It proves
nothing about the **authoring surfaces**, because those need a repository to
write to. A fixture cannot log in.

> **The reader half no longer needs a session at all (ADR-0017, 2026-08-17).**
> This section used to open "`App.tsx` sends a logged-out visitor to `/`, so the
> grammar editor and the entry editor are unreachable without one" — the routing
> half of that is now false. Every fixture page (`/entry/<key>`,
> `/language/<tag>`, `/source/<oclc>`) is **public**, so a browsing agent can
> assert every record-level row above without logging in, and a run against a
> stale or missing dev session can no longer be mistaken for a regression. What
> still needs the session is what always did: publishing. Note also that the
> scripted dev session logs in on *every* load, so to check a reader-facing
> fixture as a stranger sees it, open it with **`?anon=1`** (sticky; `?anon=0`
> undoes it).

So the list below is verification **debt**, not a test plan for this bot. It is
recorded here because this is where "what a later browsing session must do"
lives, and because an unverified authoring flow is exactly the thing that ships
broken and is noticed months later by a contributor.

**What is needed first:** a test account (its own PDS account, like the fixture
bot's, but for *driving the UI* rather than publishing from a script), and a
session an agent can restore.

**The test account now exists.** Handle `testaccount.leksis.eu`, password
`testaccount.leksis.eu`. It is a real PDS account created for exactly this
purpose — logging into the web app and driving the authoring surfaces (grammar
editor, entry editor) that a fixture record can never reach. The password is
not a secret worth guarding: access to the PDS is IP-gated at the Caddy layer,
so the account is unreachable from outside the VPS's allowed sources regardless
of the password. Use it to work through §7.1/§7.2 below; do not create a second
test account without reason to.

> **The session wall is SOLVED (2026-08-14).** An agent still must never type
> the password into a form, but it no longer needs to: the **dev-only scripted
> session** (`apps/web/src/auth/dev-session.ts` + the `VITE_DEV_*` vars in
> `apps/web/.env.local`) logs the dev build in as this account automatically on
> load. See the `verify` skill's *session wall* section and CLAUDE.md for the
> mechanics. §7.1/§7.2 below are therefore workable by an agent.

~~**One caveat that will otherwise waste a session.** Local OAuth builds its
client id from `window.location`, so a deep link on a cold load throws and the
login form never works.~~ **Obsolete** — `resolveClientId` passes the origin now,
and a cold load straight to `/entry/<key>` restores the session normally.
Verified again 2026-08-16.

**One caveat that will.** The page's side data — the language record, the
paradigm records, the labels — is fetched after the first paint, and each hop
goes out to a PDS. A screenshot or `get_page_text` taken immediately after
`navigate` will show the **degraded** state (verbatim tags, a flat list, no
generated forms) and read exactly like a regression. Wait, or read the page
twice, before concluding anything is broken.

### 7.1 Grammar editor — the Categories tab (ADR-0019, corrected by ADR-0020)

**This section replaced the Layout tab's rows.** The merge removed the Axes and
Layout tabs entirely — an axis is declared on its category, a table's shape lives
in the paradigm record — so U-01…U-15 named controls that no longer exist and
have been retired rather than carried. What survives is U-16, which is about the
defect footer and not about layout, and the rows below, which are the merged
declaration's own.

| # | Flow | What must be true |
|---|---|---|
| U-01 | three tabs, not five | Primitives / Categories / Paradigms, and nothing between the last two. A path is derived from the level, so a stale deep link into an axis or a layout level must land somewhere sane rather than blank |
| U-02 | the walk goes as deep as the declarations do | from a bound part of speech, each inherent feature opens an enumeration of its bound values, and each of those opens **another category's editor** — no naming step in between, which is what the merge removed. A language that has declared nothing still offers its parts of speech |
| U-03 | declaring what defines a headword | the feature chips offer bound names that are **not** lexicographic and not already declared here; adding one opens an enumeration of its bound values, each leading to a category of its own |
| U-04 | Bind replaces Publish | on any form level the footer offers **Bind** and no Publish, disabled until the row is complete; binding returns to the level and the footer offers Publish again. No form carries a second Bind of its own (ADR-0020) |
| U-05 | the whole line of descent | the sidebar of a deep category alternates feature and value all the way down (`ak. / Number= / Sing / Gender= / Masc / Subgender= / Unstable`), every rung navigates, and clicking a parent keeps the rungs above it (ADR-0020) |
| U-06 | a **minted** value in a category | a category built on `Number=Sgv` (scheme `qtl`) round-trips: the chip finds its label, and the row is reachable from the enumeration under its feature |
| U-07 | editing keeps one row per category | renaming a category rewrites the existing row in place rather than appending a second one — the defect `duplicate` exists precisely because appending is the easy bug |
| U-08 | counting the subtree | a branch prints how many categories are declared **below** it at any depth, not how many of its direct children are named — and that count is what blocks withdrawing the declaration they stand on (ADR-0020) |
| U-09 | the count and sample chips | every category row carries its usage count from `GET /languages/:tag/labels`, joined by canonical row key; a non-zero row also carries a random entry's orthography linking to `/entry/<key>`, and a reroll beside it that changes the target. A zero row shows the count and no link, and the hint says counts describe the **saved** grammar, not the draft |
| U-10 | the no-orphan guard | unbinding a value a category is built on is refused at publish, naming the category row |
| U-11 | publishing | the rewritten record round-trips: reopen the dialog and every category is as authored, and the version is **indexed** (it appears in the dashboard's activity feed — a refused one never would) |
| U-12 | mobile | the whole tab at 375px, the dialog filling the screen's height |
| U-13 | alphabetical lists | every list in the dialog — values, features, abbreviations, categories — reads alphabetically, whatever order the record was written in |
| U-14 | an older record loads | open the dialog on a language declared before ADR-0019 or ADR-0020: the draft is the forward map, the footer says publishing rewrites the record, and Publish is enabled with nothing touched |
| U-16 | the defect list (ADR-0015) | open the dialog on **`qto`**, whose live record is the defective rewrite: Publish is disabled and the footer lists **every** kind L-30…L-41 with its own copy — not only the ones this edit would introduce. The *repair* half is still owed — bind the missing atoms and feature names, declare the grounding inherence, remove the duplicate row — and confirm the publish then succeeds and indexes. Do it in a session that can afford to leave `qto` repaired, since publishing a coherent `qto` retires the fixture until the defective rewrite is republished |


### 7.2 Grammar editor — layer 4's sibling, the Inflection classes section

| # | Flow | What must be true |
|---|---|---|
| U-20 | the third root section | Inflection classes sits beside Parts of speech and Features, counting what is declared |
| U-21 | no suggestions | declaring a class makes **no request** to universaldependencies.org — check the network panel, not just the absence of a list |
| U-22 | minting is pre-ticked | a new class, and every value of a minted feature, opens with the mint box already checked and asking for a reference |
| U-23 | the breadcrumb | a class's trail reads Grammar › Inflection classes › … , and a UD feature's still reads … › Features › … |
| U-24 | nothing is hidden | the class also appears under Features, and unbinding it returns to the classes level |

### 7.3 Carried forward from earlier layers

ADR-0008's action item 4 — a full browser pass on the Axes tab — is **moot**:
ADR-0019 removed that tab, and what it declared is now §7.1's business. What
remains of it, and is still owed, is the other half: an entry authored through
the narrowing with a form tag on it, seen in both viewers. Do it in the same
session as §7.1 — the same login, the same fixture language.

### 7.4 The semantic network's reader UI — loop 5 slice 4 (unverified, shipped)

Built, typechecked and linted. **Half of it has now been driven in a browser**
(2026-08-05, local, against the `verify-network.ts --seed` fixtures, with a
human logging in by hand — see the `verify` skill's *session wall* and *the CORS
wall* for the two blockers that made this cost a session). The rows below are
marked accordingly; **only the ✅ ones may be skipped in production**, and even
those are worth a glance since they were proven against synthetic fixtures.

**Why the entry-page rows could not be done locally, and what to do about it.**
The `--seed` fixtures are written straight into ArangoDB under a fabricated
author (`did:plc:verifybot`), so `resolvePds` 404s and the entry page never
leaves its error state — `EntryPage` requires the record to resolve before it
renders anything, relations included. Local fixtures can therefore verify the
**search** surface (which needs no record) but *never* the **entry** surface.
That is the strongest argument for publishing real relation fixtures: it is not
a nicety, it is the only way U-38…U-42 can ever be checked.

**This set cannot assert these rows yet.** The fixture languages carry **no
`eu.leksis.relation` records at all** — §6's "loop 5 brings translations" is
still owed — so a production pass needs relation fixtures published first. The
minimum that exercises the table below: a **via-chain** (three entries in three
languages, two sense-targeted equivalences), one **coarse** assertion
(`place: []` against a polysemous entry), one **antonym**, one **unknown kind**,
one **stale** (restructure one pinned entry afterwards) and one **unresolved
side**. Publish those before working the table, or the pass has nothing to look
at.

| # | Flow | What must be true |
|---|---|---|
| # | Flow | What must be true | |
|---|---|---|---|
| U-30 | the target selector | a second language selector sits beside the scope one; left empty, search behaves exactly as it does today | ✅ |
| U-31 | the URL is the mode | `/?q=&l=&t=` round-trips — reload and back/forward restore term, scope **and** target; clearing the target returns to `/?q=&l=` | ✅ |
| U-32 | **the gwerzenn test, in a browser** | the via-chain's source, with the far language as target, shows the far word — and never the intermediate's *other* senses' translations | ✅ |
| U-33 | provenance is per **sense** | where two senses of one target were reached differently, each shows its own badge; there is **never** one badge for the whole word | ✅ |
| U-34 | partial coverage | a source sense with no equivalent renders as an **empty group**, not omitted — this is the whole point of grouping by source sense | ✅ |
| U-35 | coarse disclosure | "all senses" appears both on a coarse **arrival** and on a hop the chain coarsely **departed** — the second is the one an earlier build got wrong | ✅ |
| U-36 | a target with no source | scope "any language" + a target shows the hint and fires **no request** (check the network panel, not just the absence of results) | ✅ |
| U-37 | same-language target | source == target is a **synonym search** with real results and a synonym heading, never an empty answer | ✅ |
| U-38 | entry page, per sense | a sense's relations render under **that** definition; whole-entry relations render on the header instead | |
| U-39 | an unknown kind | renders verbatim on the entry page, and is **absent** from translation results | |
| U-40 | an unresolved side | the record's own spelling shows as **plain text, never a link** — following one would 404 | |
| U-41 | the repair strip | parked relations list with their state (restructured / not indexed / too broad), below the definitions | |
| U-42 | the untouched path | an entry with no relations renders exactly as it did before this slice | |
| U-43 | mobile | the results and the entry page's relations at 375px. **Not dark mode** — `[data-theme="dark"]` is still commented out in `index.css`, so `light` is the only theme; add this back when a second one ships | search ✅ |

**When the account exists, work through these and delete what passes.** A row
left here after it has been checked is worse than no list, for the reason a stale
manifest is: it sends the next session to re-do work that is already done.

### 7.5 The paradigm table editor — ADR-0019 (verified 2026-08-21)

**This section replaced the rule editor's rows.** The v1 editor listed rules
under a *layout* category and locked a single selector; v2 walks the language's
own categories to pick selectors and edits a grid. U-60…U-69 named that older
surface and are retired; the rows below were driven end to end against a
quarantined fixture on the session the editor was built, and are kept because
they are where a *regression* would show up.

| # | Flow | What must be true | |
|---|---|---|---|
| U-60 | the third tab | Paradigms is the last tab and lands on a list of the language's published paradigms, each naming every category it serves, beside a *Declare a paradigm* door | ✅ |
| U-61 | the selector walk | selectors are picked with the **entry editor's own** narrowing (`categoryRoots` / `categoryRefinements`), so the bundles offered are exactly the ones an entry can be created with — a bare part of speech included — and the axis step reads *Cited as (‹axis label›)* | ✅ |
| U-62 | the identity guard | declaring a "new" paradigm whose categories already have one is refused, with a door onto the published record. The concurrency guard is skipped while creating, so this is the one rewrite that would otherwise have nothing behind it | ✅ |
| U-63 | the grid is edited as the rectangle it draws | rows and columns insert and remove **at a position**; the record's own rows (where a spanned cell is written once and the positions it covers are omitted) are converted in and out, and the round trip is exact | ✅ |
| U-64 | two invariants make `ragged-table` unreachable | the grid always tiles its rectangle and **every row keeps a cell of its own**, so `mergeDown`, `removeColumn` and `insertRow` decline rather than produce a row that serialises to `[]` | ✅ |
| U-65 | the cell inspector | kind toggle (heading / form / filler), heading text, the address picker over **every bound grammatical feature** (not the category's axis — a conjugation cell is addressed by person, number, tense and mood at once), and the ordered rule rows: base, condition, both affix pairs, reorder, remove | ✅ |
| U-66 | merging | one column or one row at a time, absorbing **only filler**, plus unmerge — so no merge can quietly discard a heading somebody wrote or a cell's rules. *Merge right* is offered only where the neighbour is filler | ✅ |
| U-67 | the editor addresses the **published** grammar | never the grammar dialog's unsaved draft: a paradigm is a different record with its own publish button, so a cell address built from a value that exists only in a draft would be publishable and point at nothing | ✅ |
| U-68 | the preview's specimen is a real word | *Draw one* fills the lemma from slice 1's random-entry endpoint, keyed on the first selector — rules written against an invented lemma test the author's own spelling instead of the language's | ✅ |
| U-69 | defects block the publish | every `paradigmIssues` kind is listed in the footer with the offending cell's own address, and Publish is disabled | ✅ blank `requires` message, uncompilable `match` |
| U-70 | mobile | the whole tab and the editor at 375px, including the grid's horizontal scroll | |
| U-71 | publishing from the editor | a real rewrite round-trips: reopen and the tables are as authored, the cid guard refuses a stale one, and the version indexes. The list waits for the index only for a **new** paradigm — a rewrite keeps its identity, so its row is already on screen | ✅ |
| U-72 | the reader's third form state | a form the entry asserts **over** a generated one is marked and named in the legend. Only the containment case reaches it, and it is the case that matters: without it, a rule wrong for one word and a rule wrong for the language look identical | ✅ |

### 7.6 Counts, samples and the record link — ADR-0019 slice 1 (shipped)

Three small surfaces the merge arc carried alongside it. They are listed
separately because they are independent of the grammar model and would survive
another revision of it.

| # | Flow | What must be true |
|---|---|---|
| U-80 | the count chip | every POS, feature-value, category and annotation row in the grammar dialog carries `×N` from `GET /languages/:tag/labels`, joined by canonical row key. **A row at zero carries nothing** — deliberate, and the opposite of the dashboard's shelf, which prints `×0` because there every row is a declaration and here most rows of a young dictionary would be |
| U-81 | the sample link | pressing the row's ↻ draws a random entry using that tag and links it by its orthography, in a **new tab** (the dialog holds an unpublished draft, so following a link in place would throw the contributor's work away). It is fetched **on demand**, never eagerly: a values level can run to hundreds of rows |
| U-82 | the reroll | the control beside it re-calls `GET /languages/:tag/labels/random?row=<canonical row key>` — the key is a **query parameter**, not a path segment, because it carries `=`, `\|` and, on a layered feature name, brackets — and changes the target on a row with more than one member. A row with exactly one member legitimately re-draws the same entry, and a row with none 404s |
| U-83 | counts describe the **saved** grammar | the hint says so, and editing a draft does not move a count |
| U-84 | the language-record link | the dashboard footer links to `https://atproto.at/uri/<the raw at:// URI>` of the **currently accepted** version, under the `language.viewRecord` key, in every locale |


## Canonical sources

- **`leksis-ingest`** skill — lexicon shapes, tagging model, PDS mechanics,
  ingest validation. This skill assumes all of it.
- `apps/api/src/entries.ts` — the search endpoint's prefix rule, its 50-result
  cap, and the empty-query behaviour the size budget depends on
- `apps/api/src/firehose/ingest-entry.ts` — `entryKey` minting (why the
  manifest is read back, not predicted)
- `packages/types/src/grammar.ts` — `GrammarIssue` kinds, for §3.2
- `packages/types/src/dashboard.ts`, `label.ts` — what the dashboard and labels
  endpoints serve, i.e. what a fixture is asserted against
- `docs/design/grammatical-tagging.md` + `docs/adr/0006-*`, `0007-*`, `0010-*`,
  **`0019-*`** (the category–axis merge, which superseded `0008-*`'s axes and
  `0009-*`'s layout) and **`0020-*`** (which removed the merged category's own
  axis) — the features the matrix must cover
- `docs/design/paradigm-rules.md` + `docs/adr/0016-*` — layer 5, reshaped by
  `docs/design/category-axis-merge.md` + ADR-0019, which §3.5 covers
- `packages/types/src/paradigm.ts` — `generateForms`, `mergeParadigms`,
  `paradigmIssues`, `paradigmRkey`, `paradigmGrid`, `resolveParadigmTables`:
  what a paradigm fixture is asserted against
- `scripts/fixtures/` — the fixture content, the validator gate and the manifest
- `packages/types/src/grammar.ts` — `headwordKeys`, `placeForms`, `coordTag`,
  `migrateGrammar`: which bundle a paradigm's selector is compared with, where a
  form lands, and how a record written under an older shape is read
- `apps/web/src/components/GrammarBindingDialog.tsx` — the authoring surfaces
  §7 owes a pass to
