# Notes for the next run

*Opened on 25 December 2026, completed on 26 December with Alan's feedback on v0.50.0. Status: **approved on 26 December**.
Groups 1 to 7 are built. Sections 1 to 4 are the first notes, 5 to 16 the feedback of 26 December, 17 to 19 what came after v0.54.0.*

"Alan" marks what he asked for. "Today" was read in the code on 25 or 26 December; check it again before building.
"To settle" marks what only he can answer.

## Order proposed

Each slice can be deployed alone. One tag per group.

| Group | Slices | Sections |
|---|---|---|
| 1. Finding one's way | menu, then one way back on every screen, then the share button | 3, 4, 5, 6, 15 |
| 2. Courses and accounts | chapters, then free lessons and the account, then learners by name | 7, 8, 9 |
| 3. Languages | keyboards from the record only, then the source language like any other | 10, 11 |
| 4. Exercises | relevance kept secret, then the draw of a gap, then two players on one sentence | 1, 2, 12: **done, v0.57.0** |
| 5. Plugins | "certified" goes, then stars | 13, 14: **done, v0.57.0** |
| 6. Translate | correcting one's own text no longer votes against it: **done, v0.55.0** | 17 |
| 7. Corpora | a JSONL file added to a corpus, then deleting a corpus or a plugin | 18, 19: **done, v0.56.0** |

Not in this run: section 16.

**Needs Alan's explicit word, besides commit, push and tag:** erasing the logged-out learners (9: **given**), publishing Breton's keyboard (10), bringing
back the gaps removed by the automatic rule (1).

## 1. Relevance is said by people, and kept secret

### Alan

- **Only a person sets relevance**, by clicking "something is wrong" and giving the reason. Finding the answer only once the
  translation is shown does not make a gap irrelevant: it may just mean that we were not good enough. How well people
  guess is not a linguistic matter.
- **Relevance is hidden.** It stays in the database, and no client ever has access to it.
- **Why: it will reveal cheaters.** Nobody can consistently find the right answer to irrelevant gaps.
- **So irrelevant gaps are kept**, even though they are not used.

### Today

- Every round moves relevance, and a gap leaves by itself at 0 or less from 6 rounds on (ADR-0034, `scoreAnswer` and
  `nextState` in `apps/api/src/learning/masks.ts`). This replaces ADR-0034 §1 (its relevance column), §4 and §5. Its half win is not questioned.
- Gaps that left are already kept, as `failed`, and one report is enough to remove a gap.
- **Clients receive everything.** `GET /learn/next`, `GET /learn/exercises/:key` and the two routes that add gaps return whole
  masks: `relevance`, `state`, `contested`, and the counts. The answer to a round also gives the gap's `state`.
- **The browser needs some of it**: it chooses the gap (`chooseGap`) and must know which ones were rejected. Removing
  the field `relevance` is therefore not enough: the server has to choose the gap, or refuse a rejected one without saying why.
- The documentation has a public page on relevance, in English and French, with links from other pages.

### To settle

1. If irrelevant gaps are never played, the only evidence is the rounds played before the report, and a gap leaves at the first
   report. Is that enough, or should one be slipped in now and then as a test, without counting for the player's level?
2. Which reasons mean "irrelevant"? Today: another answer fits, the sentence is wrong, the translation is wrong, it can only be
   guessed, the wrong part is hidden. *Proposed:* only "it can only be guessed" serves to notice cheaters. A wrong
   sentence or translation says nothing about who can find the answer.
3. Do the gaps removed by the automatic rule come back? They can be told apart: `failed`, never `contested`. This
   changes data in the database, so it needs Alan's explicit word.
4. What does the documentation still say? *Proposed:* that a report removes a gap, and nothing about cheaters.

## 2. How a new gap is drawn: a lean, never a certainty

### Alan

The leaning at higher levels may be too strong today. Three things can lean as the level rises:

| | Easier | Harder |
|---|---|---|
| The word | shorter | longer |
| How much is hidden | one letter | all letters but one |
| Where the gap is | the end of the word | the beginning: a word is easier to find from its beginning |

