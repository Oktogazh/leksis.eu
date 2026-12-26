# The corpus format

A **corpus** is a set of sentences, each at a numbered **address**, in one or more languages:
the same address in two languages is the same sentence translated. FLORES-200 is one (2,009
addresses in 204 language varieties); a teacher's graded sentences can be another. Corpora are
too large to be published as AT Protocol records, so they are brought into Leksis by an
**importer** from a directory on disk. This page describes that directory, format version 1.
The validator and the importer live in `apps/api/src/corpus/`; the shipped corpora in
`apps/api/corpora/`.

## The directory

```
<corpus>/
  manifest.json      the corpus, its plugin, and one file per language
  <tag>.jsonl        one JSON object per line, one line per address
```

## `manifest.json`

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
  "levels": { "from": 0, "to": 800 },
  "difficultyBands": [{ "label": "B1–B2", "from": 600, "to": 800 }],
  "plugin": { "id": "uk-learning", "title": "…", "summary": "…", "visibility": "public", "price": null },
  "files": { "uk": "uk.jsonl", "fr": "fr.jsonl" }
}
```

| Field | Required | Meaning |
|---|---|---|
| `format` | yes | Always `1` for this version of the format. |
| `id` | yes | Lowercase letters, digits and hyphens (at most 64). The corpus's key in the database. |
| `title`, `summary`, `citation` | yes | Shown in Plugins and on the corpus page. |
| `licence` | no | An SPDX identifier, such as `CC-BY-SA-4.0`. Leave it out when the sentences carry none: the app then shows nothing. |
| `url` | no | Where the corpus comes from. |
| `version` | yes | Bumped by every patch of the corpus. |
| `sourceLanguage` | yes | The language the others were translated from. It must have a file. |
| `purpose` | no | `learning` (default): the sentences are played as exercises. `reference`: listed in Plugins and translated like any corpus, never played. The interface corpus, holding the app's own texts, is one. |
| `priority` | no | A whole number from 1. [Translate](/translate) gives the sentences of these corpora before all others, 1 first, as long as you have some left to write or to judge, whatever the level asked for. |
| `addresses` | yes | The size of the corpus: every address is an integer from 1 to this number, 1,000,000 at most. |
| `description` | no | The first and last address of the sentences that describe the corpus to a reader. |
| `levels` | no | The levels of the people the corpus is for, `from` and `to`, whole numbers. Below `from`, Play gives [other sentences](/docs/next-exercise#which-corpora-count). Sentences without a difficulty start at the middle. Once the levels were changed on the page of the corpus, an import leaves them alone. |
| `difficultyBands` | no | Named ranges of starting difficulty, on the [rating](/docs/rating) scale. |
| `plugin` | yes | The [plugin](/docs/plugins) the corpus belongs to: `id`, `title`, `summary`, `visibility` (`public` or `private`), `price` (`null` or a number, display only). |
| `files` | yes | One `.jsonl` file name per language. |
| `upstream` | no | `{ adapter, url, sha256 }`: the lines are not in the directory but read at import time from an upstream archive, by the named adapter, the archive checked against `sha256`. |

Languages are **BCP 47 tags in lower case** (`uk`, `zh-hans`, `ar-eg`), in `sourceLanguage`, in
the keys of `files` and in every `from`.

## `<tag>.jsonl`

One JSON object per line:

```json
{"address": 1, "text": "Мене звати Олена.", "state": "to-verify", "difficulty": 150, "tags": ["present"]}
{"address": 1, "text": "Je m'appelle Olena.", "from": "uk", "label": "A1 1"}
```

| Field | Required | Meaning |
|---|---|---|
| `address` | yes | An integer from 1 to `addresses`, unique within the file. |
| `text` | yes | Not empty, on one line, with no space at either end. |
| `from` | outside the source language | The language this text was translated from. That language must have a line at the same address. The source language has no `from`. |
| `state` | no | `translated` (the default) or `to-verify`, in the source language too. An address with no line is "to translate". |
| `label` | no | The address in the upstream source (`dev 1`, `GEN 1:1`), kept for provenance. |
| `difficulty` | no | Starting difficulty on the rating scale (see [the settings](/docs/difficulty#starting-difficulty)). |
| `tags` | no | Free strings: a grammar point, a register. |
| `sourceHash` | no | On a translation: the first 10 hexadecimal digits of the SHA-256 of the source text it was made from. When the source text is no longer that one, the translation is stored as `to-verify`. |

A language file may be partial: missing addresses are a warning, not an error.

## Validation

The whole directory is checked before a single document is written: the manifest's shape,
every line's shape, unique addresses, a `from` on every line outside the source language and
pointing at a language that has the same address, no `from` in the source language, no file
for a language the manifest does not list. Any error stops the import; warnings (partial
languages) are reported.

## What the importer writes

| Collection | One document per | Key |
|---|---|---|
| `plugins` | plugin | `plugin.id` |
| `corpora` | corpus | `id` |
| `editions` | corpus × language: the state of every address, its segment, its source language; counts and completion | `{corpus}:{tag}` |
| `segments` | address × language × text | `{corpus}.{tag}.{address}.{first 10 hex digits of sha256(text)}` |
| `translations` (graph edges) | line with a `from`: source segment → this segment | a hash of both ends |

A **segment's key is derived from its text**, which gives three useful properties:

- importing the same corpus twice writes nothing new;
- a corrected text becomes a new segment, and the old one is kept with `current: false`
  together with its translation links: nothing is ever deleted;
- translations are links between two sentences, not "the same address": the address is only
  provenance, so a sentence can one day be translated outside its corpus, or several times.

A line's `difficulty` is the one thing updated in place: change it, import again, and the stored
sentence takes the new value, as do its gaps nobody has played yet. A gap already played keeps the
rating that answers gave it. Removing a `difficulty` changes nothing.

An **edition** (one corpus in one language) is what lets you watch a corpus grow language by
language: the corpus page shows, for every language, how many addresses are translated, to
verify, or still to translate.

## Editing a corpus in the app

The owner of a corpus sees all its sentences without a file: [Teach](/teach) lists their corpora, each with **Edit the sentences**. They can
search them, and add, rewrite or remove some.

To add one, open **Add a sentence**: the sentence, its translation if you have one, the page it comes from, and Add. It is in the exercises and in [Translate](/translate) at once.

- **An import leaves these sentences alone.** Their addresses start at 1,000,001, which no file may use, so the two never meet. The page is
  kept as the `label`.
- **Any sentence can be removed**, those of the files too. It leaves the exercises and [Translate](/translate) in every language, and no import
  brings it back. The lessons that name it go on without it.
- **Nothing is erased.** Choose "Removed" in the list to see these sentences and put one back, with its translations and what people wrote
  or voted on it.
- **What people did is shown** under each sentence, by language: versions written, votes for and against, comments. Choose "With votes, versions
  or comments" in the list to see only these sentences.
- To move sentences added here into the files, remove them from the page first: otherwise the corpus has them twice.

### Translations from files

To translate a whole corpus at once, or to complete a language, open **Add translations from files** on the same page and choose one `.jsonl`
file for each language, named after it: `br.jsonl` for Breton. Its lines are those described above, and `from` may be left out: the text is
then taken as translated from the language of the corpus. The files are checked first, and the page says what they bring before you accept.

- **A sentence the file does not name keeps the translation it has.** A file may hold only the missing ones.
- **What people wrote stays.** The file's text is added beside theirs, and the [votes](/docs/votes) decide which one is shown.
- Sentences added in the app can be translated too, by their address. The sentences themselves, in the language of the corpus, are not changed
  this way.
- The languages added here stay when the plugin is added again without them.

### Deleting a corpus

[Teach](/teach) has **Delete** beside each of your corpora and published courses. It first says what goes with it: the sentences and their
translations, what people wrote, their votes and comments, and the course with its lessons. **This cannot be undone.**

- A plugin whose only corpus is deleted goes with it. One that also has a course stays, until you delete the course.
- **Levels and points earned in exercises stay**, and so do the records people keep on their own accounts. What they wrote for this corpus is no longer counted.
- As long as the lessons of a course practise on a corpus, it cannot be deleted alone.
- The same name can be used again. The new corpus starts without what people had written on the former one.

The corpora written by the lessons of a course are not listed: their sentences are changed in the lesson.
