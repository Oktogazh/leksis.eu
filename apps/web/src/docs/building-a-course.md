# Building a course

A **course** is an ordered list of lessons that teaches one language. A lesson is a text. It may
also have a recording, and a list of sentences to practise. This page explains how to write one.
No programming is needed. You write a course [in the app](#starting-a-course-in-the-app), or as a folder
of files, in any text editor; once Leksis has it, you correct and extend it [in the app](#editing-in-the-app).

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
  "rhythm": { "every": "day", "reviewEvery": 7 },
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
| `lessons` | yes | From 1 to {{COURSE.lessons}} lessons. Their order in the list is the order of the course. |

### A lesson

| Field | Required | Rule |
|---|---|---|
| `id` | yes | A short name, such as `1` or `verbs-2`: lowercase letters without accents, digits and hyphens; at most 32 characters; it does not start with a hyphen. Each lesson has its own. |
| `title` | yes | The title in each language the lesson is written in. |
| `text` | yes | The Markdown file of the lesson, for each language. |
| `media` | no | The recording: see [The recording](#the-recording). |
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

## The text of a lesson

Lessons are written in **Markdown**: plain text with a few signs. The title of the lesson is already
shown at the top of the page, so do not repeat it.

`my-course/lessons/01.en.md`:

```markdown
Listen once without reading, then again with the text.

[Demat!](#4) is how you greet someone. To thank them, say [trugarez vras](#12.5).

| Breton | English |
|---|---|
| **demat** | hello |
| **trugarez** | thank you |

## To remember

- *Demat* is used at any time of the day.
- The next lesson is about [the weather](lesson:2).
```

`my-course/lessons/02.en.md`:

```markdown
[Yesterday](lesson:1) you learnt to say hello. You can hear it [once more](lesson:1#4).

**Brav eo an amzer** means *the weather is nice*.

<details>
<summary>What does <em>amzer</em> mean?</summary>

It means **weather**, and also **time**.

</details>
```

`my-course/description.en.md`:

```markdown
A first contact with Breton, in short lessons. No previous knowledge is needed.
```

| You write | You get |
|---|---|
| an empty line | a new paragraph |
| `## To remember` | a heading |
| `**word**`, `*word*` | bold, italics |
| `- one` | an item of a list |
| `1. one` | an item of a numbered list |
| `> text` | a quotation |
| `[text](https://example.org)` | a link to another site |
| `![what it shows](https://example.org/map.png)` | a picture |

Markdown has no sign for some things. You can then use ordinary HTML: `<u>` for underlining,
`<center>`, `<sub>` and `<sup>`, `<ruby>` for a reading above a character, `<details>` for an answer
to unfold, tables with merged cells, or `<p style="color: teal">` for a colour.

### Two traps of Markdown

**Bold that ends with a punctuation sign just before a letter.** `**d'**ar gêr` shows its stars
instead of bold letters. Write `<strong>d'</strong>ar gêr`.

**Markdown inside an HTML block** (`<center>`, `<div>`, `<details>`, a table…). It is read only after
an empty line. This shows the stars:

```markdown
<center>
**Demat!**
</center>
```

This shows bold letters:

```markdown
<center>

**Demat!**

</center>
```

### Moments of the recording

A link to `#` and a number of **seconds** makes a phrase playable: `[Demat!](#4)`. The page shows the
time after the phrase. A click plays the recording from there, and while the recording plays, the
last phrase reached is highlighted.

- Count in seconds: 2 minutes 5 seconds is `#125`. `#2:05` does not work.
- For more precision, use a point and up to three decimals: `#12.5`.
- The lesson must have a recording, and the moment must be before its end. Otherwise the check
  reports an error.

### Links between lessons

- `[the weather](lesson:2)` opens the lesson whose `id` is `2`.
- `[once more](lesson:1#4)` opens lesson 1 at second 4 of its recording.
- `[see below](#to-remember)` goes to the heading "To remember" of the same text: write the heading
  in lowercase, with a hyphen in place of spaces and punctuation. A number alone is always a moment
  of the recording, never a heading.

The description of the course may link to lessons too, but it has no recording of its own.

### What is removed from a text

Your text is shown inside the app, on the devices of your learners. Whatever could run a program,
imitate the app or cover it is therefore removed when the text is shown. Your file is kept as you
wrote it.

| Removed | Why |
|---|---|
| Scripts, and attributes such as `onclick` | They run a program in the learner's browser. |
| `<iframe>`, `<object>`, `<embed>` | They bring another site into the page. |
| `<audio>`, `<video>` | The recording goes in `media`, so that the app plays it and follows it. |
| `<svg>`, `<math>` | They can hide scripts. Use a picture. |
| Forms, fields and buttons | They could pass for those of the app. |
| `<style>` blocks, `class`, and styles that place something on the page (`position`, negative margins…) | They could restyle the app or cover it. Colour, alignment, font, size, spacing and borders are kept. |
| Pictures that do not start with `https://`, and links that do not lead to a site, an email address, a telephone number, a lesson or a place in the text | A picture or a page from your folder is not sent with the course. |
| Comments, `<!-- … -->` | Nobody would see them, but anyone could read them. |

Nothing disappears in silence: the check lists every element removed, with its lesson. The words
inside a removed form or button stay; those inside a script, an `<iframe>` or an `<svg>` go with it.

## The recording

```json
"media": {
  "kind": "file",
  "url": "https://example.org/recordings/01.m4a",
  "type": "audio/mp4",
  "duration": 185
}
```

| Field | Rule |
|---|---|
| `kind` | Always `file`. |
| `url` | The direct address of the file, starting with `https://`. Not the address of a page with a player on it. |
| `type` | The kind of file: `audio/mp4` for `.m4a`, `audio/mpeg` for `.mp3`, `video/mp4` for a video. |
| `duration` | The length in **seconds**: 3 minutes 5 seconds is `185`. |

All four are required. Give the right duration: Leksis does not compare it with the file. It is used
to check your moments, and to know when a learner has heard {{COURSE.listenedPercent}} % of the
recording, which finishes the lesson.

**What the file host must allow:**

- **Reading a part of the file** (partial requests), so that the player can jump to a moment.
- **Reading by other sites** (CORS), so that Leksis can use the file.
- **No change to the file.** Some podcast hosts insert advertisements: every moment after them
  would then be wrong.

You need not know how to test the first two: the check does it. A public dataset on
[Hugging Face](https://huggingface.co/docs/hub/datasets) allows both. It is free, but nothing there is guaranteed: keep your own copy of the files.

A recording can be downloaded by anyone who has its address. Leksis never judges a recording: what
is said in it is up to you.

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
- A lesson has at most {{COURSE.sentences}} of them. It is easier to [write them in the app](#editing-in-the-app).

Once a learner has added your course and finished a lesson, its sentences become exercises: some
letters are hidden, and the learner finds them. You do not write the exercises. The gaps are made
and [rated](/docs/rating) by Leksis.

## Rhythm

```json
"rhythm": { "every": "day", "reviewEvery": 7 }
```

- `every` is `day`, `week` or `free`. It says when the next lesson is announced to those who added
  the course: the day after a finished lesson, seven days after it, or at once.
- `reviewEvery` is optional: a whole number, 2 or more. With 7, lessons 7, 14, 21… carry the word
  "Review" in the list. It changes nothing else.

Without `rhythm`, the course goes at the learner's own pace, as with `free`.

A rhythm is a **recommendation, never a lock**. Every lesson is open from the first day. If your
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

## Starting a course in the app

The [Teach](/teach) page, just below Plugins in the menu, holds your courses, with their learners, preview and versions. If your
account is allowed to start one, it also has **New course**. Give:

- **its title**, which you can change later;
- **the language taught**, and **the languages of its texts**, the main one first;
- **its address**: lowercase letters without accents, digits and hyphens. It cannot be changed later, and
  one that was ever used by another course is refused.

The editor opens on an empty course. **Nobody else sees it, not even its name, until you publish it.** To
publish, it needs at least one lesson, with a title and a text. Until then only you find it, on the
[Teach](/teach) page, and **Delete this course** removes it for good and frees its address. A published course can no
longer be deleted.

A new course has no sentences to practise: you can write some [from the recordings of its lessons](#sentences-from-a-recording).
If you already
have a plugin with sentences and no course, start the course at its address: it can then use them.
Otherwise, sentences can be loaded later under the same name.

An account may have {{COURSE.unpublished}} unpublished courses at once, and {{COURSE.perOwner}} in all.

## Editing in the app

Log in with the account that owns the plugin, open its page in [Plugins](/plugins), and choose **Edit
the course**. Nobody else has this button, and Leksis checks your account at every request.

- **The course**: its title, its description, its languages, its rhythm, and the order of the lessons.
  The title is also the name of the plugin. You can add a lesson or take one out. Until you publish,
  adding a lesson with the same short name brings back the one you took out.
- **The text of a lesson** is written on one side and shown on the other as learners will see it.
  What is [removed](#what-is-removed-from-a-text) is listed under it.
- **The recording**: paste its link and choose **Test and use**. Leksis plays the file and reads its
  length.
- **Moments**: play the recording, select a phrase, and press **Set the moment** when you hear it. On a
  keyboard, Ctrl Enter (⌘ Enter on a Mac) does the same.
- **Sentences from the recording**: see [below](#sentences-from-a-recording).
- **Practice**: tick the sentences the lesson introduces, among those of your plugin.
- **See as a learner**, on the course and on each lesson, opens the pages your learners will have, with your
  draft in them: the course, the lessons, their recordings and their exercises. Only you can open this
  preview, and nothing you do in it is kept. **Back to the editor** returns to where you were writing.

What you write is saved by itself, as a **draft that only you can see**. If the connection drops, the
text stays in your browser and is saved later. If you changed the same text in another tab or on
another device, nothing is overwritten: you choose which one to keep.

**Check and publish** reads the whole course and lists what to correct. Nothing changes for learners
until you confirm. **Discard my changes** goes back to the published version. **Export as files** gives
you the folder described on this page.

**See every version** lists all you have published, sent as files or from the app: number, date, and what
changed. You can look at each as your learners had it, and **bring it back**:

- It takes the place of your draft. If you have unpublished changes, Leksis warns you first: they would be lost.
- Learners see nothing until you check and publish it, like any change, under a new number. No version is
  ever rewritten or deleted.
- The lessons you had deleted since come back at the same address, still done for those who had finished them.
- Leksis keeps the link to a recording, not its file: if the file is no longer online, the lesson has no sound.
  The sentences you ticked stay those of today's corpus: the check tells you if one is missing.

**Learners** shows who has added the published course: how many they are, how many came since Monday, and for each the last lesson
reached, the day of the last visit and the level in the language taught. Only you can open this page, and your own visits while logged in are
not on it.

- Those who are logged in have the name of their account. The others have a number, which stays the same, and a level rounded to
  {{COURSE_LEARNERS.ratingStep}}. The [learners' page](/docs/courses#what-the-owner-of-a-course-sees) tells them what you see.
- Someone without a name who uses several devices may count more than once. Someone who logs in leaves the number they had for good.
- Someone who removes the course from their Learn page is no longer listed.

Once you have edited a course in the app, the copy in Leksis is the reference: sending the folder
again no longer changes it.

### Sentences from a recording

In a lesson that has a recording:

1. Play it, and press **A sentence starts here** when the sentence starts, then **It ends here**.
2. Write what is said, then its translations, one for each language of your texts. They are optional.
3. **Hear it** plays the sentence alone. Correct its start and its end in seconds, or with **Now**, which takes the
   moment being played.

The moments already linked in your text can become sentences with one press. The text itself does not change, nor does
the recording. Leksis writes nothing for you and sends the recording nowhere.

These sentences are part of the draft of the lesson. Once you publish:

- learners practise them after the lesson, with the sentences you ticked;
- they get a page of their own in [Plugins](/plugins), where people can translate and correct them, and **they are also drawn at
  random in normal play**, like any sentence;
- each keeps its number for good, even if you correct it. If you take it out, its number is given to no other, and it
  comes back with the same one if you bring back an earlier version. A sentence people have written on stays on its page
  when you take it out of the lesson.

If you replace the recording, hear each sentence again: its moment may have shifted. The check reports a sentence that ends
before it starts or after the end of the recording, and warns you of two that overlap. The exercises do not play the
sentence yet: learners read it.
