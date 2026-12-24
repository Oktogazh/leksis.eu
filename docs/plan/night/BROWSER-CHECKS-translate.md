# Browser checks that remain, for the release after v0.40.0

*24 December 2026. Written before anything had been seen in a browser; **run the same day, results just below**. Follow it from top to bottom. Letters such as T-02 are the rows of the skill
`leksis-testset`. **[first]** marks what must pass before a release.*

## Results, 24 December 2026

By Claude, in the browser pane of the app (Chromium), at 375x667 for every screen and at 1280x800 for the main ones; English and French,
light and dark, but not each screen in every combination. **All fifteen steps marked [first] pass.**

| Steps | Result |
|---|---|
| 1 to 7, 9, 11 to 14, 17, 18, 20 to 31, 34, 35, 37, 38 | passed |
| 3 | passed, and a fault fixed beside it: with nothing kept ahead, Play went on saying "nothing to play" once the connection was back |
| 7 | passed; fixed: "0 to judge" broke in the middle on a phone |
| 15 | passed; fixed: settling for a version showed nothing to the owner. Not tried: correcting the original from "More" |
| 21, 28 | passed; fixed: a link on two lines was centred, one's own row stuck out of the rounded corners |
| 8 | passed but for removing and adding a help language, not tried |
| 16 | passed, but "not shown" was not met |
| 32, 33 | passed on a phone's size only; Publish with a phone's keyboard open not tried |
| 19, 36 | **not run with VoiceOver**: only the names and pressed states were read in the page |
| 10 | **not run**: needs a real phone or a simulator |

Learned on the way, for the next time:

- **Another device** without a private window: another origin, `http://<any name>.localhost:5173`, has its own storage.
- **No network** without a network panel: replace `window.fetch` by one that fails, make `navigator.onLine` false, send the event `offline`,
  and `control?down=1`; then the reverse.
- **Names, and the editors of a language**, are looked up at `plc.directory`, which does not know the stand-ins (and knows `owner` as the
  real test account, whose server has no such record): the names read "an account" and the editors of a language stay disabled. In the page,
  send the requests to `https://plc.directory/did:…` and `https://pds.leksis.eu/` to `http://127.0.0.1:2583/` instead.
- **Starting `web-local-api` opens a tab logged in as the test account**: close it, and use another origin with `?anon=1`.

## Approving the servers

In this conversation, ask Claude: "Start the servers `api`, `web-local-api`, `stand-in-pds`, `api-stand-in` and `web-stand-in` of
`.claude/launch.json`", and approve each one when the app asks. They share ports, so they run in two sets, one after the other:

| Set | Servers, in this order | What it is |
|---|---|---|
| A | `api`, then `web-local-api` | the local database, logged in as the test account, `testaccount.leksis.eu`. **What is written is a real record of that account** |
| B | `stand-in-pds`, `api-stand-in`, then `web-stand-in` | three made-up accounts on this machine: nothing leaves it |

Stop a set before starting the other. When `stand-in-pds` is started again, its accounts have new keys and no records: start
`api-stand-in` again too. The address is `http://127.0.0.1:5173/` in both.

## Before starting: a scratch database

Never production. In a terminal, at the root of the repository, with the container `leksis-dev-arango` running:

```bash
export ARANGO_DB=leksis_browser_checks
(cd apps/api && npx tsx --env-file=.env src/scripts/init-db.ts)
for c in corpora/uk-learning corpora/leksis-interface corpora/flores200 ../../scripts/fixtures/corpora/lxc-learning; do
  npm run import-corpus -- "$c" --uploader testaccount.leksis.eu
done
npm run import-course -- ../../scripts/fixtures/courses/lxc-learning --uploader testaccount.leksis.eu
```

`flores200` needs its archive, downloaded beforehand: add `--source <archive>` (its address is in `apps/api/src/corpus/flores.ts`). Then, in `apps/api/.env`, set `ARANGO_DB=leksis_browser_checks`, and put the former value (`leksis`)
back at the end. If an import is refused because `pds.leksis.eu` does not answer this network, put
`CORPUS_UPLOADERS=testaccount.leksis.eu` in front of the command.

**A second browser** is a private window: it has its own session and logs in as the same account. **Logged out**: add `?anon=1` to the
address, and `?anon=0` to come back. **Another account** (set B only), in the console of the page:

