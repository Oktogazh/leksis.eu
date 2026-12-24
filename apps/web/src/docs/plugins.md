# Plugins: building, loading, selling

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

A plugin is loaded with a command, run from the root of the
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
  [start a course in the app](/docs/building-a-course#starting-a-course-in-the-app).
- **Certification.** Everything an allowed account loads is **certified**: normal play draws
  from it. Certification is what lets a corpus rate learners.
- **Patches.** To correct or extend a corpus, change its files, bump `version`, and import
  again. New addresses and new languages are added; a changed sentence becomes a new segment
  and the old one is archived, never deleted. Sentences already played keep their history. A new
  `difficulty` applies to the gaps nobody has played yet.
- **Large upstream corpora** such as FLORES-200 are not copied into the repository: their
  manifest names an `upstream` archive and an adapter that reads it, checked by its sha256.

The owner of a plugin edits its course in the app: see
[Building a course](/docs/building-a-course#editing-in-the-app). Sentences are still loaded by the
project.

## Public and private plugins

Play is chosen by language, never by plugin: normal play draws from every certified corpus
that has the language you study. ("Play" on a plugin's page opens Play, in the plugin's own
language when it is a small learning corpus.)

The exception is a course: a learner who added it can practise the sentences of the lessons they
finished.

The page of a public corpus shows its languages, how complete each one is, and its sentences.

## Translating a corpus

**Translate**, at the top of the app, shows your languages, then every public corpus with what is left to write and to
judge in the language chosen. **Any** takes all the corpora together. The plus adds a language. A corpus's own page
opens the same screens.

- **Write**: a sentence in the languages that help you, and a field for your version. **Send** publishes it on your own
  account, in public, under the licence of the corpus, then shows the sentence in Judge. A text begun is kept. Without
  a connection you can go on with a few more sentences: what you send is kept in the browser and leaves by itself later.
- **Judge**: the versions of a sentence, the best first, each with its score between two thumbs. Thumb up votes for it,
  thumb down against it, and the same thumb again takes the vote back. [Votes](#votes-which-version-is-shown) decide which
  version shows. Those below 0 come last, and can still be voted on. **Write a better one** opens the sentence in Write.
- **Yours**: what you wrote, the last first, each with its sentence, its score, and whether it is the one shown. A tap opens
  it in Judge.

The settings, behind the wheel, are remembered: sentences near your level or of any difficulty, mixed or in the order of
the text, and the languages shown to help you. Anyone can prepare a translation; publishing it needs an account.

A plugin is **public** or **private**. The lessons of a public plugin can be read by anyone.

A **private** plugin still appears in Plugins with its title, summary, price and the titles of its
lessons, but the lessons can be opened by its owner only, and the course cannot
be added. Its sentences are still served to everyone, **at random, inside normal play**, like any
other certified sentence. The rule is:
*what evaluates stays accessible, what teaches may be private*. Sentences measure levels and
calibrate exercises, so they serve every learner; the lessons and media a teacher writes
around them are theirs.

## Votes: which version is shown

Anyone with an account can vote **for** or **against** each version of a sentence, on as many versions as
they like. Writing a version is already a vote for it. The **score** of a version is the sum of the votes
for it, less the votes against it. The version with the highest score is shown, and used in exercises. A
version below 0 is neither shown nor used, but it is kept, and later votes can bring it back.

A vote weighs more when its author has shown a higher level in that language, in exercises:

| Level | Weight of a vote |
|---|---|
| not settled yet | 1 |
| 120 | 1 |
| 300 | 4.6 |
| 412 | 9.7 |
| 500 | 16.8 |
| 800 | 99 |
| 1000 | 315 |

The formula is 10 to the power of (level / {{VOTES.scale}}), minus 1. Five things to know:

- **Your level counts once your progress is saved on your account** and you agreed that your votes weigh by it, both
  from the [progress page](/progress), and once exercises have settled it, which takes 15 to 60 of them for most people. Until then your votes weigh 1.
  You can take that back alone, for your next votes, on the same page.
- **The weight is fixed when Leksis receives the vote.** Playing afterwards does not change the votes you
  already gave; to give one again with your present level, take it back first.
- **Leksis tells nobody else what your vote weighs, but scores are public.** Where you alone voted on a version, your
  level at that moment can be worked out from its score, even after you remove your progress from your account.
- **Votes never change anyone's level.** Only exercises do.
- **The texts that come with a corpus weigh 1**, like the vote of somebody whose level is not settled.

The owner of a corpus can choose a version. It then stays ahead of those that existed at that moment, unless
votes put it below 0.

The app's own texts work the same way, its English included.

## Selling a plugin (later)

Selling is **not built yet**. What exists today:

- a plugin may carry a `price`, which the Plugins page shows and lets you filter on; it is display
  only, and nothing can be bought;
- a plugin may be `private`, with the behaviour above.

What is planned: payments through Stripe, much later, for private plugins that carry lessons
and media. A teacher's method (for example a Breton course) would become a paid plugin whose
lessons are reserved to those who bought it, while its sentences keep serving everyone's normal
play. This page will describe how to sell a plugin when it can be done.
