# ADR-0025 — Verified accounts, and the course editor

- **Status:** **Accepted** on 2026-12-23. Built: the account check and a first version of the editor.
- **Date:** 2026-12-23
- **Deciders:** Alan Kersaudy (a first version of the editor, 22 December). The choices below were made
  in the build.
- **Amends:** ADR-0002 ("the API is never in the auth path"), ADR-0022 §9 (a private plugin's lessons
  are closed to everyone), ADR-0023 (its last consequence: a corpus import no longer writes over a
  plugin title set in the app).

## Context

Until now the API wrote nothing on behalf of an account, so it never had to know who was calling.
The editor changes that: only a plugin's owner may read its drafts or publish. A DID sent by the
browser proves nothing: anyone can send any.

## Decision

### Who is calling

1. **AT Protocol service auth.** The browser asks its own PDS for a token
   (`com.atproto.server.getServiceAuth`), signed with the account's key; the API verifies it. No
   session, cookie or secret is added to the server, and the API never sees the account's own tokens.
   Login stays entirely in the browser (ADR-0002).
2. **Verified with the maintained packages** (`@atproto/xrpc-server`, `@atproto/identity`), in one
   place, `apps/api/src/account/verify.ts`: audience, method, expiry, and the signature against the key
   of the account's DID document. Added on top: only a plain account DID, five minutes of life at most,
   and **one use per token**. Identity lookups have a bounded size, time and number
   (`apps/api/src/account/identity.ts`).
3. **The audience is `did:web:leksis.eu`** and each route has its own method
   (`ACCOUNT_METHODS`). Nothing has to be published for this: a PDS signs for any audience, and only
   our API reads it as its own name. No setting is needed on the server.
4. **The permission already granted covers it** (`transition:generic`), so nobody logs in again.
5. **A token is never kept, logged or put in an address.** The browser asks for a new one for each
   request.

### Used for

6. Every read and write of the editor, and the lessons of a private plugin for its owner. Everything
   else stays as it was: public reads need no account, and a learner session is attached to none
   (ADR-0024).

### The editor

7. **A working copy is the published course with the drafts over it.** A draft is one document per
   lesson, and one for the fields of the course. A draft equal to what is published is removed; a new
   lesson is a new id in the list of lessons.
8. **A save says which content it started from**, by a tag computed from that content. If the stored
   one is different, nothing is written and the answer carries it: the writer chooses. Saving the same
   content twice is not a conflict, so a save whose answer was lost can be repeated.
9. **The browser keeps every change until the server has it**, per account and per tab. A reload, a lost
   connection or an expired login loses no text.
10. **Publishing publishes what was checked.** The check returns the tag of the whole working copy;
    publishing with another one is refused. It uses the importer's validator, sanitiser and publishing
    function, raises the last number of the version, and removes the drafts in the same transaction.
11. **The course's title is the plugin's title** once published from the app, and a corpus import then
    leaves it alone (`titleFromApp`).
12. **The link to a recording is tested in the browser, never fetched by the API**, which would otherwise
    request any address somebody types.

Left for later: creating sentences from moments of a recording and starting a course in the app (both done, see the
amendments below), and several teachers for one plugin.

## Amendment — 2026-12-23: a deleted lesson's name

Item E4 of `docs/plan/night/QUEUE-2026-12-23.md`. The editor offered the number after the highest one in the course, so
a new lesson could take the name of a deleted one, with its links and its learners' "done".

- **A name once published is retired when a publication takes its lesson out.** It is read from `lessons`, which never
  loses one, so lessons deleted before this change count.
- **Refused in three places**: the field for the name, the save (400), and the check before publication
  (`retired-lesson`), for a draft that already held one.
- **Until the publication, the lesson taken out can come back**, as it was, by adding its name again; the page says so.
  The number offered passes over it. A name that was never published is free again after a publication or a discard.
- The importer is not concerned: a teacher's folder may bring a lesson back under its own `id`.

## Amendment — 2026-12-23: the learners' view

Item E6 of `docs/plan/night/QUEUE-2026-12-23.md`. The owner opens the draft as a learner will see it, at
`/plugins/<plugin>/preview`, from the course and from each lesson of the editor.

- **It is the learners' own pages** (the course, Learn, a lesson, Play limited to the course), not copies. They take
  everything that reads or writes progress from one place (`useLearner`); the preview gives them another learner.
- **That learner is new, has added the course, and lives in the memory of the page.** They finish lessons and answer
  exercises by the same rules, at the starting level. Nothing is written in the browser, on the server or on the account,
  and a reload starts again. Reports, votes, levels and practice days are left out: they would count for everybody.
- **Three routes under `/editor`** serve the draft, assembled as a publication would, to the verified owner alone. An
  exercise is drawn by the same code as Play, which now writes what was given only afterwards; the answer is judged in the
  browser, as offline.
- **The way back** is the same page of the editor, at the same place, text language and selection.
- Not shown: what surrounds a course on its plugin's page (summary, corpora), which a draft does not change.

## Amendment — 2026-12-23: going back to an earlier version

Item E6 of `docs/plan/night/QUEUE-2026-12-23.md`. The owner sees every publication at `/plugins/<plugin>/versions`: number,
date, what changed since the one before. Each opens in the learners' view (`/versions/<n>`, `?revision=` on its routes).

- **Bringing a version back fills the draft**, with what differs from the published course, and nothing else is written. It is
  then checked and published as a new version: no revision or lesson text is rewritten or deleted.
- **It replaces the whole draft, never unknowingly.** The page says so when there are unpublished changes, and the request
  names the draft it saw by its tag: one changed since is not replaced (409). An editor open in another tab meets the
  usual conflict at its next save.
