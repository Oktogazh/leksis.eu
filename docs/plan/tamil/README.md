# Tamil: what is published, and how

- **The account `ta-bot.leksis.eu`**, on our PDS, publishes what is about Tamil (Alan, 2026-12-24). `bash scripts/create-ta-bot.sh`
  creates it over SSH and publishes `language-record.json` from it, under the key `ta`: the names of the language and its on-screen
  keyboard. Its password is made on the server and stays there. The script can be run again after a change to the record.
- **`apps/api/corpora/ta-first-words/` and `apps/api/courses/tamil-first-words/`**: 56 words and 8 lessons, to be imported by
  every deploy under that account. **The account must exist first**: the import stops the deploy when it cannot find its uploader, and on
  2026-12-24 it did not exist, so v0.39.0 went without. Then add to `.github/workflows/ci.yml`, after the lines of the same kind:

  ```
  docker compose exec -T api npm run import-corpus -- corpora/ta-first-words --uploader ta-bot.leksis.eu
  docker compose exec -T api npm run import-course -- courses/tamil-first-words --uploader ta-bot.leksis.eu --skip-media
  ```

- **A Tamil speaker should still read the words and lessons**: Claude wrote them. The hints are marked "to verify".
- **Nearly every gap of a single word needs its translation.** By the rules of 2026-12-24, a gap found only with the translation brings
  no points and becomes less relevant, so these gaps are to disappear one after the other, and the words that stay in play are those
  with a letter that can be worked out. Short sentences would serve better: to be written with a speaker.
