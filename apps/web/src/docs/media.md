# Pictures and sound

## The recording

```json
"media": {
  "kind": "file",
  "url": "https://example.org/recordings/01.m4a",
  "type": "audio/mp4",
  "duration": 185
}
```

| Field | Rule |
|---|---|
| `kind` | Always `file`. |
| `url` | The direct address of the file, starting with `https://`. Not the address of a page with a player on it. |
| `type` | The kind of file: `audio/mp4` for `.m4a`, `audio/mpeg` for `.mp3`, `video/mp4` for a video. |
| `duration` | The length in **seconds**: 3 minutes 5 seconds is `185`. |

All four are required. Give the right duration: Leksis does not compare it with the file. It is used
to check your moments, and to know when a learner has heard {{COURSE.listenedPercent}} % of the
recording, which finishes the lesson.

**What the file host must allow:**

- **Reading a part of the file** (partial requests), so that the player can jump to a moment.
- **Reading by other sites** (CORS), so that Leksis can use the file.
- **No change to the file.** Some podcast hosts insert advertisements: every moment after them
  would then be wrong.

You need not know how to test the first two: the check does it. A public dataset on
[Hugging Face](https://huggingface.co/docs/hub/datasets) allows both. It is free, but nothing there is guaranteed: keep your own copy of the files.

A recording can be downloaded by anyone who has its address. Leksis never judges a recording: what
is said in it is up to you.

## Pictures

A picture goes in the text of a lesson, or in the description of the course: `![what it shows](https://example.org/map.png)`. What you write between the brackets is read
aloud to those who cannot see it.

As for a recording, Leksis keeps the address, not the file. It must start with `https://` and lead to the picture itself. The site that holds it sees the internet address
of your learners, as [the privacy page](/docs/privacy) says.
