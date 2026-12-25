# Plan: public by default, never disconnected, and what relevance means

*25 December 2026. Status: **approved by Alan on 25 December**. **Released** from v0.42.0 to
v0.50.0: every group, A3, G3 and E4 included. Left: E2 is to be imported on the server by Alan, E3 waits for the rights holders.
It follows Alan's feedback after v0.41.0.*

Each slice leaves master deployable and is committed on Alan's word. A tag comes at the end of a group (A to H), after
the testset pass and the local `docker compose build`.

## Decisions

| # | Question | Answer |
|---|---|---|
| Q1 | Sessions end after 2 weeks at most while the browser is the only client (AT Protocol rule). Let our server hold a signing key, so that they can last as long as they are used? | **Settled:** yes, as slice A3, after the rest of group A |
| Q2 | Someone plays logged out, then logs in to an account that already has Leksis data | **Settled:** the local play is dropped, since someone else may have played on that machine. The login screen says so first |
| Q3 | Tell existing users before they become public? | **Settled:** no notice. Alan is the only user, and people know that what is on a PDS is public |
| Q4 | "Half the points" for finding it with the translation after a real try | Proposed: half of what a first-try win would have given, for the learner and for the gap |
| Q5 | No option to be left out of leaderboards: what about someone who asks to be? | Proposed: deleting their Leksis data removes them. That way out must exist and work |
| Q6 | The rights to the two Breton books | **Waiting.** The written permission is for the wiki. Not imported until the rights holders agree to this use |

## A. Bugs, and Leksis on a phone

**A1. The header.** `Header.tsx:27` uses `sm:ltr:ml-auto`, which needs a `dir` attribute that `<html>` never has.
Use `sm:ms-auto`, and set `dir` with the interface language, so that the `rtl:` styles elsewhere work too.
*Files:* `components/Header.tsx`, `index.html`, the i18n provider. *Check:* desktop, phone, and a right-to-left language.

**A2. Staying logged in.** When restoring a session fails for any reason, a slow network included, the OAuth library
forgets who was logged in, although the session itself is still stored. This is read from the code and has not been
reproduced on a phone. It fits what Alan sees in Firefox on his iPhone (25 December): the tab left open still works, as
it holds its session in memory, while every new tab is logged out, as the note of who was logged in is gone. His
tabs are not private ones.
- Keep the DID under our own key, and restore from it.
- A network failure means "reconnecting", retried when the network or the tab comes back. Only a clear refusal logs out.
- Ship the client metadata inside the app instead of fetching it at each start.
- Ask the browser to keep the storage (`navigator.storage.persist()`).

*Files:* `auth/SessionProvider.tsx`, `auth/client.ts`. *Check:* start offline then come back, kill the app during a
refresh, reopen after the access token has expired, open a second tab beside the first, on a real iPhone (Safari and
Firefox) and a real Android.

**A3. Beyond two weeks (Q1).** The API signs client assertions with its own key; tokens stay in the browser. Amends
ADR-0002, needs a new secret on the server and one last login for everyone.

