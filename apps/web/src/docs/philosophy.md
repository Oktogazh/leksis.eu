# Philosophy

Leksis is a dictionary and a language-learning app for languages that have few resources:
few textbooks, few teachers, few people writing software for them. It is built on one idea:
**the people who learn a language can become the people who extend it.**

## Learning first

You come to Leksis to learn. You play short gap-filling exercises ("cloze") drawn from real
sentences: a word, part of a word or a single letter is hidden, and you type what is missing.
If you know another language, you may show a translation of the sentence as a hint.

Every answer does two things at once:

- it **rates you**: your level in the language you study goes up or down;
- it **rates the exercise**: the gap you just played learns how hard it is, and whether it
  tests knowledge at all or only luck.

So by playing, learners calibrate the exercises for the next learners. Nobody has to grade
the sentences by hand. How that works is explained in [The rating algorithm](/docs/rating).

## Learners and teachers are the same people

Ability is shown first by your rating in the exercises. Later, the same people will propose
translations, definitions and recordings, and vote on each other's proposals, the votes of
people who have proven their level counting for more. Leksis does not split its users into
"students" and "experts": anyone may climb from one to the other.

## The dictionary

The dictionary Leksis started as is kept, under [/dictionary](/dictionary), out of the main
navigation while learning comes first. Its entries are records their authors publish on their
own [AT Protocol](https://atproto.com) server, so a contribution belongs to its author, not to
Leksis. Dictionary entries will become exercises too: a headword can be hidden like a word in a
sentence.

## What is published, and what is not

The AT Protocol account is the login. Your progress (your ratings, your answers) is **not**
published anywhere: it stays in Leksis's own database. Only things meant to be shared, such as
translations, media, definitions and votes, will ever be published as records under your name.

Corpora (large collections of sentences, such as FLORES-200 or a Bible) are not published as
records either: they are far too heavy. They are imported into Leksis as
[plugins](/docs/plugins), in the [corpus format](/docs/corpus-format).

## What evaluates stays open, what teaches may be private

Corpora come packaged as plugins, in a store, a little like a library of extensions. Most are
public. A teacher's plugin may one day be private and paid: its lessons and media belong to its
author. But its sentences still serve everyone, at random, inside normal play, because an
exercise that measures a learner's level must be open to all. A private plugin cannot be
browsed or chosen sentence by sentence; it can still be met by chance.

## Where to go next

- [The rating algorithm](/docs/rating): Glicko-2, in full, with the two changes Leksis makes.
- [The corpus format](/docs/corpus-format): how a corpus is laid out on disk.
- [The settings that build an exercise](/docs/exercise-settings): mask kinds, starting
  difficulties, the life of a mask, how the next sentence is drawn.
- [Plugins](/docs/plugins): building one, loading it, and (later) selling it.
