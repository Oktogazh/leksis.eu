# Building a course

A **course** is an ordered list of lessons that teaches one language. A lesson is a text. It may
also have a recording, and a list of sentences to practise. This page explains how to write one.
No programming is needed. You write a course [in the app](/docs/editing-a-course#starting-a-course-in-the-app), or as a folder
of files, in any text editor; once Leksis has it, you correct and extend it [in the app](/docs/editing-a-course#editing-in-the-app).

You may write any method you like. Leksis provides the same things to every course: the lesson
page, the player, the link between a phrase and the moment it is heard, practice on the lessons
already finished, and a page that shows the next lesson to take. What the learner sees is described in
[Learning with a course](/docs/courses).

**Who can publish today.** Only the accounts [allowed to add plugins](/docs/plugins). They start a
course in the app, or the project loads their folder with a command called the *importer*.
**Leksis does not take courses from other teachers yet**, so there is nowhere to send yours for now.
You can already write it as files, and check it yourself as described [below](#checking-your-course).
The first version may be short: one lesson is enough.

## What you prepare

Two folders:

```
my-sentences/               the sentences to practise (a corpus)
  manifest.json
  br.jsonl
  en.jsonl

my-course/                  the course
  course.json               the list of lessons
  description.en.md         what the course is (optional)
  lessons/
    01.en.md                the text of lesson 1, in English
    02.en.md                the text of lesson 2, in English
```

The sentences are optional. Without them your lessons can be read and heard, but there is nothing
to practise. If you have none, skip the next section.

The recordings are not in the folder. They stay on a file host of your choice, and the course
gives their addresses.

Save every file as plain text in UTF-8, the normal setting of any text editor. A word processor
such as Word does not write plain text.

The example on this page is a small Breton course for English speakers. It is complete: copy it,
check it, then replace its content with yours.

## The sentences

A folder of sentences is a **corpus**. Every sentence has a number, its **address**, and the same
number in two files is the same sentence in two languages.

`my-sentences/br.jsonl`, one sentence per line:

```json
{"address": 1, "text": "Demat!"}
{"address": 2, "text": "Trugarez vras!"}
{"address": 3, "text": "Brav eo an amzer."}
```

`my-sentences/en.jsonl`, the translations, shown to learners for a second try and after the answer:

```json
{"address": 1, "text": "Hello!", "from": "br"}
{"address": 2, "text": "Thank you very much!", "from": "br"}
{"address": 3, "text": "The weather is nice.", "from": "br"}
```

`my-sentences/manifest.json`:

```json
{
  "format": 1,
  "id": "breton-first-steps",
  "title": "Breton, first steps: sentences",
  "summary": "The sentences of the course.",
  "citation": "Written for the course Breton, first steps.",
  "version": "1.0.0",
  "sourceLanguage": "br",
  "addresses": 3,
  "plugin": {
    "id": "breton-first-steps",
    "title": "Breton, first steps",
    "summary": "A short course for beginners.",
    "visibility": "public",
    "price": null
  },
  "files": { "br": "br.jsonl", "en": "en.jsonl" }
}
```

`addresses` is how many sentences there are. The `plugin` block describes the page in
[Plugins](/plugins) where your course and its sentences will be found. Every other field, and the way
to say how hard a sentence is, is in [the corpus format](/docs/corpus-format).

- **Never reuse an address.** Add new sentences at the end, with new numbers.
- **These sentences serve everyone.** They are also drawn at random in normal play, for people who
  do not follow your course. Write sentences that make sense alone.
- Use only sentences you have the right to publish.

## The course file

`my-course/course.json`:

```json
{
  "formatVersion": {{COURSE.formatVersion}},
  "plugin": "breton-first-steps",
  "version": "1.0.0",
  "teaches": "br",
  "textLanguages": ["en"],
  "title": { "en": "Breton, first steps" },
  "description": { "en": "description.en.md" },
  "rhythm": { "every": "day" },
  "chapters": [{ "before": "1", "title": { "en": "Week 1" } }],
  "lessons": [
    {
      "id": "1",
      "title": { "en": "Lesson 1 · Hello" },
      "text": { "en": "lessons/01.en.md" },
      "media": {
        "kind": "file",
        "url": "https://example.org/recordings/01.m4a",
        "type": "audio/mp4",
        "duration": 185
      },
      "practice": { "corpus": "breton-first-steps", "addresses": [1, 2] }
    },
    {
      "id": "2",
      "title": { "en": "Lesson 2 · The weather" },
      "text": { "en": "lessons/02.en.md" },
      "practice": { "corpus": "breton-first-steps", "addresses": [3] }
    }
  ]
}
```

This format (JSON) is strict about punctuation: a comma between two items, none after the last one,
and straight quotes `"` only. Add no field of your own: an unknown field is an error, so that a
misspelt one is never ignored.

### The course

| Field | Required | Rule |
|---|---|---|
| `formatVersion` | yes | Always `{{COURSE.formatVersion}}`. |
| `plugin` | yes | The `plugin.id` of your sentences, or a new one if you have no sentences. Lowercase letters without accents, digits and hyphens; at most 64 characters; it does not start with a hyphen. It is in the address of your course and does not change. |
| `version` | yes | Three numbers, such as `1.0.0`. Raise it for each new version. |
| `teaches` | yes | The language taught, as a language tag in lowercase: `br`, `uk`, `zh-hans`. |
| `textLanguages` | yes | The languages your lessons are written in, the main one first. At least one, at most {{COURSE.textLanguages}}, each listed once. |
| `title` | no | The title in each text language. Without it, the title of the plugin is shown. Required if you have no sentences, because the plugin then takes its title from the course. |
| `description` | no | What the course is, shown on its page. Give the name of a Markdown file for each text language. |
| `rhythm` | no | How often a lesson is recommended: see [Rhythm](#rhythm). |
| `freeLessons` | no | How many of the first lessons are open to everyone: see [Who can open the lessons](#who-can-open-the-lessons). |
| `chapters` | no | Headings over groups of lessons: see [Chapters](#chapters). |
| `lessons` | yes | From 1 to {{COURSE.lessons}} lessons. Their order in the list is the order of the course. |

### A lesson

| Field | Required | Rule |
|---|---|---|
| `id` | yes | A short name, such as `1` or `verbs-2`: lowercase letters without accents, digits and hyphens; at most 32 characters; it does not start with a hyphen. Each lesson has its own. |
| `title` | yes | The title in each language the lesson is written in. |
| `text` | yes | The Markdown file of the lesson, for each language. |
| `media` | no | The recording: see [The recording](/docs/media#the-recording). |
| `practice` | no | The sentences the lesson introduces: see [Practice](#practice). |
| `sentences` | no | Sentences written from the recording of the lesson: see [Practice](#practice). |

**Never change the `id` of a published lesson**, even when you move the lesson to another place.
Links to the lesson and the progress of your learners depend on it.

A title is plain text of at most {{COURSE.title}} characters. A Markdown file has at most
{{COURSE.text}} characters. The name of a Markdown file is relative to the course folder and ends in
`.md`. It holds only letters without accents, digits, dots, hyphens and underscores: no spaces.

**Several text languages.** List them in `textLanguages`, then give each lesson a title and a text
in each: `"text": { "en": "lessons/01.en.md", "fr": "lessons/01.fr.md" }`. The app shows the
language of its interface, then those of the learner's browser, then the first of your list. A
lesson missing in one language is only a warning: learners get it in another one.

## Practice

```json
"practice": { "corpus": "breton-first-steps", "addresses": [1, 2] }
```

`corpus` is the `id` written in the manifest of your sentences. `addresses` lists the sentences this
lesson introduces, from 1 to {{COURSE.addresses}}, each once. They must exist in the language you
teach.

A lesson with a recording may also carry sentences of its own, each tied to its moment. They need no folder of
sentences and are practised in addition to those of `practice`:

```json
"sentences": [
  {
    "id": "demat",
    "start": 4,
    "end": 6.5,
    "text": "Demat!",
    "translations": { "en": "Hello!" }
  }
]
```

- `id` is a short name, by the same rules as that of a lesson, and is given to one sentence of the course only.
  **Never change or reuse it**: the address of the sentence follows it.
- `start` and `end` are in seconds, from the start of the recording, with up to three decimals.
- `text` is what is said, in the language taught. `translations` is optional, one for each language.
- A lesson has at most {{COURSE.sentences}} of them. It is easier to [write them in the app](/docs/editing-a-course#editing-in-the-app).

Once a learner has added your course and finished a lesson, its sentences become exercises: some
letters are hidden, and the learner finds them. You do not write the exercises. The gaps are made
and [rated](/docs/rating) by Leksis.

## Chapters

```json
"chapters": [
  { "before": "1", "title": { "en": "Week 1" } },
  { "before": "8", "title": { "en": "Week 2" } }
]
```

A chapter is a heading in the list of lessons. It begins at the lesson named in `before` and goes on until the
next chapter. From two chapters on, learners get a menu, "Go to", above the list. A chapter changes nothing
else: no text, no address, no effect on progress.

- `before` is the `id` of a lesson. Two chapters cannot begin at the same lesson.
- `title` is given in at least one of the languages of the texts.
- A course has at most {{COURSE.chapters}} chapters. Lessons before the first one stand under no heading.

A course written before chapters existed may still have `reviewEvery` in its `rhythm`. Take it out: this field no
longer exists, and a file that has it is refused.

## Who can open the lessons

```json
"freeLessons": 3
```

The first lessons of a course are open to everyone, and you choose how many: a whole number, 0 for none. Without
`freeLessons`, it is {{COURSE.free}}. The others open for whoever has an account and
has added the course. They cost nothing. The list shows them all, with a lock on those that are closed.

The recordings stay public files: whoever knows the address of one can hear it.

## Rhythm

```json
"rhythm": { "every": "day" }
```

`every` is `day`, `week` or `free`. It says when the next lesson is announced to those who added
the course: the day after a finished lesson, seven days after it, or at once.

Without `rhythm`, the course goes at the learner's own pace, as with `free`.

A rhythm is a **recommendation, never a lock**. No lesson waits for its day. If your
texts say "yesterday" or "tomorrow", remember that some learners will read two lessons in one day,
or none for a week.

## Checking your course

The check, or *dry run*, reads your two folders and says what is wrong. It publishes nothing. It
runs on your computer, in a terminal. If you have never used one, ask someone who has: the project
runs the same check before publishing anyway.

1. Install [Node.js](https://nodejs.org), in its LTS version, and [git](https://git-scm.com).
2. Get Leksis, once:

```bash
git clone https://github.com/Oktogazh/leksis.eu.git
cd leksis.eu
npm install
```

3. In that same folder, give the full addresses of your course and of your sentences:

```bash
npm run import-course -- /home/me/my-course --dry-run --corpus /home/me/my-sentences
```

As long as your recordings are not online, add `--skip-media`. With it, the example of this page
answers:

```
removed when shown: nothing
recordings: 1, not contacted (--skip-media)
valid: breton-first-steps v1.0.0, 2 lessons, texts in en
dry run: nothing written
```

"valid" is the word to look for. Read the list after "removed when shown" as well: it is not an
error, but your learners will not see those elements. Run the check a last time **without**
`--skip-media` once the recordings are online: it then asks the host of each recording whether the app
can use it.

A **warning** does not stop a course. An **error** does. Each message begins with the place it is
about. In `course.json` lessons are counted from 0: `lessons[0]` is the first one.

The most common messages:

| Message | What to do |
|---|---|
| `course.json: …` followed by a position | The punctuation of the file is wrong: often a comma missing, or one too many. |
| `unknown field` | A field is misspelt or in the wrong place. |
| `is not one of textLanguages` | Add the language to `textLanguages`, or correct its tag. |
| `must be the path of a .md file in the directory` | The file name has a space, an accent, or does not end in `.md`. |
| `ENOENT: no such file or directory` | A file named in `course.json` is not in the folder. |
| `links to lesson 9, which does not exist` | No lesson has this `id`. |
| `second 200 is after the end of lesson 1` | Correct the moment, or the `duration`. |
| `lesson 2 has no recording` | A moment is linked, but the lesson has no `media`. |
| `corpus … has no br sentence at 4` | This address is not in your sentences. |
| `links to #2:05, which is not in the text` (warning) | Write the moment in seconds, or correct the name of the heading. |
| `the addresses in corpus … were not checked` (warning) | Add `--corpus` and the folder of your sentences. |
| `cannot be read (HTTP 404)` | The address of the recording is wrong, or the file is not public. |
| `its host does not accept partial requests`, `its host does not allow other sites to read it` | Put the recording on another host. |

## After publication

Your course has its page in [Plugins](/plugins), and anyone can read its lessons, with or without an
account.

Correct and extend it in the app, as described below. Learners see the new version and keep their
progress. Earlier versions are kept, but no longer shown. If you take a lesson out, links to it stop
working, and the editor gives its short name to no other lesson: learners who finished the first would
be shown the second as done.

Leave `visibility` on `public` in the manifest of your sentences. The lessons of a private plugin
can be opened by you only.
