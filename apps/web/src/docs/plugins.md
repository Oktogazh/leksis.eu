# Plugins: building, loading, selling

A **plugin** is what the store lists. It holds one or more [corpora](/docs/corpus-format)
today and, later, media (recordings, pictures) and lessons. You browse plugins in the
[store](/store), open one to see its corpora, and open a corpus to read it language by
language.

## Building a plugin

A plugin is declared inside the manifest of each of its corpora, in the `plugin` block:

```json
"plugin": {
  "id": "breton-first-steps",
  "title": "Breton, first steps",
  "summary": "Short everyday sentences, with French hints.",
  "visibility": "public",
  "price": null
}
```

To build one:

1. Gather your sentences and decide on a **source language**: the language the others are
   translated from. Give every sentence a number, its address.
2. Write one `.jsonl` file per language, one line per address, as described in
   [the corpus format](/docs/corpus-format). Mark sentences nobody has checked yet with
   `"state": "to-verify"`. If you know how hard a sentence is, give it a `difficulty` on the
   [rating](/docs/rating) scale (200 is a new learner's level).
3. Write `manifest.json` with the corpus's citation and version, its licence if it has one, and the
   `plugin` block above. Several corpora can belong to the same plugin: give them the same `plugin.id`.

Check the licence of every sentence you did not write yourself: a corpus is shown to everyone
who plays.

## Loading a plugin

For now a plugin is loaded with a command, run from `apps/api` against the Leksis database.
Always start with a dry run: it validates the whole directory and says what would be written,
without connecting to the database.

```bash
npm run import-corpus -- corpora/breton-first-steps --uploader your.handle --dry-run
npm run import-corpus -- corpora/breton-first-steps --uploader your.handle
```

- **Who may load.** The `--uploader` is resolved from handle to DID and back, both ways
  checked, and must be on the allow-list (the `CORPUS_UPLOADERS` setting). For now that is
  Alan's account and the accounts hosted on Leksis's own server, `pds.leksis.eu`. Anyone else
  is refused, and resolution fails closed.
- **Certification.** Everything an allowed account loads is **certified**: normal play draws
  from it. Certification is what lets a corpus rate learners.
- **Patches.** To correct or extend a corpus, change its files, bump `version`, and import
  again. New addresses and new languages are added; a changed sentence becomes a new segment
  and the old one is archived, never deleted. Sentences already played keep their history. A new
  `difficulty` applies to the gaps nobody has played yet.
- **Large upstream corpora** such as FLORES-200 are not copied into the repository: their
  manifest names an `upstream` archive and an adapter that reads it, checked by its sha256.

An interface where anyone can add their own sentences will come later; it will apply the same
format, the same validation and the same allow-list.

## Public and private plugins

Play is chosen by language, never by plugin: normal play draws from every certified corpus
that has the language you study. ("Play" on a plugin's page opens Learn, in the plugin's own
language when it is a small learning corpus.)

A plugin is **public** by default: anyone can also browse its corpora address by address.

A plugin may be **private**. It still appears in the store with its title, summary and price,
but its corpora cannot be browsed. Its sentences are still served to everyone, **at random,
inside normal play**, like any other certified sentence. The rule is:
*what evaluates stays accessible, what teaches may be private*. Sentences measure levels and
calibrate exercises, so they serve every learner; the lessons and media a teacher writes
around them are theirs.

## Selling a plugin (later)

Selling is **not built yet**. What exists today:

- a plugin may carry a `price`, which the store shows and lets you filter on; it is display
  only, and nothing can be bought;
- a plugin may be `private`, with the behaviour above.

What is planned: payments through Stripe, much later, for private plugins that carry lessons
and media. A teacher's method (for example a Breton course) would become a paid plugin whose
lessons are reserved to those who bought it, while its sentences keep serving everyone's normal
play. This page will describe how to sell a plugin when it can be done.
