# Making a plugin

A **plugin** is what the [Plugins](/plugins) page lists. It holds one or more
[corpora](/docs/corpus-format), which supply sentences to the exercises, and it may carry a
**course**: lessons with a text, a recording and sentences to practise. Open a plugin to see its
lessons and its corpora, and open a corpus to see how far each of its languages is translated.

This page is about plugins and their sentences. For lessons, read
[Building a course](/docs/building-a-course) if you teach, and
[Learning with a course](/docs/courses) if you learn.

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
   [rating](/docs/rating) scale ({{GLICKO2.learnerRating}} is a new learner's level).
3. Write `manifest.json` with the corpus's citation and version, its licence if it has one, and the
   `plugin` block above. Several corpora can belong to the same plugin: give them the same `plugin.id`.

4. To add lessons, write a course with the same plugin id: see
   [Building a course](/docs/building-a-course). A plugin has one course at most.

Check the licence of every sentence you did not write yourself: its sentences are shown to everyone
who plays.

## Loading a plugin

**In the app**: open [Teach](/teach), then **Add a plugin**, and choose `manifest.json` with all the `.jsonl` files. The files are checked first,
and what is wrong in them is said. Nothing is added before you say so. Choose corrected files again to replace the sentences: what people
wrote and voted stays. The files may weigh 9 MB together at most. To add only translations, or to delete a plugin, see
[Translations from files](/docs/corpus-format#translations-from-files) and [Deleting a corpus](/docs/corpus-format#deleting-a-corpus).

**With a command**, for larger corpora and for courses written in files, a plugin is loaded from the root of the
[Leksis repository](https://github.com/Oktogazh/leksis.eu) against the Leksis database. The paths are
relative to `apps/api`. Always start with a dry run: it validates the whole directory and says what
would be written, without connecting to the database. The corpus goes first, then the course if there
is one.

```bash
npm run import-corpus -- corpora/breton-first-steps --uploader your.handle --dry-run
npm run import-corpus -- corpora/breton-first-steps --uploader your.handle

npm run import-course -- courses/breton-first-steps --dry-run --corpus corpora/breton-first-steps
npm run import-course -- courses/breton-first-steps --uploader your.handle
```

- **Who may load.** The `--uploader` is resolved from handle to DID and back, both ways
  checked, and must be on the allow-list (the `CORPUS_UPLOADERS` setting). For now that is
  Alan's account and the accounts hosted on Leksis's own server, `pds.leksis.eu`. An account counts as
  hosted there only when that server confirms it; if it does not answer, try again later. Anyone else
  is refused, even for the dry run of a corpus, and resolution fails closed. The dry run of a course
  needs no account, and checks the corpora it is given too. A course is published only by the owner
  of its plugin: the account that first loaded it. The same accounts, and no others, may
  [start a course in the app](/docs/editing-a-course#starting-a-course-in-the-app).
- **Patches.** To correct or extend a corpus, change its files, bump `version`, and import
  again. New addresses and new languages are added; a changed sentence becomes a new segment
  and the old one is archived, never deleted. Sentences already played keep their history. A new
  `difficulty` applies to the gaps nobody has played yet.
- **Large upstream corpora** such as FLORES-200 are not copied into the repository: their
  manifest names an `upstream` archive and an adapter that reads it, checked by its sha256.

The owner of a plugin edits its course in the app: see
[Building a course](/docs/editing-a-course#editing-in-the-app). The sentences of a corpus are edited in [Teach](/teach).

## Letting others edit it, or a bot

On the page of your plugin, **Who can edit the sentences** takes the handles of up to {{PLUGINS.maintainers}} accounts. They can add, change and remove its
sentences, bring files, and change the levels a corpus is for. They cannot delete or close anything, add a corpus, or change the title, the price or
the visibility. The page shows the owner and these accounts to everybody.

A bot is an account like any other. With an app password of it in a file, a script of the
[Leksis repository](https://github.com/Oktogazh/leksis.eu) publishes a whole directory. It writes nothing without `--write`:

```bash
node --env-file=bot.env scripts/push-corpus.mjs my-corpus
node --env-file=bot.env scripts/push-corpus.mjs my-corpus --write
```

The file sets `LEKSIS_PDS`, `LEKSIS_HANDLE` and `LEKSIS_APP_PASSWORD`. The languages listed in `manifest.json` go first. The other
`.jsonl` files of the directory are then added a few at a time, so a corpus may have hundreds of languages.

## Public and private plugins

Normal play draws from every corpus that has the language you study, except one kept for reference.

**Play this plugin**, on the page of a public plugin, gives the sentences of that plugin and no others. A band at the top of Play
says so, with the plugin's name, until you choose **Play everything**. You can change language there, among those of the plugin.

A learner who added a course can also practise the sentences of the lessons they finished, and those only.

The page of a public corpus shows its languages, how complete each one is, and its sentences.

A plugin is **public** or **private**. The lessons of a public plugin can be read by anyone.

A **private** plugin still appears in Plugins with its title, summary, price and the titles of its
lessons, but the lessons can be opened by its owner only, and the course cannot
be added. Its sentences are still served to everyone, **at random, inside normal play**, like any
other sentence. The rule is:
*what evaluates stays accessible, what teaches may be private*. Sentences measure levels and
calibrate exercises, so they serve every learner; the lessons and media a teacher writes
around them are theirs.

## Selling a plugin (later)

Selling is **not built yet**. What exists today:

- a plugin may carry a `price`, which the Plugins page shows and lets you filter on; it is display
  only, and nothing can be bought;
- a plugin may be `private`, with the behaviour above.

What is planned: payments through Stripe, much later, for private plugins that carry lessons
and media. A teacher's method (for example a Breton course) would become a paid plugin whose
lessons are reserved to those who bought it, while its sentences keep serving everyone's normal
play. This page will describe how to sell a plugin when it can be done.