- **Around 1000, the leaning is at its maximum**: half of the time the longer word, half of the time all letters but one, half of the
  time the beginning. The other half still varies.
- **Around 0, the same proportions the other way**: one letter, at the end of the word.
- It grows slowly from one to the other.
- **Never deterministic**, at 1000 and above included: every combination stays possible.

### Today

- **Word:** chance proportional to its length to a power, from 0 at level 300 to 2 at 1500 (`longWords`).
- **Letters hidden:** fewer is likelier, at every level (`pickGap`). **Place:** no leaning at all.
- **The strong leaning probably comes from elsewhere: the range.** A new gap is drawn only among those whose starting difficulty is
  within 70 points of the target, and that difficulty depends on the share of the word hidden. Example: level 1000 (target 700),
  sentence rated 500. Only gaps hiding at least 82.5 % of a word's other letters pass, so only words of 7 letters or more, and nearly
  always all letters but one. With nothing in the range, only the closest gaps are left.

  So new weights alone would not give Alan's halves: the range has to change too.

### Proposed, to discuss

Three separate draws, each with *t* = level / 1000, kept between 0 and 1:

| | Level 0 | Level 500 | Level 1000 and above |
|---|---|---|---|
| Hardest choice | 0 % | 25 % | 50 % |
| Easiest choice | 50 % | 25 % | 0 % |
| Any choice, at random | 50 % | 50 % | 50 % |

The random half sometimes falls on the hardest choice too, so its real share is a little above half. All three at their hardest
together: at least 1 time in 8 at level 1000.

### To settle

1. "At its maximum at 1000", but also "the bias can become stronger than this": does it stop at half, or is half a minimum?
   The proposal stops there.
2. At level 0, does the word lean to the shortest one? Alan named only the letter and the place. The table assumes yes.
3. What keeps an exercise at the player's level if the range no longer chooses the gap? *Proposed:* the sentence does.
4. A gap already played, when it fits, comes before any new one, so the leaning would only touch new gaps. Is that enough?
5. Should the starting difficulty count the place and the word's length? Today it only counts the share hidden.

### Keep in mind

- The level is the player's own, not the target, which is 300 lower.
- Names stay nearly excluded, or the "longer word" would often be one. In scripts without spaces a gap is one character:
  none of the three applies.
- The rules are shared by the browser and the server (`packages/types/src/selection.ts`, `segmentation.ts`).
- *Check:* first measure what is drawn today at 0, 500, 1000 and 1500; then the new shares, and the success rate, in the
  simulations of `apps/api/src/learning`. Update "How a gap is made" in both languages.

## 3. The leaderboards are a page of their own

### Alan

- Progress no longer mentions the leaderboards.
- The leaderboards page loses its arrow to the left, which leads back to Progress. It is not a sub-page of Progress.

### Today

- `ProgressPage.tsx` has a link to the leaderboards under its title.
- `LeaderboardsPage.tsx` has the arrow, to `progressPath()`, and an empty space opposite that keeps the title in the middle: both go.
- The side menu already gives the leaderboards their own entry, after Progress. Nothing to change there.

*Proposed:* without the arrow, the title takes the same place and size as on Progress and the other main pages.
*Check:* both pages, on a phone and a wide screen; `apps/web/test/leaderboards.test.ts`.

## 4. Play first, then Translate, then Learn

### Alan

The order becomes **Play, Translate, Learn**, in the side menu and in the switch at the top.

### Today

- Both put Learn first. The order is written twice: `mainEntries` in `apps/web/src/lib/menu.ts`, and `Switch` in
  `apps/web/src/components/Header.tsx`.
- Learn only shows for people who have a course with lessons. That stays: the others see Play, Translate.
- The rest of the side menu: see section 5.

*Check:* with and without a course, on a phone and a wide screen; `apps/web/test/menu.test.ts` expects the old order.

## 5. The side menu: Activity, and a line under the three main screens

### Alan