```js
const as = "other"; // or "third", or "owner"
localStorage["leksis-dev-session"] = JSON.stringify(await (await fetch("http://127.0.0.1:2583/xrpc/com.atproto.server.createSession",
  { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier: as, password: "none" }) })).json());
location.reload();
```

**No network**: the network panel of the browser, "Offline". **The stand-in does not answer**: open
`http://127.0.0.1:2583/control?down=1`, then `?down=0`.

**Sizes**: "phone" is 375x667, "computer" is 1280x800. Unless said otherwise, look at each screen in both, in light and in dark, in
English, then once in French. Everywhere: no sideways scrolling of the page, no text cut, no button out of reach.

## Set A: `api` and `web-local-api`

Add `?anon=1` first: this part needs no account and writes no record.

### Play

1. **[first]** C-07, C-08. Phone, `/`, Ukrainian with French as the hint. The sentence alone, one dash for each missing letter. Miss it: a
   second try, with the translation. Miss again: the answer, your own struck through, and the level goes down. Another one found with the
   translation: no points. Another one found at once: the level goes up.
2. C-20, C-21. In a language never played (in the plus), answer ten exercises. The level starts at 300; the gaps are of one letter mostly.
3. **[first]** Play offline. Open Play, wait for the exercise, cut the network, answer three exercises, put the network back. Each counts once, and
   the level shown never steps back.
4. **[first]** C-14. After an answer, phone: "Something wrong with this exercise?" lists the reasons, each on its lines, the buttons in reach.
   "The sentence is wrong" opens Write (step 12 goes on from there).

### Docs

5. C-11. `/docs/exercise-settings` and `/docs/rating`, phone and computer, light and dark, in English and French. Numbers in place of every
   `{{…}}`; long equations scroll in their own box. Then `/docs/plugins`: the table of the weights fits a phone.

### Leaderboards, logged out

6. `/leaderboards`, from the menu and from Progress. Six lists in the menu of the lists; week, month, all time; the languages wrap on several
   lines. Your own place shows, marked as seen by you alone. No button lets you appear without logging in.

## Set B: the stand-in accounts

### Translate, home (T-18)

7. **[first]** Phone, English and French: Learn, Play and Translate fit in the top switch (Learn shows once a course is added: do step 24, then look
   again). The languages with their levels, "Any" first, then the corpora with what is left to write and to judge.
8. The wheel opens the settings on the right. It closes with the cross, with Escape, and with a tap beside it. Change each setting, reload: they
   are kept. The plus finds a language by its name.

### Write and Judge

9. **[first]** T-02. Phone, a language of `uk-learning`: write three sentences. Send leads to Judge on that sentence, your text marked "yours".
   Leave with a text begun, and come back: it is still there. "More languages" opens the others, and its search finds one.
10. T-02, on a real phone or a simulator: with the keyboard open, the field and Send show.
11. T-02, T-19. The same in Arabic (`ar`, corpus `flores200`): the field and the versions go from right to left, the changed words are marked right
    under their letters.
12. **[first]** T-10. From Play, "The sentence is wrong", then "The translation is wrong" on another exercise. Write holds the text that was
    shown. The top left reads "Back to … practice", in Judge after Send too. It leads back to the end of the exercise, as it was, scroll included.
    Again with a reload in Write. Again with Play in the switch. Again starting with `?anon=1` and logging in from Write.
13. **[first]** T-05, a real vote. As `owner`, send a second version of a sentence `other` wrote. As `third`, in Judge: thumb up on one; its score moves at
    once, that of the other does not, and nothing jumps when the vote arrives (about two seconds). The same thumb takes it back. Thumb down until
    a version is below 0: it goes last, and can still be voted on. The level on Progress has not moved.
14. T-19. "Judge another" and "Write another" stay in the same place; the filled one continues what you were doing. A very long version, and a language of
    which nothing is left to judge.
15. T-06, T-07, T-08. "More" in Judge: the neighbours, the history, the other languages, correcting the original. In `lxc-learning`, as `owner`: settle and close; as
    `other`, both are refused or absent.
