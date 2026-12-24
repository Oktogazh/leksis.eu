# Philosophy

Leksis is a dictionary and a language-learning app for languages that have few resources:
few textbooks, few teachers, few people writing software for them. It is built on one idea:
**the people who learn a language can become the people who extend it.**

## Learning first

You come to Leksis to learn. You play short gap-filling exercises ("cloze") drawn from real
sentences: some letters of one word are hidden, and you type what is missing. If you do not find it, you get
a second try, with a translation of the sentence in a language you know.

Every answer does two things at once:

- it **rates you**: your level in the language you study goes up or down;
- it **rates the exercise**: the gap you just played learns how hard it is, and whether it
  tests knowledge at all or only luck.

So by playing, learners calibrate the exercises for the next learners. Nobody has to grade
the sentences by hand. How that works is explained in [The rating algorithm](/docs/rating).

## What Leksis measures, and why

Leksis measures one thing: **how well you know a language's vocabulary**, in context. That is
not an arbitrary choice. Research on language acquisition consistently finds vocabulary
knowledge to be one of the best predictors of proficiency as a whole: of reading and listening,
of writing and speaking. Fluency itself cannot be observed directly; it is a *latent trait*.
Understanding and producing the right word, in a real sentence, is a trace of it that can be
observed, many times, cheaply. Each gap you fill is one such observation, and your rating is
the estimate they add up to.

That only holds if a gap tests the language and not luck. A gap that can be filled by guessing,
or that several different words would fill equally well, says nothing about your level. So
everything about how gaps are made aims to remove guessing:

- a gap always leaves at least one letter of its word visible, and shows how many letters are
  missing;
- in a script written without spaces between words (Japanese, Chinese, Thai…), where the text
  does not show where a word ends, a gap hides **one character** only. One character is already
  hard: those writing systems have thousands of characters, or long syllable inventories, so a
  random guess is almost always wrong, and a guesser's results stay poor in the long run. This
  keeps the exercise fair from one writing system to another;
- gaps that are found only once the translation is shown, and gaps learners report, are
  dropped: they measure guessing, not the language (see
  [the settings](/docs/exercise-settings)).

## One scale, across languages and across methods

Because every language is measured the same way, by gaps drawn under the same rules and rated by
the same algorithm, a rating means comparable things from one language to another: the
[Progress](/progress) page shows your levels in all your languages on one chart;
click a language to see how your rating evolved. A language can be hidden from that page and from
the row of languages above the exercise: nothing is deleted, and it comes back when you show it
again or answer an exercise in it.

This is the ground Leksis is building for teachers. A language method is a
[course](/docs/courses): lessons written by a teacher or an expert, carried by a
[plugin](/docs/plugins). Learners who follow it keep being measured by the same open exercises as everyone else,
so its results can be seen: how fast its learners progress, and how far, compared with other
methods for the same language. Methods can then compete on proven results, each learner choosing
one that suits their own pace, faster or slower. The aim is not to find one recipe that worked
for one language and copy it to the others, but to have one framework in which every method, in
every language, can be measured and compared.

## Learners and teachers are the same people

Ability is shown first by your rating in the exercises. The same people propose
translations and vote on each other's, and [the votes of people who have proven their level count for
more](/docs/plugins#votes-which-version-is-shown). Definitions and recordings will follow. Leksis does not split its users into
"students" and "experts": anyone may climb from one to the other.

## The dictionary

The dictionary Leksis started as is kept, under [/dictionary](/dictionary), and comes after
learning in the menu. Its entries are records their authors publish on their
own [AT Protocol](https://atproto.com) server, so a contribution belongs to its author, not to
Leksis. Dictionary entries will become exercises too: a headword can be hidden like a word in a
sentence.

## What is published, and what is not

The AT Protocol account is the login. Your answers are **not** published anywhere: they stay in
Leksis's own database. Where you stand (your level in each language, your courses, your finished
lessons, your practice days) stays in your browser and in that database too, unless you choose to
save it on your account. It then follows you to your other devices, and it is **public**, like
everything on an AT Protocol account. Leksis asks before writing anything there, and you can remove
it from the [progress page](/progress) at any time. The [leaderboards](/docs/courses#the-leaderboards) show only
those who asked to appear there, which is another choice. The owner of a course sees how far its learners are, by
[number unless they agreed to be named](/docs/courses#what-the-owner-of-a-course-sees). Otherwise, only what is meant to be shared is
published as records under your name: your translations, votes and comments, and your entries in the dictionary.

Corpora (large collections of sentences, such as FLORES-200 or a Bible) are not published as
records either: they are far too heavy. They are imported into Leksis as
[plugins](/docs/plugins), in the [corpus format](/docs/corpus-format).

## What evaluates stays open, what teaches may be private

Corpora come packaged as plugins, a little like a library of extensions. Most are
public. A teacher's plugin may one day be private and paid: its lessons and media belong to its
author. But its sentences still serve everyone, at random, inside normal play, because an
exercise that measures a learner's level must be open to all. A private plugin cannot be
browsed or chosen sentence by sentence; it can still be met by chance.

## Where to go next

- [Learning with a course](/docs/courses): adding one, the lesson due, practice days, and what is
  public when you save your progress on your account.
- [The rating algorithm](/docs/rating): Glicko-2, in full, with the two changes Leksis makes.
- [The corpus format](/docs/corpus-format): how a corpus is laid out on disk.
- [The settings that build an exercise](/docs/exercise-settings): how a gap is made and shown,
  which gap you play, saying what is wrong, the life of a mask, how the next sentence is drawn.
- [Plugins](/docs/plugins): building one, loading it, and (later) selling it.
- [Building a course](/docs/building-a-course): for teachers, how to write lessons.