- Activity gets an entry in the side menu. Today nothing leads to it.
- A horizontal line separates the three main screens from the rest: progress, leaderboards, activity, plugins.

### Today

- Activity is linked from the footer only. `currentEntry` (`apps/web/src/lib/menu.ts`) marks Leaderboards as current while it is open.

*Proposed:* Play, Translate, Learn, **line**, Progress, Leaderboards, Activity, Plugins, Teach, Documentation, **line**, Dictionary. Alan put
the line "after Translate" while Learn still came first; with the order of section 4 it comes after Learn. The footer keeps its link.
*Check:* `menu.test.ts`; with and without a course, on a phone and a wide screen.

## 6. One way back, the same on every screen

### Alan

- The way back is always at the same place, at the top left, and leads to the true parent. No arrow without meaning.
- Learners, Versions, Preview and the editor come back to the main **Teach** screen, not to "Edit the course".
- Check every screen of the app and make them uniform.

### Today

Three forms live side by side: a text link "← Teach", a lone arrow `‹` in a centred bar, and a button in a bar at the bottom.

| Screen | Way back today | Proposed |
|---|---|---|
| Play, Translate (home), Learn, Progress, Activity, Plugins, Teach, Documentation | none | none: they are in the menu |
| Leaderboards | `‹` to Progress | none (section 3) |
| Write, Judge, Yours | `‹` beside the language | "← Translate" |
| A plugin | "← Plugins" | same |
| A corpus; a language of it | its plugin, or Plugins; the corpus | same |
| A lesson | the course, in Learn if it was added | same |
| New course, Add sentences | "← Teach" | same |
| Edit the course | "← Teach" | same |
| Learners | `‹`, in a centred bar, to Edit the course | "← Teach" |
| Versions | to Edit the course | "← Teach" |
| Edit a lesson | to Edit the course | same: the course is its parent |
| Preview | at the bottom right, to the editor | top left: "← Teach", or "← the lesson" from a lesson being edited |
| An earlier version, looked at | at the bottom right, to Versions | top left, "← Versions" |
| An entry of the dictionary | "← Back to search" | same place and look as the others |
| A language, a source, a contributor | none | "← Dictionary" |

- One component, `BackLink`, first thing in `<main>`, always "← name of the parent", aligned with the title. No page draws its own.
- A test goes through every route and fails when a page other than those of the menu has no `BackLink`, or has two.
- The learners' view keeps its band "Preview"; only its button moves.

### To settle

1. From a lesson being edited: back to the course's editor (proposed, since that is where the list of lessons is) or to Teach?

*Check:* every screen, at 375 px and on a wide screen, logged in and out; text waiting to be saved in the editor is still asked about.

## 7. Chapters in a course, instead of "one lesson in n is a review"

### Alan

- `rhythm.reviewEvery` leaves the contract of a course.
- **Chapters** come instead: put between lessons, they do nothing but help to go from one group of lessons to another, such as from week 1
  to week 12 of the Breton course.
- At least 2 chapters among the 9 Breton lessons already published.

### Today

- `reviewEvery` is in `packages/types/src/course.ts`, the editor, `CourseSection.tsx`, the documentation in both languages, the Breton course
  and the test course. It only writes "Review" beside a lesson.
- Lessons are a flat list; their addresses do not depend on their place.

### Proposed

- `chapters: [{ before: <lesson id>, title: { fr: "…" } }]` on the course. A chapter begins at a lesson and goes on until the next one. No
  text, no recording, no address, nothing counted: progress is not touched.
- A published version that still has `reviewEvery` is read and the field ignored, since published versions are never rewritten. A new one that has it is refused.
- Editor: "Add a chapter here" between two lessons; rename, move, remove. A lesson deleted gives its chapter to the next lesson.
- Course page and Learn: the titles of the chapters in the list, and from 2 chapters on, a "Go to" menu at the top.
- Breton: "Sizhun 1" before lesson 1 and "Sizhun 2" before lesson 8, since the lessons are daily. Titles in Breton, whatever the language of
  the interface (Alan, 26 December).