16. T-20. Yours: each text with its sentence and its score, "the one shown", "another one is shown" or "not shown". A tap opens Judge.
17. T-09. `/corpus/lxc-learning`, phone, logged out too: the four filters. "Judge them one by one" opens Judge.
18. **[first]** T-03. In Write, cut the network and send two texts; vote in Judge. The pages say they are kept. Put the network back: each is
    sent once, and shows in Yours. Then `control?expired=1`, and send one more: a login is asked for, and nothing is lost.
19. T-19, with VoiceOver: each thumb has a name and says whether it is pressed; the score is read; Send is followed by the announcement of Judge.

### The consents

20. **[first]** A new person. Phone, private window, after one exercise: one notice under the exercise, "Save your progress on your account?". Its two
    buttons are in reach, the whole text can be read, in French too. Agree.
21. **[first]** A second device. Another private window, same account, one exercise: "Should your votes weigh by your levels?", alone. Answer. Once a
    course is added (step 24), "Should the owners of your courses see your name?" comes after it, never at the same time. This is also what somebody who
    had saved their progress before this release meets. Neither speaks of the leaderboards.
22. T-16. Progress, "Make my next votes weigh 1" in the first window: after a reload, the second one offers "Let my votes weigh by my levels". Reopen
    both: neither links itself again.
23. **[first]** "Remove from my account" in the first window, with the second one open: the text can be read whole on a phone. Both then say that progress is
    kept in the browser only, and neither writes it back.

### Learners of a course (K-20)

24. As `other`, on `/plugins/lxc-learning`: the note under "Add this course" says what the owner sees. Add it, open a lesson, answer an exercise in `qtp`.
25. **[first]** As `owner`, the editor of `lxc-learning`, then Learners: `other` has a number and a level rounded to 50. As `other`, Progress: show the
    name; `owner` reloads and sees it. Hide it from a second window of `other`: the name is gone, and the number is a new one.
26. **[first]** As `third`, `/plugins/lxc-learning/learners`: nothing of the learners shows.
27. Long names, and names from right to left: the stand-in has short ones, so change the text of a name with the inspector. The level stays in
    sight, the name is cut or wraps without pushing it. More than 50 learners cannot be made here (30 new browsers an hour): copy a line sixty
    times with the inspector to see the scroll; "Show more" is covered by the tests only.

### Leaderboards (K-19)

28. **[first]** As `owner`, `/leaderboards`: you are not listed. The notice can be read whole on a phone, in French too, its button in reach. Appear: your row
    shows. As `other`, who has not asked, you see `owner` and are not listed yourself. Stop, from a second window of `owner`: gone at once.
29. "Remove from my account" also takes you off the lists.
30. Copy a row of somebody else sixty times with the inspector: your own stays in view while the list goes by. A long name, and one from right to left.
31. Hide a language on Progress in one window of `owner`, then look at the lists as `other`: that language is not there.

### The editors of a language (C-28)

32. In the dictionary, as `owner`, add the language `qts`, never a real one. Phone and computer: "Edit the on-screen keyboards".
33. Add three keyboards; name, order and remove them. A row of sixteen keys; one with combining signs; one in Arabic letters, its first key on the
    left. The preview looks like the keyboard of Play. A wide row scrolls in its field. On a phone with its keyboard open, Publish stays in reach. Closing with
    changes asks first.
34. **[first]** Two tabs on `qts`: change the names in one and publish, then the keyboards in the other and publish. Both changes are there. Then change
    the same thing in both: the second is told, and nothing is overwritten. The same with the grammar.
35. On `qtp`, add the language, then publish a keyboard. In Play, it is offered. Cut the network: it is still there. Change it, play online once: the new one
    shows. Remove it: it goes.
36. The preview and the fields, with VoiceOver.

### The course editor, after the changes in exercises (K-15, K-18)

37. As `owner`, "See as a learner" on a lesson of `lxc-learning`: its exercises play in three steps, marked "Preview". Back to the editor returns to the
    same place.
38. K-18, phone, in French. A lesson with a recording: mark a sentence while it plays, hear it alone, correct its moments, and find it in the exercises of the
    learners' view.

## Afterwards

Stop the servers, put `ARANGO_DB=leksis` back in `apps/api/.env`, and drop `leksis_browser_checks`, and no other database. If set A was used logged in, tear
down what the test account published. Write what passed, and what was not run, in the skill `leksis-testset`, under the matrix.
