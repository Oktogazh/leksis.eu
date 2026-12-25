# The text of a lesson

Lessons are written in **Markdown**: plain text with a few signs. The title of the lesson is already
shown at the top of the page, so do not repeat it.

`my-course/lessons/01.en.md`:

```markdown
Listen once without reading, then again with the text.

[Demat!](#4) is how you greet someone. To thank them, say [trugarez vras](#12.5).

| Breton | English |
|---|---|
| **demat** | hello |
| **trugarez** | thank you |

## To remember

- *Demat* is used at any time of the day.
- The next lesson is about [the weather](lesson:2).
```

`my-course/lessons/02.en.md`:

```markdown
[Yesterday](lesson:1) you learnt to say hello. You can hear it [once more](lesson:1#4).

**Brav eo an amzer** means *the weather is nice*.

<details>
<summary>What does <em>amzer</em> mean?</summary>

It means **weather**, and also **time**.

</details>
```

`my-course/description.en.md`:

```markdown
A first contact with Breton, in short lessons. No previous knowledge is needed.
```

| You write | You get |
|---|---|
| an empty line | a new paragraph |
| `## To remember` | a heading |
| `**word**`, `*word*` | bold, italics |
| `- one` | an item of a list |
| `1. one` | an item of a numbered list |
| `> text` | a quotation |
| `[text](https://example.org)` | a link to another site |
| `![what it shows](https://example.org/map.png)` | a picture |

Markdown has no sign for some things. You can then use ordinary HTML: `<u>` for underlining,
`<center>`, `<sub>` and `<sup>`, `<ruby>` for a reading above a character, `<details>` for an answer
to unfold, tables with merged cells, or `<p style="color: teal">` for a colour.

## Two traps of Markdown

**Bold that ends with a punctuation sign just before a letter.** `**d'**ar gêr` shows its stars
instead of bold letters. Write `<strong>d'</strong>ar gêr`.

**Markdown inside an HTML block** (`<center>`, `<div>`, `<details>`, a table…). It is read only after
an empty line. This shows the stars:

```markdown
<center>
**Demat!**
</center>
```

This shows bold letters:

```markdown
<center>

**Demat!**

</center>
```

## Moments of the recording

A link to `#` and a number of **seconds** makes a phrase playable: `[Demat!](#4)`. The page shows the
time after the phrase. A click plays the recording from there, and while the recording plays, the
last phrase reached is highlighted.

- Count in seconds: 2 minutes 5 seconds is `#125`. `#2:05` does not work.
- For more precision, use a point and up to three decimals: `#12.5`.
- The lesson must have a recording, and the moment must be before its end. Otherwise the check
  reports an error.

## Links between lessons

- `[the weather](lesson:2)` opens the lesson whose `id` is `2`.
- `[once more](lesson:1#4)` opens lesson 1 at second 4 of its recording.
- `[see below](#to-remember)` goes to the heading "To remember" of the same text: write the heading
  in lowercase, with a hyphen in place of spaces and punctuation. A number alone is always a moment
  of the recording, never a heading.

The description of the course may link to lessons too, but it has no recording of its own.

## What is removed from a text

Your text is shown inside the app, on the devices of your learners. Whatever could run a program,
imitate the app or cover it is therefore removed when the text is shown. Your file is kept as you
wrote it.

| Removed | Why |
|---|---|
| Scripts, and attributes such as `onclick` | They run a program in the learner's browser. |
| `<iframe>`, `<object>`, `<embed>` | They bring another site into the page. |
| `<audio>`, `<video>` | The recording goes in `media`, so that the app plays it and follows it. |
| `<svg>`, `<math>` | They can hide scripts. Use a picture. |
| Forms, fields and buttons | They could pass for those of the app. |
| `<style>` blocks, `class`, and styles that place something on the page (`position`, negative margins…) | They could restyle the app or cover it. Colour, alignment, font, size, spacing and borders are kept. |
| Pictures that do not start with `https://`, and links that do not lead to a site, an email address, a telephone number, a lesson or a place in the text | A picture or a page from your folder is not sent with the course. |
| Comments, `<!-- … -->` | Nobody would see them, but anyone could read them. |

Nothing disappears in silence: the check lists every element removed, with its lesson. The words
inside a removed form or button stay; those inside a script, an `<iframe>` or an `<svg>` go with it.