### To settle

1. The titles are settled: in Breton. The course is published in the app: the chapters are added there by Alan, or in the course's files and imported
   if he never edited it in the app. To be checked first.

*Check:* `courses.test.ts`, `editor.test.ts`, `preview.test.ts`; an earlier version with `reviewEvery` still opens.

## 8. Free lessons for everybody, the rest with an account

### Alan

- Adding a course requires an account on Bluesky or another PDS. Without one, a message invites people to log in or create an account, and explains why.
- **Free lessons** are the preview of a course. For now the **first 7** are open without an account. The others need an account, and cost nothing.
- Later, the others will have to be bought.

### Today

- Everything is open: `GET /courses/:plugin/lessons/:lesson` serves any lesson of a public plugin, and `PUT /learn/me/courses/:plugin` accepts
  a browser without an account.
- The server can already check an account, by a token that the person's PDS signs (ADR-0025).

### Proposed

- `freeLessons` on the course, 7 when absent. The server refuses the text and recording's address of the others without an account: hiding
  them in the browser would not be a rule.
- Beyond the free ones: with an account, the lesson opens **once the course is added**, as it will once it is paid for.
- The list shows every lesson, with a lock and "with an account" on the closed ones. A closed lesson opened by its link shows its title,
  the invitation, and comes back to itself after the login.
- Who added a course without an account keeps it and their progress: both go with the account at the first login. Until then, lessons beyond the free ones ask for it.
- `courseAccess` becomes the one place that says who opens what, so that a payment only adds a condition there.

### Known limits

- The recordings are public files on Hugging Face: whoever has the address can listen. No matter while it is free; to solve **before** a course is sold.
- The sentences of the closed lessons stay in ordinary exercises, for everybody.

### To settle

1. With an account but without having added the course: does a closed lesson open? *Proposed:* no, one tap adds it.
2. A course of 7 lessons or fewer is entirely open. *Proposed:* yes.
3. Can the owner change the number, in the editor? *Proposed:* not yet, 7 for all.

*Check:* the routes, not only the pages; the owner; offline; a course added before the change.

## 9. Learners are people with an account

### Alan

- Only connected people can be tracked as learners. No more "Learner 3": always a name.
- The 3 learners shown today are most likely himself, logged out. They must go.

### Today

- One line per browser session that added the course, numbered when it has no account (ADR-0031, ADR-0032).
- The owner's visits are left out only when they are logged in.

### Proposed

- The list, its total and "this week" count accounts only. The numbers (`courseLearnerNumbers`), the rounding of the rating and the text about them go.
- Somebody without an account can no longer add a course (section 8), so no new one appears.
- The numbers already given are erased. **The learner sessions themselves are kept**: they hold somebody's level and progress, and join their
  account if they log in.

### To settle

1. Erasing the numbers: **yes** (Alan, 26 December). It cannot be undone, and changes nothing for anybody.
2. **The activity page has the same weakness**: "people" counts logged-out browsers too (12 this week, some of them surely Alan). Count
   accounts only, or show both apart? *Proposed:* both apart. It also matters for what an investor is shown.
3. Hiding one's name from the owners of courses: does the choice stay? *Proposed:* no, since "always their names", but the message of
   section 8 says so before the course is added, and removing the course takes the name away.

*Check:* `learners.test.ts` in the API and the web app; amends ADR-0031 and ADR-0032; the privacy page.

## 10. A keyboard comes from the language's record, or there is none

### Alan

- The only virtual keyboard accepted is one published on the language's record, where it can be discussed.
- Delete all that gives Breton a keyboard from elsewhere. Then perhaps publish Breton's record again with a layout.

### Today

- Four keyboards are written in the code, `BUILT_IN` in `apps/web/src/lib/virtual-keyboard.ts`: **Breton, French, Russian and Ukrainian**. They answer when
  the record has none.
- Breton's record has no keyboard. It belongs to Alan's own account.

### Proposed

