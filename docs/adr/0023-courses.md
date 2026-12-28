# ADR-0023 — Courses: lessons in a plugin, practice on the learner's PDS

- **Status:** **Accepted** on 2026-12-22. The contract is built; the lesson page, the course in the
  app, the activity grid and the editor follow.
- **Amended by:** [ADR-0024](0024-progress-follows-the-account.md) (decision 14 and the default on what
  is added: levels, courses and finished lessons follow the account);
  [ADR-0025](0025-verified-accounts-and-the-course-editor.md) (a corpus import keeps a plugin title set
  in the app); [ADR-0052](0052-the-welcome-and-the-first-steps.md) (who sees Learn, and what practising a lesson takes).
- **Date:** 2026-12-22
- **Deciders:** Alan Kersaudy
- **Amends:** ADR-0022 decisions 9 (play is never chosen by plugin) and 18 (no progress records on
  the PDS), and its "media and lessons arrive with paid plugins".
- **Source:** `docs/plan/2026-12-22-plugin-interface.md`, accepted by Alan on 22 December, and his
  request the same evening for a first version of the editor.

## Context

A plugin could only supply sentences. A teacher also explains, in a text and a recording, in an
order and at a rhythm. The contract must let any teacher publish a method, without a command line in
the end, and without running anything of theirs in the app.

## Decision

### The course

1. **A plugin may carry one course**: metadata, a rhythm and an ordered list of lessons. A lesson is
   a text per language, and optionally a recording and the sentences it introduces.
2. **A course is data, never code.** An unknown field is an error, so a misspelt one is never
   ignored in silence.
3. **A rhythm is a recommendation.** Every lesson is always open. Leksis designs how a due lesson is
   announced on the home page (a banner), the same way for every plugin.
4. **A recording is a direct https link to a file**, played by the app. Its host must accept partial
   requests and allow other sites to read it. No embedded player. Recordings are taken as correct.
5. **"Practise" inside an added course draws from the lessons done.** Everywhere else play is still
   never chosen by plugin.

### One way to show a text

