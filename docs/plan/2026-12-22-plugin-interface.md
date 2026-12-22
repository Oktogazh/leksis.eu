# Plan: the plugin interface

*22 December 2026. Status: **contract accepted by Alan on 22 December (evening), as amended
below**. No app code is written yet; the build order is in [the Christmas
plan](2026-12-22-christmas.md). Goal set by Alan: the Fluens method running in full as a plugin by Christmas (25
December 2026). Its texts may keep changing after that.*

Related: the Fluens transition (`2026-12-21-fluens-in-leksis.md`, kept on Alan's Mac), ADR-0022 (learning first).

## 0. What Alan amended (22 December, evening)

- **No embedded media.** A recording is always a proper file that the app downloads and plays in
  its own player. The `embed` and `feed` kinds are gone (§3.4).
- **No `home` setting.** How a course appears on the home page is Leksis's design, the same for
  every plugin. The author only describes a rhythm; Leksis shows a banner when a lesson is due (§4).
- **A rhythm is a recommendation, never a lock.** Every lesson stays open at all times.
- **A plugin is** segments, lessons and metadata (description, rhythm).
- **The activity grid lives on the learner's own PDS**, with a streak counter (§4, §5).
- **Only reviewed lessons are published**, in one plugin that grows as Alan reviews more.
- **Later:** the plugin's owner sees how far its learners are (§6).

## 1. Requirements

From Alan, 22 December:

1. **A plugin can teach, not only supply sentences.** It carries lessons: a text, a recording,
   and the sentences to practise.
2. **The home page brings the learner to the lesson.** A banner at the top announces the lesson
   that is due, one click away. The page itself stays the same for everyone.
3. **The daily rhythm is part of the method.** The interface supports it; the texts keep
   "hier", "demain" and "podcast".
4. **An activity grid**, like GitHub's: a square lights up when a lesson is opened or a
   recording is listened to in full.
5. **One contract for every teacher.** Another teacher can publish their own method by
   following the documentation, with nothing specific to Fluens or to Breton in it.
6. **Texts lose nothing.** Markdown and all ordinary HTML are rendered; scripts are not.
7. **Media live outside the server.** Leksis stores descriptions and links only. A recording
   is a link to a file on a file host.
8. **An interface to build and edit plugins**, so a teacher needs no command line.
9. **Recordings are taken as correct.** Leksis never checks or flags them.

## 2. Timecodes

**Stored in the text itself, as the target of a link:** `[Deskiñ](#59)` means second 59 of
this lesson's recording. Decimals are allowed (`#215.5`). There is no second list to keep in
step with the text. The 91 lessons already use this form.

**Shown** as the phrase followed by a small time label: *Deskiñ* `0:59`. A click moves the
player to that second and plays. While the recording plays, the last phrase reached is
highlighted. A lesson address can carry a time too: `/store/fluens/lesson/13#215.5`.

**Parsed** in one pass, used by the lesson page, the editor's preview and the importer:

1. `marked` (already in the app) turns Markdown and embedded HTML into HTML.
2. A sanitiser removes whatever can run code (§3.3).
3. The links of the clean result are read: `#number` becomes a player button, `lesson:13` a
   link to that lesson, `https://…` an external link. HTML links (`<a href="#59">`) go through
   the same step, so both ways of writing work.

Heading anchors get a prefix so that a heading called "59" never collides with second 59.

**Limit.** Jumping to a second needs a player Leksis controls: see the table in §3.4.

## 3. The contract (proposal, to agree on)

A plugin is data, never code. A teacher chooses among behaviours Leksis provides; they cannot
ship a script. That is what makes it safe to open to other teachers.

### 3.1 Files

A course is a directory, imported like a corpus today and later written by the editor:

```
fluens/
  course.json
  lessons/01.fr.md
  lessons/02.fr.md
  …
```

```json
{
  "formatVersion": 1,
  "plugin": "fluens",
  "version": "1.0.0",
  "teaches": "br",
  "textLanguages": ["fr"],
  "rhythm": { "every": "day", "reviewEvery": 7 },
  "lessons": [
    {
      "id": "1",
      "title": { "fr": "Kentel 1 · Kentañ kentel" },
      "text": { "fr": "lessons/01.fr.md" },
      "media": { "kind": "file", "url": "https://…/01.m4a", "type": "audio/mp4", "duration": 577.6 },
      "practice": { "corpus": "br-fluens", "addresses": [1, 2, 3, 4] }
    }
  ]
}
```

### 3.2 Fields

| Field | Rule |
|---|---|
| `plugin` | The same id as in the corpus manifest: lessons and sentences share one store page. |
| `teaches`, `textLanguages` | BCP 47 tags. A lesson may exist in several text languages; the learner's interface language is tried first. |
| `lessons` | Their order in the list is the course order. |
| `lessons[].id` | Never changes once published, even if the order does: links and progress depend on it. |
| `media` | Optional. A lesson may be text only. |
| `practice` | Optional. The sentences this lesson introduces. |
| `description` | What the course is, in Markdown, per text language. |
| `rhythm` | Optional, and only a recommendation. `every`: `day`, `week` or `free`. `reviewEvery`: marks every n-th lesson as a review (Fluens: 7). |

### 3.3 Texts

- GitHub-flavoured Markdown, plus any ordinary HTML: tables, underlining, `<center>`,
  `<sub>`, `<details>`, `<ruby>`, images…
- **Removed:** scripts, event attributes (`onclick`…), `javascript:` links, frames and embedded
  objects, forms, and `<style>` blocks, which would restyle the app itself.
- **Nothing disappears silently:** the importer and the editor list every element they remove,
  with its lesson, before publication.
- Two Markdown traps go in the documentation: bold that ends in punctuation just before a
  letter (`**d'**al`) needs `<strong>`, and Markdown inside an HTML block needs a blank line
  before it.

The sanitiser would be DOMPurify, a new dependency of the web app.

### 3.4 Media

`media` is a direct `https` link to an audio or video **file**. The app downloads it and plays it
in its own player, so timecodes and "listened in full" always work. There is no embedded player.

The host must:

- accept partial requests (needed to jump to a second);
- allow other sites to read the file (CORS), so the app can keep a lesson for offline use later;
- never insert anything into the file, which would shift every timecode after it.

**Fluens recordings: Hugging Face**, a free public dataset. Measured from the Leksis page on
22 December, on a 15-minute file: ready in 0.4 to 0.7 s, then a jump to any point in 0.06 to
0.4 s. The Internet Archive also works but took about 1 s per jump. Cloudflare R2 needs a domain
managed there. Limit to know: Hugging Face describes free public storage as "best effort", not
guaranteed. Moving host later means changing the links, nothing else.

### 3.5 What Leksis promises in return

- the lesson page, the player and the timecodes;
- per-learner progress and the activity grid;
- a test drawn from the sentences of the lessons already done;
- the home banner when a lesson is due, from the rhythm;
- validation with readable errors: missing text, unknown lesson link, timecode beyond the
  recording's duration, unknown corpus address, unreachable media.

## 4. Behaviour in the app

**The banner.** Whoever has added a plugin with lessons sees, at the top of the home page, the
lesson that is due: its title, its length, one button. It appears on the first visit and then
again each time the rhythm says so (`day`: the day after the last finished lesson). It can be
dismissed for the day. Once the lesson is over, "Practise" becomes the main button again. With
several plugins, the banner shows the lesson due in the language being studied.

The rest of the home page is identical for every learner and every plugin.

**A lesson is over** when the recording has been listened to in full, or when the learner
presses "I have finished". "In full" means at least 95% of its seconds were actually played:
jumping to the end does not count, listening in several sittings does.

**Rhythm.** After a lesson, the page says when the next one is recommended, and lets the learner
open it at once. Every lesson of the course is always open. Missing a day costs nothing.

**Practise** draws from the sentences of the lessons done, picked by rating as today. ADR-0022
says play is never chosen by plugin, so this needs an amendment: only inside an added course.

**Activity grid and streak.** One square per day, in the learner's time zone, over the last year,
and the number of days in a row. Light: some practice (an exercise answered or a lesson opened).
Full colour: a recording listened to in full. Shown on `/progress`, with the streak on the home
page.

**Stored on the learner's own PDS**, one `eu.leksis.practice` record per day (key: the date):
`{date, rounds, lessons: [{plugin, lesson, listened}], createdAt}`. The app writes it and reads it
back directly; the server does not index it. This amends decision 9 of the learning-first plan
and ADR-0022 §18. Two consequences: **a PDS is public**, so anyone can see which days someone
practised, which the app must say before the first record is written; and someone who is not
logged in keeps the grid in their browser only, until they log in.

## 5. Data and endpoints (sketch)

- `courses`: one document per plugin (language, description, rhythm, version).
- `lessons`: one per plugin, lesson and version. An older version is archived
  (`current: false`), never deleted.
- `learners`: gains the added courses, the last lesson opened in each, the lessons done and the
  seconds played of the current lesson. This is what the owner's view (§6) will count.
- Reading: a course with its lesson list; one lesson. Writing: add or remove a course; record
  activity; and a course filter on the existing "next exercise" call.

A lesson reserved to buyers would be withheld by the server, text and link alike. An external
link can still be passed on by someone who has it: real protection would need a host that signs
its links. That belongs to the payment work, not to this plan.

## 6. The building and editing interface

Opened from the plugin's page by its owner. It reads and writes the same contract, and can
export the directory of §3.1, so no teacher is locked in.

- **Course:** title, description, language, rhythm; lessons reordered by dragging.
- **Learners:** how many people are at each lesson, from the last lesson each one opened. Counts
  only, never names.
- **Lesson:** Markdown on one side, the real rendering on the other, with the removed elements
  listed.
- **Timecodes:** play the recording, select a phrase, press a key: the current second is
  written as its link. Clicking a phrase plays it, to check.
- **Media:** paste a link; Leksis tests that it plays, reads its duration and says whether
  timecodes will work.
- **Practice:** choose the lesson's sentences in the corpus, or create them from the
  timecoded phrases.
- **Drafts and versions:** nothing is visible until "Publish"; earlier versions can be restored.

Once it exists, the database is the master copy of a course and the importer serves to load a
new one. Until then, Fluens is corrected in the transition dashboard and imported again.

## 7. Order of work

See [the Christmas plan](2026-12-22-christmas.md) (before Christmas, night queue, Alan's tasks).

**After Christmas**

1. The building and editing interface (§6), starting with the lesson text and timecodes.
2. The owner's view of where learners are.
3. Other teachers: who may publish, and certification of their sentences.
4. Lesson texts in other languages, with the interface-as-corpus mechanism.
5. Per-sentence audio in the test, from the timecodes.
6. Paid lessons.

## 8. Decisions: closed on 22 December

1. Recordings: Hugging Face, public dataset (§3.4).
2. Contract: accepted with the amendments of §0.
3. Rhythm: a recommendation.
4. Home page: designed by Leksis, with a banner.
5. Grid: practice counts too, on the learner's PDS.
6. Price: everything free at Christmas (default taken; no payment code exists).
7. DOMPurify: yes (default taken).