- Delete the four, since the rule is the same for all. A language without a keyboard on its record has no keyboard button; the phone's own keyboard serves.
- **In this order**, so that nobody loses theirs: Alan publishes the layouts he wants, then the code goes.
- The keyboards window of the language's page already proposes the built-in layout when one is added, so publishing Breton's takes one tap today.
  Once the code is gone it proposes nothing: one more reason for this order. Breton's present layout: `c'h ch zh ñ ù ê é è ü ' -` /
  `a z e r t y u i o p` / `q s d f g h j k l m` / `w x c v b n`.

### To settle

1. Does Alan publish it himself from the language's page (proposed: the record is his, and nothing is published in his name), and does he
   want to do the same for French, Russian and Ukrainian?

*Check:* `keyboards.test.ts`; the documentation page on keyboards; Play in Breton before and after.

## 11. The source language of a corpus is a language like the others

### Alan

- The texts of the interface corpus cannot be corrected in English or in French. The source must not be a different kind of thing from its translations.
- Improving a text in its own language is **translating it into a better version of that language**: the same act, the same data.

### Today

Seen on the live site on 26 December, logged out:

- **English:** it can be corrected, but the way is hidden: Plugins, Leksis interface, English, "See the sentences", then a sentence. There is
  no "Translate" button. In Translate, the English card says "0 to write, 0 to judge", and Judge never offers a sentence.
- **French:** Judge offers the sentences, with "Write a better one". Nothing seemed blocked **up to sending**, which was not tried.
- In the code the source is apart in many places: `sourceLanguage` decides that an edition is complete and has nothing to judge, that a
  line has no `from`, what the numbers of a corpus are counted on, and which buttons show.

### Proposed

1. **What people see.** Every language of a corpus has the same buttons, states, and place in Write and Judge. Imported source texts are "to verify" like the
   others. "The language of the original sentences" stays as a piece of information.
2. **What is stored.** A version of a source text names what it was written from, as a translation does: the former text, in the same language.
3. **What stays apart, and must:** the list of the corpus's addresses, which has to come from somewhere, and one rule: when the source changes, its
   translations are to verify again.
4. The app's own texts keep their rule: a text that loses `{{count}}` is refused.

### To settle

1. When a source text is corrected, all its translations go back "to verify", in every language. For a spelling mistake that is a lot. Should the person
   be able to say "same meaning", so that they stay as they are? *Proposed:* yes, and a vote against that version can undo it.
2. For French: answered on 26 December. "The French and English translations of the interface (plugins/translate interface) are not translatable,
   the interface does not show the button to judge, or write new translations." So the fault is that the buttons are missing on the page of
   the interface plugin and in Translate, **for both languages**. To reproduce signed in, with a stand-in account.

*Check:* `CONTRIBUTIONS_TEST_DB`; the same path in English and French, signed in with a stand-in account, up to the text shown in the app; the size of
the work on FLORES (204 languages for one source).

## 12. Two players on one sentence: it is reserved for a minute

### Alan

- Like a train ticket: once drawn, a sentence is out of reach for the others until it is played. After 1 minute without news from the
  browser, it is free again. It also makes the system create new gaps.

### Today

- Nothing is reserved. When two answers arrive together, the second is worked out again from the first one's result: nothing is lost, but both played against the same rating.
- Rounds are also fetched ahead for offline play, and stay in the browser for hours.

### Proposed

- The reservation is on the **gap**, not the whole sentence: another player who draws the sentence gets another gap, or a new one. This is
  what creates new gaps.
- Kept 60 seconds, freed by the answer, a skip, or the time. In the database, with a time after which it no longer counts.
- An answer that comes after the minute still counts: a slow player loses nothing.
- Rounds kept for offline play reserve nothing.
- If everything is reserved, a reserved one is given rather than nothing.

### To settle

1. The gap (proposed) or the whole sentence? In a small corpus, reserving whole sentences would soon leave nothing to play.

*Check:* `ROUNDS_TEST_DB` with two learners at once; the time taken by `GET /learn/next`.

## 13. "Certified" goes

### Alan