- **A deleted lesson comes back as the same lesson.** Its draft is marked `restored`, which only this route starts: its name is
  then not retired, at the save or at the check. Address and learners' progress are kept, both going by that name. The mark
  goes with the draft: without a publication, the name is retired again. A new lesson still cannot take it.
- **Every version can come back, those published before this change included**: `courseRevisions` and `lessons` have held them
  whole since the first course (ADR-0023), imports too. Several imports may share one number: the page then adds which
  publication it was.
- **Not in a version**: the file of a recording (only its link), and the corpus. A sentence gone from the corpus stops the
  publication, by the usual check. If two lessons had the same name before it was reserved, the version's takes the address.
- Publishing a version brought back makes the app's copy the reference, as any publication from the editor (ADR-0023 §12).

## Amendment — 2026-12-23: starting a course

Item E6 of `docs/plan/night/QUEUE-2026-12-23.md`. From Plugins, a title, the language taught, the languages of the texts and an
address open the editor on an empty draft (`/new-course`, `POST /editor`).

- **Who may: the accounts that may upload (ADR-0022 §10)**, by the same setting, `CORPUS_UPLOADERS`, asked of the public directory
  and remembered ten minutes. It is asked again at the first publication, which certifies the plugin like everything these accounts
  upload. If the directory does not answer, the answer is "try again" (503), not a refusal.
- **An account counts as hosted here only when our server confirms it.** For a `pds:<origin>` entry of the setting, the PDS at that
  origin is asked (`com.atproto.sync.getRepoStatus`): the answer must be about that account, and say it is active. Without a clear
  answer in five seconds, nobody is allowed (503, "try again"; an import stops and says so). Accounts the setting names are not asked
  about. This holds because accounts on `pds.leksis.eu` are created by its operator only: were sign-up opened there, the entry
  would have to leave the setting first.
- Whether to open this to every account is left to Alan.
- **An unpublished course is its drafts, and nothing else.** The course's draft names its `owner`; no `plugins` or `courses`
  document exists before the first publication, so no public route can show it, and anybody else is told it does not exist (404).
- **An address is refused** when it has a course, a draft, a lesson or a revision, past ones included; when its plugin or a corpus
  of that name is another account's; and when it is `leksis` or starts with `leksis-`. It is taken in one transaction, exclusive on
  drafts and plugins, so two requests at once make one course.
- **One's own plugin without a course may receive one**, and its sentences with it. Without a corpus, a course has lessons and no
  practice; `import-corpus` by the same account adds one later, under the same name.
- **Importers keep off**: a course in files meets the draft and is not published, as before; a corpus of another account at that
  address is refused, and nothing of it is written.
- **Deleting is for a course never published**, and frees its address. It names the draft it saw by its tag, like discarding, which
  is refused here: it would delete the course. A published course cannot be deleted.
- **Limits** (`COURSE_LIMITS`), chosen by default: 5 unpublished courses, 20 courses per account, 20 million characters of
  drafts per course. A text made shorter is always saved.

## Amendment — 2026-12-23: sentences from a recording

Item E6 of `docs/plan/night/QUEUE-2026-12-23.md`, after `docs/plan/2026-12-22-plugin-interface.md` §6: "choose the lesson's
sentences in the corpus, or create them from the timecoded phrases". In the editor of a lesson with a recording, the author marks a
start and an end, or takes a moment of the text, then writes the sentence and its translations. No transcription, no outside
service; the recording and the text are never changed.

- **They are content of the lesson**: `sentences`, a list of `{ id, start, end, text, translations? }`, in the draft, the check,
  `course.json` and each version. A lesson without any keeps the key it had. `formatVersion` stays 1: the field is optional.
- **The `id` is the sentence; its address follows it.** The browser picks it at random. The publication gives a new `id` the address
  after the highest ever given, and finds the others in `segments` (`origin.sentence`), which are archived, never deleted. So a
  sentence corrected, moved, taken out or brought back with an earlier version keeps its address, and none is reused.
- **A corpus of their own, `<plugin>-lessons`** (`corpora.fromLessons`), written in the transaction of the publication. Not the
  plugin's own corpus: an import archives what its files do not hold, and would remove them. The importer refuses this corpus; a
  publication is refused if another corpus has that name. A course without a corpus gets one this way.
- **A lesson practises them in addition to `practice`** (`lessons.recorded`, derived at the publication).
- **What people wrote on them stays**, as with an import: a sentence somebody corrected or translated remains in its corpus when
  the author changes it or takes it out of the lesson.
- **The learners' view and earlier versions play them from the content**, with nothing written.
- **The check** stops a sentence that ends before it starts, ends after the recording, is in a lesson without one, or shares its
  `id`. Two that overlap, or a sentence written twice, are warnings: two voices may speak at once. When the recording is
  replaced, the author is asked to hear them again; nothing is shifted.
- **Limits**: 300 per lesson, 2,000 characters per text.
- **Not built**: hearing the sentence in its exercise, which the plan puts later (§7, "Per-sentence audio in the test"). The moment
  is kept in the lesson for it.

## Consequences

- Discarding removes the drafts for good: they were never published, so there is no version to keep.
- A text the browser could not save is in that browser only, until it opens the editor again.
- Each of these requests costs one more, to the account's PDS.
- If the directory of accounts (`plc.directory`) cannot be reached and a key is not remembered (ten
  minutes to an hour), the answer is "try again", not a refusal.
- Used tokens are remembered in the API's memory: after a restart, one still valid could be used
  again, for a minute. There is one API process.
- A replaced key may be accepted for up to an hour.
- For development, `scripts/stand-in-pds.mjs` signs real tokens for invented accounts. The API believes
  it only when started with `DEV_PLC_URL`, which it ignores in production; the script is in neither
  image.