6. **Texts are stored exactly as written and cleaned when shown**, always through
   `packages/course`: `marked`, then DOMPurify, then the links are read. The importer, the lesson
   page, the editor's preview and the server run the same code with the same settings
   (`COURSE_SANITIZE_CONFIG`); only the DOM differs (the browser's, or jsdom).
7. **Everything removed is listed**, with its lesson: scripts, event attributes, frames, embedded
   media, forms, `<style>` blocks, and what the HTML parser itself would drop.
8. **Timecodes are links in the text**: `#59`, `#215.5`. `lesson:13` links to a lesson, and
   `lesson:13#59` to a moment of it. Every id in a text is prefixed, so a heading called "59" is
   not second 59.
9. **One validator**, in `packages/types` (`courseShapeIssues`, `courseContentIssues`), called
   through `checkCourse`. An error stops publication; a warning does not.

### Where a course lives

| Collection | Holds |
|---|---|
| `courses` | the published course of a plugin, key = plugin id: metadata, ordered lesson keys, revision number, who published it and from where (`source`) |
| `lessons` | one document per lesson text ever published, content-addressed; superseded ones keep `current: false` |
| `courseRevisions` | every publication, never rewritten: what restoring an earlier version will read |
| `courseDrafts` | unpublished work: one document for the course, one per lesson being edited |

10. **The owner is the plugin's `ownerDID`.** Only the owner publishes; the check is in the same
    transaction as the write. The editor must verify the account on the server for every write and
    every draft read.
11. **Drafts have their own collection**, which no public route reads, so a query on `courses` or
    `lessons` cannot return one by mistake. A draft may be incomplete; it is validated at
    publication.
12. **The database is the master copy once a course is edited in the app.** An import leaves a
    course alone when its current revision came from the app, or when it has a draft. It then ends
    normally, so that a deploy does not fail. There is no option to override this.
13. **Importer and editor publish through one function** (`publishCourse`): all or nothing, nothing
    deleted, nothing written when nothing changed.

### Practice on the PDS

14. **One `eu.leksis.practice` record per day** on the learner's own PDS, key = the date in their
    time zone: exercises answered, lessons opened, and whether each recording was listened to in
    full. The browser writes and reads it; the server does not index it. Ratings and attempts stay
    in ArangoDB.
15. **A PDS is public**, so the app says so before the first record is written. Logged out, the grid
    stays in the browser.

## Defaults taken in the build

- **`style` attributes keep only the look of text** (colour, alignment, font, spacing, size,
  borders), and **`class` is removed**: with the app's own classes or `position: fixed`, a text could
  cover the app. The plan named only `<style>` blocks.
- Links are `https`, `http`, `mailto`, `tel`, `lesson:` or `#…`; images are `https` only. Relative
  addresses are removed and listed.
- `course.json` may give a `title` per language (else the plugin's title is used) and gives the
  `description` as the path of a Markdown file, like the lesson texts.
- `media.duration` is required: "listened in full" and the timecode check depend on it.
- A lesson missing in one of the text languages is a warning.
- A course whose plugin does not exist yet creates it, if the course has a title.
- **The lesson due** is the first one not done after the last one finished, so a learner who starts at
  lesson 5 goes on to 6; those skipped come at the end. Days missed do not add up. With a single
  course added, it is announced whatever language is studied.
- **Practice needs a finished lesson.** Before that nothing is drawn, rather than sentences the learner
  has not met. Every sentence of a pool comes round before any comes back (within the last 80 rounds
  of the language), so a lesson of four sentences can be practised, and none is left out for being far
  from the learner's level.
- **Practising by course is refused** (403) when the learner has not added it, and a private plugin's
  course cannot be added: its sentences stay reachable at random only.
- **The notice is per account.** An account that already has practice records agreed on another
  device, and is not asked again. Refusing keeps new days in the browser, and can be changed on the
  progress page.
- **Rounds are added, never replaced.** The browser holds only the part of a day not saved yet, and
  writes on condition that the record has not changed since it was read (`swapRecord`). Days done
  logged out join the first account to connect in that browser, then the last one connected, as
  its levels do (ADR-0024); that account still has to agree before they are published.
- **An exercise counts when its verdict is final**, "I don't know" included. A lesson already finished
  fills its square again when its recording is heard in full in one sitting.
- **A streak is not broken by a day that is not over.** At zero, the home page shows nothing.
- ~~**What is added belongs to the learner session**, as ratings do. It follows someone to a second
  device only once a learner can be tied to an account (open since ADR-0022).~~ See ADR-0024.

## Consequences

- Whoever displays `lessons[].text` without `packages/course` opens a hole. No route should serve it
  as HTML.
- The API image gains jsdom, needed to run DOMPurify on a server.
- A deploy imports with `--skip-media`: a file host being down must not stop a release.
- A corpus import still refreshes its plugin's title and summary. The editor's title belongs to the
  course, so the two do not collide.
- **Practice days are not contributions**: `/user/…` neither lists nor counts them, and "Delete all my
  records" leaves them. They are removed from the progress page, which brings them back into the
  browser.
- A paid lesson would be withheld by the server; that belongs to the payment work.

## Amendment — 2026-12-23: Learn, Play and the side menu

Ordered by Alan Kersaudy on 2026-12-23 (`docs/plan/night/QUEUE-2026-12-23.md`, item D9; drawings
`mockups-2026-12-23/4-side-menu-*.png`, 3A and 3D). Points marked (default) were taken in the build.

1. **A side menu replaces the tabs**: Learn, Play, Progress, Plugins, Docs, then Dictionary and the interface
   language; the theme follows (default). On a phone the account is in the menu; from 640 px it stays in the
   header (default). From 1280 px the menu is always open beside the page (default).
2. **Learn is the lessons, at `/learn`; Play is the exercises, at `/`.** Links to `/?study=` and `/store/…` keep
   working. Learn and the switch show only to people who added a course.
3. **The banner on the home page is replaced by Learn** (point 3 of the decision): the lesson to take next,
   with the day its rhythm recommends. `dismissedOn` stays in the contract and is no longer set.
4. **Learn opens on the course whose lesson was opened last.** A chosen language shows its course, or says there
   is none; with several courses a list switches (default).
5. **Finishing a lesson by hand leads to Play**, on the finished lessons of the course, or on the language at
   large if the course is not added or the lesson has no sentence (default). Hearing a recording to its end
   finishes the lesson without leaving it, since the learner may still be reading: a button leads to Play
   (default).
6. **"My library" is the courses added** (default): no other plugin can be added.

## Amendment — 2026-12-26: chapters replace the review lessons

Ordered by Alan Kersaudy (`docs/plan/next-run.md`, section 7).

1. **A chapter is a heading over lessons**: `chapters: [{ before: <lesson id>, title }]` on the course. It begins at a
   lesson and goes on until the next one. It has no text, no recording and no address, and progress ignores it.
2. **`rhythm.reviewEvery` leaves the format.** A new version that has it is refused; published versions are never
   rewritten, so an earlier one is read and the field ignored, also when it is brought back as a draft.
3. **The course page and Learn show the headings**, with a "Go to" menu from two chapters on.
4. **In the editor a chapter is a row of the list** (default): a lesson moved by one step goes into the next chapter
   before it passes the lessons there, a chapter left without a lesson disappears, and the only lesson of a chapter
   takes it along when it is moved.

## Amendment — 2026-12-23: the Store becomes Plugins

Ordered by Alan Kersaudy on 2026-12-23 (`docs/plan/night/QUEUE-2026-12-23.md`, item E2).

1. **The page, its addresses and the docs say Plugins**: `/plugins`, `/plugins/<plugin>`, and under it
   `/lesson/<id>` and `/edit`. In French, "Extensions".
2. **Every `/store…` address opens the same page**, with its query and its second of a recording. The app rewrites
   it when it starts, and still reads it from the browser's history or a link in a text (default).
3. **Nothing stored or served changes its name**: API routes, collections, record types, and the i18n keys
   (`store.*`), which are the labels of the interface corpus.
