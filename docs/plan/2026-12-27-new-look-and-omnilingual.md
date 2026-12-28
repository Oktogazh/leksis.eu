# The run of 27 December 2026: a new look, a welcome, and what "omnilingual" means

*Status: **built** in the night of 28 December 2026 (v0.59.0; ADR-0051 and ADR-0052 hold the decisions). This page keeps how they were reached.*

It takes over the brief on the shared board ("Brief for the next Claude Code run", page State and roadmap) and adds Alan's commentary of
27 December on the documentation. "Alan" marks what he asked for; "Checked" was read in the code (v0.58.0) or on leksis.eu on 27 December.

## Order proposed

| Step | What | Waits for |
|---|---|---|
| 1. The look | Clickable proposals: welcome, exercise, settings. A first series (Tiles, Climb, Talk) was **rejected**; of the second (Highlighter, Tabs, Board; `mockups-2026-12-27/looks.html`) only the ideas of the highlighter and of a calmer board were kept. Of the third (five looks on the app's real screens, https://claude.ai/artifact/EdLLRppfVAoNwAcdX6Gfc9) **Daylight is chosen**, beside the current look, and the logo with the first letter. The final drawings: https://claude.ai/artifact/CQyNKyCDGWYK5Zew9FFk78 (source: `mockups-2026-12-27/looks-app/`; Daylight is in `looks.css`, its colour mixes in `mix.ts`, the movement in `wave.ts`) | **Alan's green light** |
| 2. The first documentation page | "What Leksis is", rewritten, English and French | Alan's yes on the draft below |
| 3. Settings | One page with sections: Interface, Exercises, Translation, Account | 1 |
| 4. The chosen look | Beside the current one, which stays. First the screens a newcomer sees | 1 |
| 5. Easy first exercises | The starter pack first, in the languages that have it | |
| 6. The welcome | Languages, one very easy word, the score rises from 0 to 300, then Play | 4 |
| 6b. The four newcomer fixes | In the same run as the rest | |
| 7. Release | Testset, `docker compose build`, one tag | Alan's word |

Steps 2 to 6 can each be committed alone. One tag at the end.

## Alan's commentary on the documentation

He found that the page "What Leksis is" invents a lot and is not his approach. What he wants instead:

- It begins with **omnilingual**, and says what that means.
- **Bottom-up**: start from what a language's speakers need, then build it. The usual multilingual approach goes the other way: technology
  made for English, adapted to other big languages, then to small ones, with people paid to translate what the machine needs.
- Most languages lack the basics: a dictionary, a grammar, textbooks, school in the language, a place in court. Building these is the
  innovation they need.
- **People first**: the tools teach people, and people teach something back, in a fair exchange.
- **Crowdsourcing, with its known fault repaired**: those with the most time are not always the most skilled. So the level is measured, and others judge
  what is contributed (see his answers below). Leksis also tells people to go and meet speakers.
- **What the Leksis dictionary brings that Wiktionary does not**, at the end of the page.
- **AI**: "We are not dogmatic about AI. We are dogmatic about language diversity." The good, the bad, the risks and the opportunities, as a graph or a table.
- **Short, simple, efficient.** No generative linguistics, no history of the discipline: "I was just speaking."

### Where today's page departs from this (Checked: `apps/web/src/docs/philosophy.md`)

| Today | Proposed |
|---|---|
| "Omnilingual" is never said | It opens the page |
| "What Leksis measures, and why": vocabulary, latent trait, "research consistently finds" without a source | Leaves this page. What is useful goes to "The rating algorithm" |
| Methods "compete on proven results" | Leaves this page. It comes from ADR-0022, not from this commentary |
| How gaps are cut in Japanese or Thai, what is published, private plugins | Leaves this page: "Gaps", "Terms of use and privacy" and "Plugins" cover them. To verify line by line before removing |

### Draft of the page, for Alan to correct

> # What Leksis is
>
> Leksis is an **omnilingual** project: a place to learn, document and enrich any language, starting with those that have the least.
>
> ## What omnilingual means
>
> There are thousands of languages. Most have no complete dictionary, no textbooks and no school that teaches in them. Language technology usually
> starts from English, is adapted to other big languages, and reaches the small ones last. It then asks their speakers to translate
> texts that the machine needs.
>
> We start from the other end: what do the people who speak or learn this language need? Often it is what English has had for centuries:
> a dictionary, a grammar, lessons. So that is what we build, in the same way for every language.
>
> ## People first
>
> Leksis helps people learn, and people help Leksis describe their language. For example:
>
> 1. You practise with real sentences, and your level becomes known.
> 2. You write, translate or correct sentences, and others judge them.
> 3. Linguists and teachers can use this material to write a grammar or a course.
> 4. More people learn, and more of them can contribute.
>
> ## Everybody contributes, the best have the last word
>
> In projects open to all, those who have the most time are not always those who know the language best. A language can end up described in a way
> its own speakers do not recognise.
>
> On Leksis, anyone can contribute, at any level, even with the help of AI. Votes then decide what is kept, and
> [the higher the level you have shown in the exercises, the more your vote weighs](/docs/votes).
>
> A score does not make you fluent. For that, go and meet people who speak the language, then come back with what you have learned.
>
> ## And AI?
>
> We are not dogmatic about AI. We are dogmatic about language diversity. AI may be the biggest change in how information is handled since the
> printing press, and it was built mostly on English. To defend a language, we need to understand what AI can do for it and against it.
>
> | | Good | Bad |
> |---|---|---|
> | **Today** | Drafts of exercises and translations that speakers can correct | Invented words and grammar, written with confidence |
> | **Tomorrow** | Dictionaries, lessons and spelling tools within reach of small communities | The web fills with false text, which then trains the next machines; people stop asking speakers |
>
> On Leksis, a text drafted by a machine is marked "to verify" until people have judged it.
>
> ## What our dictionary adds to Wiktionary
>
> | | Wiktionary | Leksis |
> |---|---|---|
> | Definitions | Each edition describes every language again, in its own language | Each language is described once, in itself |
> | Translations | Lists of words, on each page of each edition | Links between meanings, shared by all languages |
> | Inflection | Templates and modules, written language by language | Rules that anyone can edit in the app |
> | Contributions | On Wiktionary's servers | On your own account |

**To verify before it is published:** the sentence on "to verify" against what each corpus really shows; the four Wiktionary rows against Wiktionary itself;
the French version (`docs/fr/philosophy.md`, `docs/fr/source.json`). The address `/docs/philosophy` stays. The AI table may become a drawing: four fields, now and later.

## Alan's answers (27 December)

**On the first three looks**: "absolutely hideous". What he wants: "a little bit more playful, but not dumb and not childish neither, and with colors that go well
together", "not too far from the original and current look and feel". "Playful doesn't mean that it cannot be functional." So: no mascot, no scenery, no toy
pieces, no loud full-page colour. The current screens stay the base.

**On the second series**: "I kind of like the idea behind the highlighter because that plays with the notion of the mask", but with "the old colors"; the board "is not
too bad neither", its colours "a bit too much"; not the tabs. "What I don't want and what I didn't ask is to change the interface. I just want to change the look and
feel." He prefers the highlighter as its small preview in the settings showed it, "a bit of the highlighter and the board", with chess.com's "notion of depth and light
gradients". So: a look is styling only. It adds, moves and hides nothing, and it keeps today's colours.

**On the third series**: "I like the daylight option. You can add it to the original". Not "another mask basically on the mask": "I want the frame to be around the word
that is masked, and then the dashes below show us where we have to complete the word, as in the original interface. Don't change anything." So the letters to find never
have a ground of their own, and a found word is blue again, as today. A third look comes from the highlighter's small preview, "the one with two sharp corners and two
rounded ones", and perhaps a logo "from this representation of the mask". Three looks in all: the current one, Daylight, Highlighter.

**On these three (28 December)**: "I want you to create just one. That will be the daylight option." The Highlighter is dropped, but "its wave kind of shaped mask" goes
"on the two other designs", and the wave makes "sort of animation when we go from play to translate, or when we go from one language to another". Daylight's blues were "a
bit too visible, and sometimes they're cut by white shades of other components": one pale light now falls on the whole window, and the full blue is kept for the button that
goes on. Logo: "the one with the first letter", an L and a dash. So two looks in all: the current one and Daylight.

**On the two looks (28 December, later)**: "cancel the changes on the current look and feel. I want you to just keep the daylight changes." So the current look stays exactly
as it is, without the wave, and Daylight is "the new default". "We lost too much gradients": he had said shades and meant **shadows**. The gradients of the third series are
back, and the shadows are short: none reaches further than the empty space around what casts it (at most 4 pixels in the row of languages on a phone, where the earlier ones were
cut). The movement stays "on the top play translate learn component" only; between languages it "still needs some rework", so it is left out of this run. In Settings, people
can set "different colors, mix option for this design": five mixes (Sky, Lagoon, Meadow, Dawn, Heather) and one of their own, from two hues. Every colour keeps its luminance
when its hue turns, so contrasts hold in all of them.

| Subject | Decision |
|---|---|
| Who may contribute | Everybody, at any level, "and even AI". Levels vary by language, and some languages lack people |
| Who decides | "Only the best can vote and impose their opinion and have the final word on what is linguistically valid. This is the whole idea." Checked: today everybody can vote, and a vote weighs by the level (`10^(level/400) - 1`, or 1 while the level is not settled). The weight does the work; no new rule in this run |
| Gold standard | No rule. "Fluency" is a fuzzy notion: "the only thing that matters for me is the rating in the votes" |
| First score | The 300 rule stays. The welcome counts **from 0 to 300**. It falls quickly for a real beginner, so it corrects itself |
| First word | **The same very easy word for everybody**, so that they understand what is asked. Everybody starts from 0, in each language chosen |
| Languages without the starter pack | The welcome leads straight to Play. 109 languages out of 205 is normal |
| Which languages come first | **Succeed with Breton first.** Then less developed languages, perhaps with corpora of their own rather than the starter pack |
| The four newcomer fixes | Together with everything else, in the same release |

## Still to keep in mind

1. **The first word is "to verify"**, like the rest of the starter pack (checked on 200 sentences in each of 5 languages). For Breton, a speaker's check of "Demat" and of the first
   sentences is quick, and comes first.
2. **Leksis uses FLORES**, a corpus made for machines. Since v0.58.0 it starts at level 500, except in languages with fewer than 40 easier sentences.
3. **The name is shared.** Meta also uses "Omnilingual" for speech recognition (2025, to verify). The page says what we mean by it, without attacking anybody.
4. No project is named as a bad example. A named criticism needs a source, and the page is shorter without it.
5. **The four newcomer fixes**: three were still there and are fixed (the course hidden under Plugins, lesson 1 ending on an unrelated sentence, no way to create an account in the
   login window). The fourth was not: `/translate` opened directly shows its page, on leksis.eu and in a local copy, with and without a history.

## Before the night run (28 December)

Assumed unless Alan says otherwise:

1. Daylight in its Sky colours is the look everybody gets (decided); Classic, today's look unchanged, stays one click away in Settings.
2. The logo replaces the icon in the browser tab and on the home screen. The top bar keeps the name alone, as today.
3. "Create an account" was to open the page of Leksis's own server. **This was wrong and was changed during the run**: that server refuses visitors from outside, and its accounts may upload
   corpora (ADR-0025), so opening it is a decision of its own. The button opens the sign-up page of Bluesky, whose accounts work on Leksis. The password is typed there, never in Leksis.
4. The page "What Leksis is" is built from the draft above, in English and French. Checked and corrected on the way: votes decide which version is shown, not what is kept; only the
   sentences drafted by a machine for Leksis are marked "to verify"; Wiktionary gives translations as well as definitions for foreign words, and is far larger than our dictionary.
5. The first word is "Demat" in Breton; the sentences stay marked "to verify".