- Useless: he alone can publish, and all that is published has to respect the terms of use anyway.

### Today

- `certified` is on `plugins` and `corpora`, always true. It gives a badge, a filter in Plugins, a sentence on the plugin's page, and decides what ordinary play draws from.

*Proposed:* remove the badge, the filter, the texts, the documentation and the conditions. What ordinary play draws from is then "public, and not a
reference corpus". The field stays in the database, unread: nothing to migrate. When others can publish, the word is **approved by Alan**, before
publication, and it will be its own decision. Amends ADR-0022 §10.

## 14. Stars on plugins with lessons

### Alan

- Stars, above all for plugins with lessons, given by connected people only.

### Proposed

- 1 to 5 stars, from somebody who **added the course**, one per account, changed or taken back at any time. Never the owner.
- A public record on the person's own PDS, `eu.leksis.rating`, like votes and comments: the index only copies it.
- The plugin's page and its card show the mean and the number. Under 3 ratings, the number only: one person would otherwise decide.

### To settle

1. Stars alone, or with a few words? *Proposed:* stars alone. Words need somebody to moderate them.
2. From how many lessons finished? *Proposed:* 1, so that a course is not judged before it is opened.

## 15. A button to share a course or a plugin

### Alan

- A share button on plugins, and above all on courses.

### Today

- There is none. The address of a plugin or a lesson can be copied from the browser and works logged out.
- A link shared on Bluesky or WhatsApp shows no title nor picture of its own: every page is the same file for the robots that read them.

### Proposed

1. The button, on the plugin's page, in Learn and on a lesson: the phone's own share sheet, or else "Copy the link", which says once it is done.
   What is shared: the title and the address, nothing about the person.
2. The preview of the link: title, description and picture of the course. The server has to answer these robots with a page of their own, which
   may touch `Caddyfile`: **Alan's word is needed** for that file.

*Check:* a phone, a computer, a browser that refuses the clipboard. The text of the course is in its own language, the rest in the interface's.

## 16. Later, not in this run

- **Reports of a bad plugin**: they need somebody to answer them.
- **Publishing opened to others, and paid**, to pay for the reviews; less or nothing for smaller languages. Nothing is published without Alan's
  explicit approval.
- **Payments**, with Stripe.
- **Paying translators**, bounties, prizes for landmarks; **selling translations**.
- **The dictionary on its own site** (dictionary.leksis.eu, catholicon.leksis.eu), once its contradictions with the learning app are settled.

They are described on the "Leksis" board, with the decisions to take.

## 17. Correcting one's own text is not a vote against it

### Alan

- Somebody may propose several versions of a sentence that they all find valid. So a correction of one's own text must not count as a vote
  against the former one (26 December, on v0.54.0).
- Agreed as built: when even the best version is below 0, it is still shown and judged, and exercises do not use it.

### Today

- Sending a correction votes against the text corrected, one's own included (`at.fix` in `apps/web/src/components/TranslateWrite.tsx`; ADR-0044 §7).

### Proposed

- When the text corrected is one's own, no vote is sent: both versions stay, each with its author's vote for it. When it is somebody else's, nothing changes.
- To replace a text that is simply wrong, its author removes it: "Remove", in Judge. At equal scores the older version is the one shown, so a
  corrected typo stays on screen until then.

### To settle

1. After a correction of one's own text, should the page offer to remove the former one? **Alan: yes**, as a choice, never by itself.

*Check:* `translate.test.ts`; testset row on corrections in `leksis-testset`; "Correcting a text" in the documentation, both languages; amends ADR-0044 §7.

## 18. A JSONL file added to a corpus

### Alan

- "I like to have the possibility to add a full JSONL file to translate all the sentences from a given corpus": for instance the languages of the starter
  pack translated since it was added (26 December).

## 19. Deleting a corpus or a plugin

### Alan

- "There is no way to delete a corpus if something is wrong": one could not take the starter pack out and add it again with its new languages (26 December).
- Deleting asks first, and says what goes with it. The points people earned stay, as with one sentence.
