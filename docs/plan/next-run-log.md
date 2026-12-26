# Log of the next run

## Alan's permissions (26 December 2026, 1:30)

His words: "Yes, you can go commit everything, release the changes tomorrow morning, and also stop gracefully the other scheduled tasks
that are running tonight." To "may I erase the numbers of logged-out learners from your course's list?": "Yes." On the Breton chapters: "No, in Breton".

What the run may do:
- Build groups 1, 2 and 3, in this order, and take the proposed defaults of the plan.
- Commit and push to master, after the checks of each commit.
- One release tag on 26 December between 8:00 and 12:00, once the gate has passed, with the groups that are finished.
- Erase the documents of `courseLearnerNumbers`, and nothing else, as part of that release.

Not covered: groups 4 and 5; publishing a keyboard or any record; removing the built-in keyboards (section 10) before Alan has published
Breton's; server files; any other deletion.

## Progress

- 26 December, 3:56: started. 5-hour window at 0 %, week at 53 %. The keep-awake tool is not in this session.
- **The preview servers need Alan's approval** (`stand-in-pds` and `web` were both refused, nobody to ask). Nothing can be seen in a browser,
  so **no tag and no release this run**: commits stay on master. Checked instead: types, lint, the tests that render the pages, the database suites.
- Section 3 (leaderboards): built.
- Sections 4 (order Play, Translate, Learn) and 5 (Activity, lines in the menu): committed and pushed, rendered tests in both languages.
- Section 6 (one way back): component `BackLink`, one text `nav.back`, checked on every address by `apps/web/test/preview.test.ts`. Defaults taken:
  an edited lesson leads back to the course's editor; from Play, Write/Judge/Yours lead back to the exercise ("← Breton exercise"); in a preview the
  way back is in the band at the top, and a previewed lesson keeps the learner's own; "Edit the course" no longer has a button from the preview.
- Working method: `scratchpad/webtests.py` runs the web tests in three processes; the API tests take over two minutes, run them in the background.
- Section 15 (sharing): built, without server files. `lib/share.ts`, `ShareButton`. Defaults: the phone's sheet on touch screens, the link copied elsewhere,
  the link shown when the browser refuses; from Learn the course's page is shared; nothing on private plugins and previews. **Left for Alan:** the preview
  of a shared link (title, picture) needs a page made by the server for robots, hence probably a rule in `Caddyfile`.
- **Group 1 is finished** (3, 4, 5, 6, 15). Next: group 2, section 7 (chapters). First check whether the live Breton course was edited in the app.
- **Section 7 (chapters): built.** The live Breton course is still at its first import (revision 1, 1.0.1), so nobody edited it in the app: "Sizhun 1" and
  "Sizhun 2" are in its files (1.0.2) and the import of the next release adds them. Defaults: a chapter is a row of the editor's list, "+ Chapter"
  beside a lesson; a chapter without a lesson disappears; the "Go to" menu is a list to choose from. Amends ADR-0023; testset row K-30.
- **Section 8 (free lessons): built.** ADR-0039, `apps/api/src/courses/access.ts`, tested on the routes with `EDITOR_TEST_DB`; testset row K-31. Defaults: 7 for every
  course, not in the file format nor the editor; an account must also add the course; a course added earlier without an account stays; the message
  before adding already says that the owner sees the name of the account.
- **Section 9 (learners by name): built.** ADR-0039 §6 to §9, amends 0031, 0032 and 0035. The numbers are erased by `db:init` at the next deploy
  (`eraseLearnerNumbers`: the documents of `courseLearnerNumbers` only; tried on a scratch database, **not yet run on production**, since nothing is
  released). Defaults: an account not in use now is counted without a line; whoever had hidden the name, or never agreed to it, is counted
  without a line until they add the course again; on the activity page all figures are about accounts, and browsers without one are one figure of the week.
- **Section 11 (the source language like the others): built.** ADR-0040, testset row T-21. The fault: the pages of a corpus offered to write only, so French,
  every text written, had no button, and English was left out on purpose. It did not depend on being signed in. A new test shows it on the former pages, and both
  languages now have "Judge", then "Translate" as soon as a text is missing. Defaults: "The meaning is the same" is unticked at first, and offered for originals only;
  the interface's English is "to verify" like its French, the originals of the other corpora stay as their files say. One correction with 204 languages of
  600 sentences each: about 0.1 s. **For Alan:** `eu.leksis.segment` has a new optional field, so the lexicon is to be published again.
- **Groups 1, 2 and 3 are on master, not released** (no browser this run). Next: Alan, or a run with him present: see the screens,
  write the CHANGELOG section and the version, the tag. The `web` server was asked for again at 4:45 and refused.
- Full checks: web 619 pass, API 197 pass, the eight database suites pass, types and lint, and `docker compose build api web` builds.
- The shared board: pages "How Leksis works" and "State and roadmap" corrected, one line in the log.

## 26 December, with Alan

- His answers changed four of the defaults above: the number of free lessons is the author's; no hidden names, and courses added without an account are taken off
  (`removeCoursesWithoutAccount`, tried on a copy of the local database: 15 browsers); without an account the activity page tells sessions and languages only; no
  "The meaning is the same". The built-in keyboards are gone, Breton's too.
- Screens seen with the stand-in accounts on that copy, computer and 375 px, English and French: activity, the course editor, versions, learners, the course and a closed lesson
  logged out, Play in Breton, rewriting an original, a new keyboard.
- Asked for next: a corpus editor in Teach (see the sentences, remove some); there is no screen to add a plugin from files, only the import commands.
- **v0.51.0 is live** (11:17): 4 browsers' course additions and the numbers of 1 course erased; 7 of 9 lessons open; no keyboard for Breton.
- The corpus editor is built (ADR-0041), tried on a copy of the local database with an import of the files in between. Alan approved its release, v0.52.0.
- The lexicons wait for the app password of `lexicons.leksis.eu`, which Alan puts in `.env.local`.
