# Before Christmas: the plan of 22 December 2026

Goal: by 25 December, someone can learn Breton on leksis.eu with a functional method: listen to
a lesson, read it, practise its sentences, and see their progress. Alan's words of 22 December,
turned into work. The plugin contract is in [the plugin plan](2026-12-22-plugin-interface.md); the
night run follows [the queue](night/QUEUE-2026-12-22.md).

## 1. Decisions

### Levels
- A new learner starts at **200** (was 1000). The target success rate stays 75 %, in the 70 to
  80 % band: it is better to start by succeeding.
- A new mask's start moves down with it, so that a beginner meets easy gaps (about 0 for one
  letter, 200 for part of a word, 300 for a word minus its first letter). The Breton corpus's
  seeds become 0 to 700 by lesson instead of 800 to 1,500.
- **Who calibrates whom.** While a learner's rating is uncertain, they get masks whose difficulty
  is already known, and new masks only when none is close enough. Once the rating is settled and
  recent success is near the target, new masks are offered to them, because their level is then
  what measures the mask.
- Existing learners and masks in production keep their ratings: nothing is rewritten.

### Failed attempt
- "My answer fits this sentence too" is shown only if letters were typed.
- "Wrong gap" and "sentence unfit" become **one button, "Unfit for learning"**, always shown. The
  gap is removed at once; the sentence is removed when a second gap in it is contested.

### Progress and languages
- The radar shows the current level. **Clicking a language opens its evolution over time.**
- Language names on the radar must never be cut off.
- **A language is always named in itself** (Brezhoneg, Українська), everywhere. The name comes from
  the language's own page in the dictionary; where it has none, from the browser's language data.
- **Switching language in one click**, from the top of the main page, as chess.com does with its
  formats: the languages already practised, each with its rating, the most recent first. On a phone
  it is one row that scrolls sideways.
- **A language can be hidden** from progress and from the switcher, and shown again. Nothing is
  deleted.

### Practice
- Activity grid and streak, stored on the learner's own PDS (plugin plan §4).

### Fluens
- **Only reviewed lessons go in the plugin** (1 to 9 on 22 December). More are added as Alan ticks
  them in the dashboard.
- The Breton corpus is published for the reviewed lessons only, with French translations drafted
  by Claude, marked "to verify", for Alan to correct in the dashboard.
- **The repository is public**, so the 82 unreviewed lessons are never committed; they stay in
  `docs/plan/fluens/` on Alan's Mac.
- Recordings: Hugging Face, AAC at 96 kbit/s, about 0.7 GB in all.

## 2. What needs Alan

1. **Tonight, before leaving the Mac:** plug it in, leave it open, keep the Claude app running.
2. **Create a Hugging Face account** (huggingface.co/join), then a **public dataset** named
   `leksis-fluens`.
3. **Create a write token** (huggingface.co/settings/tokens) and give it to the Mac yourself, in a
   terminal, with `hf auth login`. Never paste it in a chat or a file.
4. ~~Choose the licence of the recordings~~ **Answered (Alan, 22 December): CC BY-NC-SA 4.0**, shown on
   the public page. The upload now waits only for the account and the token.
5. **Review lessons** in the dashboard, starting with the dots: each reviewed lesson can go live.
6. **Correct the French translations** of the reviewed lessons' sentences.
7. **Test in production** after each release: Breton from a new account, on a phone.

## 3. Left for after Christmas

The rest of the plugin editor (its first version is now in the night queue, item B9, at Alan's
request during the run), the owner's view of learners, other teachers, payment, the interface as a
corpus, and the lesson texts in other languages.
