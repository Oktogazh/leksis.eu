# Learning with a course

A **course** is a series of lessons written by a teacher: a text to read, often a recording to hear,
and sentences to practise. You need no account to follow one. Courses are listed first in
[Plugins](/plugins).

## Adding a course

Open a course in Plugins and press **Add this course**. Three things follow:

- **Learn** appears in the menu and at the top of the screen, next to **Play**, with the lessons and the
  one to take next;
- you can practise the sentences of the lessons you finish;
- its language becomes the one you play in.

You can also read its lessons without adding it. **Remove course**, on the course's
page, takes it off [Learn](/learn). The lessons you finished stay counted, and you find them again if you
add it back.

With several courses, Learn opens on the one whose lesson you opened last, and a list lets you switch.
Your courses are also at the top of Plugins, under **My library**.

### What the owner of a course sees

As long as a course is on your Learn page, the account that owns it, and nobody else, sees a line about you: the last lesson you
reached, the day you last opened a lesson or did an exercise in its language, and your level in that language, unless you hid the
language [on a device linked to your account](#a-language-you-hide).

The line has **the name of your account** if you are logged in. Without an account you are a number, such as "Learner 3", with a level
rounded to {{COURSE_LEARNERS.ratingStep}}.

A number is not a perfect mask. In a course with few learners, its owner may guess who is who: when a number goes as a name comes, for
example, because somebody has logged in.

### Any order, any pace

Every lesson is open from the start. Take them in any order, as many a day as you like.

## Following a lesson

The page of a lesson has the player at the top and the text below. In the text, a phrase followed by
a time can be clicked: the recording plays from there. While it plays, the phrase you are hearing
is highlighted.

A lesson is **finished** in one of two ways:

- you have heard {{COURSE.listenedPercent}} % of its recording. What counts is what was really
  played, in one sitting or several: jumping to the end does not count;
- you press **I have finished**, which takes you straight to Play, with the sentences of the lessons you
  finished.

## The lesson to take next

Learn shows it first, with the day it is recommended for. That day depends on the rhythm the teacher
recommends:

| Rhythm | The next lesson is recommended |
|---|---|
| One lesson a day | the day after the last lesson you finished |
| One lesson a week | seven days after it |
| At your own pace | at once |

- Before your first finished lesson, it is for today.
- The next lesson is the first one not finished after the last one you finished. If you start at
  lesson 5, lesson 6 comes next; the lessons you skipped come at the end.
- Missing days do not add up: one lesson is shown, never a pile of them.
- You need not wait for that day: every lesson can be opened at any time.

Days are those of your device, in your time zone.

## Practising finished lessons

**Practise finished lessons**, in Learn and on the page of the course, gives you exercises made only from the
sentences of the lessons you finished. They are the same exercises as everywhere else, and they move
[your level](/docs/rating) in the same way. When there are few sentences, all of them come round
before any comes back.

Practice opens with your first finished lesson. **Practise everything instead** takes you back to
sentences from the whole of Leksis.

## Practice days

The [progress page](/progress) shows one square for each day of the last year:

| Square | What you did that day |
|---|---|
| Empty | nothing |
| Light | you answered an exercise ("I don't know" counts too), or opened a lesson |
| Full colour | you listened to a recording in full |

The **streak**, shown on Progress only, counts the days with a light or full square, up to today. A day that
is not over breaks nothing: until midnight you still have yesterday's number. A whole day without
practice brings it back to zero, and that is all: no level, lesson or square is lost.

## Saving your progress on your account

Without an account, your progress is tied to the browser you use.

Once you log in, your levels, courses, finished lessons and practice days are saved on your account and follow you to your other
devices.

All your finished lessons are kept, up to {{COURSE.lessons}} for each course. The server of your account
limits the size of a record: with thousands of finished lessons, it could refuse the latest changes.
They then stay in your browser, and the progress page says so.

**What is saved on your account is public**, as everything on an AT Protocol account is. Anyone could
see:

- your level in each language you play, and which languages you hid;
- the courses you added or removed, and the lessons you finished, with their dates;
- the days you practised, how many exercises you answered each day, the lessons you opened, and those
  you listened to in full;
- how many devices you play on, and how many exercises you played on each. The devices have random
  names, which say nothing else about them.

Your answers are never saved there, right or wrong.

Leksis also knows that this browser's levels are yours. Your [votes](/docs/plugins#votes-which-version-is-shown) weigh by them, you are in
the [leaderboards](#the-leaderboards), and the owners of your courses see [the name of your account](#what-the-owner-of-a-course-sees).
None of this can be turned off apart. If you do not want your name shown, use an account that does not say who you are, or play without one.

**To remove it all**, press **Delete my Leksis data** at the end of the [progress page](/progress).
[Terms of use and privacy](/docs/privacy#deleting-everything) says what goes and what stays.

### A language you hide

A language hidden on your progress page is in no leaderboard, and the owners of your courses do not see your level in it. The records on
your account still hold it.

Leksis applies this to your whole account, but it only knows **the devices linked to it**: those where you have opened it logged in. What
you hide while logged out is hidden for that browser alone.

## The leaderboards

The [leaderboards](/leaderboards) hold six lists, for one language or for all, over a week, a month or all time.
Everybody who plays logged in is there: anyone can see the name of their account and these figures, even without an account.

| List | What it counts |
|---|---|
| All exercises: highest rating | your level, once exercises have settled it, if you played in the period |
| Fill the gap: highest rating | the same, for this exercise. It is the only one that gives a level today, so both lists are the same |
| Most translations | the sentences you wrote a version of, unless it was voted below 0 |
| Most exercises | the exercises that counted for your level |
| Most progress | the points gained in the period, for those who did at least {{LEADERBOARD.progressExercises}} exercises in it |
| Most votes | the versions you voted for or against, other than your own |

[Languages you hide](#a-language-you-hide) are left out. Your exercises count on each device you have opened Leksis on logged in, those
you did there before logging in included.

**Without an account**, you still see your own place among the exercises, and nobody else does. Places are counted among those listed: the
others leave no gap and no total that would give them away.

[Deleting your Leksis data](/docs/privacy#deleting-everything) takes you off every list. So does deleting your account.

A week begins on Monday and a month on its first day, at midnight UTC. People with the same figure share a place. With every
language together, levels and progress are those of each person's best language, and the rest is added up. Exercises are kept
since 21 December 2026: the lists know nothing of those played before. The figures may be a few minutes old.