**A4. Leksis as an app on the phone.** There is no manifest and no icon today. Add `manifest.json` (name, colours,
`standalone`, start page), the icons (192, 512, maskable, and Apple's 180), and the tags in `index.html`. No service
worker, so no offline use yet. *Files:* `apps/web/public`, `index.html`. *Check:* installing on an iPhone and an Android,
then logging in from inside the app, since the login leaves for another site and has to come back into it.

**A5. The letter box on plugins goes.** The blue square with one letter in the lists of plugins says nothing: only the
name stays. People's pictures keep their initial.
*Files:* `pages/StorePage.tsx:292`, `pages/PluginPage.tsx:50`.

**A6. A link to Play in one language.** Asked for by Alan on 25 December, for the release after v0.42.0. `https://leksis.eu/#cy` opens Play directly in Welsh,
and the same for any language code (`#br`, `#pt-br`), so that a link can be sent to people.
- The code is read when the page opens and when it changes in the address bar. Capitals do not matter.
- That language becomes the one being played, as if chosen from the plus. The interface keeps its own language.
- A code with nothing to play says so, and offers the list of languages, instead of opening another language silently.
- Coming back from a login also puts text after the `#` (`#state=…&code=…`): only a plain language code counts, and
  the language of the link survives the login.

*Files:* `lib/routes.ts`, `App.tsx`, `pages/PlayPage.tsx`, `auth/return-to.ts`. *Check:* logged out and logged in, a first visit, a
language already hidden, an unknown code, on a phone too.

## B. Public by default

*Written on 25 December, see ADR-0032. Still open: the page to be read by someone competent, an address to write to, how long the web server's log is kept.*

**B1. Terms of use and privacy page**, linked from the footer and the login screen. No notice to existing users (Q3). In plain
words: your name, level, votes, sentences and activity are public, as likes are on Bluesky; the owner of a course you
follow sees your name and your progress; if you have no pseudonym, now may be the time; how to delete everything.
The languages somebody learns can be personal data in Europe, so have this page read by someone competent.

**B2. No more questions.** Votes weigh by level, course owners see names, everyone is on the leaderboards. Remove the
three questions, their settings and routes, and the server's checks on them. Players without an account stay anonymous.
*Files:* `lib/practice.ts`, `components/Practice.tsx`, `components/TranslateSettings.tsx`, `pages/LeaderboardsPage.tsx`,
`pages/LearnersPage.tsx`, `apps/api/src/leaderboards`, `apps/api/src/courses/learners.ts`,
`apps/api/src/contributions`. *Record:* one ADR superseding the consent parts of 0024, 0027, 0030 and 0031.

**B3. Delete my Leksis data**: the server's copy and the records on the PDS (Q5).

## C. The account is the storage

The rule, in one ADR: **logged in, everything lives on the PDS; logged out, in this browser.** At login, an account
with no Leksis record receives what the browser holds; otherwise the browser's copy is dropped (Q2). Both ways the
browser is then emptied.

- **C1.** One record for the settings (interface language, theme, exercise and Translate settings). This is what stops
  questions from being asked again on each device: today the answers are only in one browser.
- **C2.** Course drafts, lessons read and unsent translations follow.
- **C3.** The login step that moves or drops, then empties.

Three things stay in the browser even when logged in: the login keys themselves; caches that can be fetched again; and
answers not sent yet, until they are, or an exercise done in a tunnel would be lost. The learner's secret stays out of
the PDS, which is public.

## D. Relevance and corrections

**D1. The rule**

| What happened | Relevance today | Relevance proposed | Levels |
|---|---|---|---|
| Right the first time | 0 | **+1** | full win |
| Wrong, then wrong with the translation | +1 | +1 | full loss |
| Skipped, then right with the translation | −1 | −1 | unchanged |
| Tried and wrong, then right with the translation | −1 | **0** | **half a win** (today unchanged) |

- The server must learn whether the first attempt was skipped or tried; today it treats both alike.
- Half a win is half the *gain*, never a score of 0.5: against a gap one is expected to find, 0.5 would lower the level.
- A gap leaves at −0.4 per round today. With +1 for each first-time success almost none would ever leave, so the limit
  is set again with `learning/simulation.ts` **before** the rule ships.
- Ratings already computed: check whether stored attempts are enough to replay them; otherwise start from the change.

*Files:* `learning/masks.ts`, `learning/rounds.ts`, `learning/service.ts`, `packages/types/src/learning.ts`, their
tests, an ADR.

**D2. A correction counts against the text it replaces.** Today "Something is wrong" is not a vote: it removes the gap.
When a corrected sentence or translation is sent, also publish a vote against the old text. A report about the gap
alone (easy to guess, badly placed, another word fits) stays what it is, as the sentence is not at fault.
*Files:* `components/Report.tsx`, `components/TranslateWrite.tsx`, `lib/` publishing of votes.

## E. Corpora that go first

**E1. Priority.** An optional `priority` in the manifest; Translate offers those corpora first, in Write and in Judge,
until the language has them in full. *Files:* `corpus/format.ts`, `corpus/import.ts`, `contributions/judge.ts`,
`contributions/read.ts`, `components/TranslateHome.tsx`.

**E2. The starter pack**: 291 sentences in 8 languages, 2,328 texts, ready outside the repository. Every language but
English is a draft marked "to verify". Imported by hand once Alan says so and E1 is live.

**E3. Breton literature**: 145 pairs from two books, ready outside the repository. **On hold** until the rights
holders agree to this use (Q6).

**E4. Adding sentences in the app**, for the owner of a corpus: a sentence, its translation, its page, Send. Until then:
a row in `sentences.tsv`, then `python3 build.py`.

## F. The activity page

At `/activity`, public, totals only, no names (the leaderboards have those). **One long page, no tabs** (Alan,
25 December), in this order:

- **This week:** active people, new people, languages played, sentences written, active people by language, what
  happened.
- **Growth:** active people by month, who comes back after 1, 4 and 8 weeks, players who also translate, languages with
  10 active people or more, sentences written by people.

What concerns one language (its learners, its translators, how far its sentences are, what it needs next) will be on
that language's page in the dictionary. **Not now:** it waits until Alan is back on the dictionary, which will merge
with the learning app little by little.

One job a night computes the totals into a small collection. A language with fewer than 5 active people shows "fewer
than 5", so that nobody can be recognised. Exercises are only known since 21 December 2026, so the growth part is thin
at first and says so. Slices: F1 totals and endpoint, F2 this week, F3 growth.

## G. The documentation, as a small site

Today: 7 long pages in one list. Proposed: tabs across the top, chapters down the side, one subject per chapter,
previous and next, a search, a link to each heading.

| Tab | Chapters, as built (v0.48.0) |
|---|---|
| Start | What Leksis is · Your first exercise · Learning with a course · Leaderboards · Leksis on a phone |
| Exercises | How a gap is made · Your level · The difficulty of a gap · Relevance · Which exercise comes next · Something is wrong |
| Translate | Writing and judging (with corrections and the corpora that go first) · Votes |
| Dictionary | What a record is · Creating a language · On-screen keyboards · Grammar and labels · Inflection tables · Writing an entry · Translations and cognates · Sources and examples. *What a letter is* comes with G3 |
| Teach | Building a course · The text of a lesson · Pictures and sound · A course in the app · Following your learners · Making a plugin · The corpus format |
| Your data | Terms of use and privacy, kept as one page · Your progress on your account |
| For developers | Records and lexicons · The API · Running Leksis yourself |

- **Relevance** in one place: what it answers (is this gap worth asking?), the table of D1, two worked examples, when a
  gap leaves, why it is not difficulty. The passages now in `rating.md` and `exercise-settings.md` become a link to it.
  The latter also says "relevant" for "suited to your level": that needs another word.
- **What a letter is:** today this is in the code (`packages/types/src/segmentation.ts` and `spelling.ts`: Breton
  *c'h*), not in the language's record, so nobody can declare it for their language. Better to move it into
  `eu.leksis.language`, editable beside the keyboards, and then write the chapter. A slice of its own, G3.
- Slices: G1 the site and the existing text cut into chapters; G2 Relevance (with D1); G3 letters in the language's
  record; G4 the Dictionary tab; G5 the rest. French follows each slice, as the tests require.

## H. Teach, the place for teachers

*Written on 25 December.*

A new entry **Teach** in the side menu, just below Plugins. It replaces the "Your courses" block of the Plugins page,
which becomes only the place to find and add courses. Added on Alan's request, 25 December.

- **H1. The page, at `/teach`.** Your courses first: title, languages, published or draft, changes not published yet,
  number of learners. Each opens its editor, with links to its learners, its preview and its versions, all of which
  exist already. Then one button, "New course", leading to today's form.
- **H2. The menu.** Editing, previewing, versions, learners and starting a course light up Teach instead of Plugins, and
  their "back" links lead there. "Your courses" leaves the Plugins page.
- **H3. Who sees it.** Everyone sees the entry. With no course yet, the page says in two lines what a course is, and
  links to the Teach tab of the documentation. Starting a course is still limited to the accounts allowed today:
  the others are told so. Opening it to everyone is a separate decision.
- **Later:** the owner's corpora on the same page, with "Add sentences" (E4).

*Files:* `lib/menu.ts`, `components/Menu.tsx`, `lib/routes.ts`, `pages/StorePage.tsx`, `pages/StartCoursePage.tsx`, a new
`pages/TeachPage.tsx`, the edit, preview, versions and learners pages for their "back" links, the interface texts.
*Check:* with a course, without one, logged out, and from the phone's menu.

## Order

A1, A2, A4, A5 → tag (v0.42.0). A6 and B1, B2, B3 → tag. H → tag. C → tag. D with G2 → tag. E1, E2 → tag. F → tag. G → tag. A3 is
approved and can go with any of them. E4 and G3 can wait.
