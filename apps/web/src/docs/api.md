# The API

Leksis answers in JSON at `https://leksis.eu/api`. Reading needs no key and no account:

```bash
curl "https://leksis.eu/api/languages?locale=en"
```

| Address | What it gives |
|---|---|
| `/languages?locale=en` | the languages, with their names in one of them |
| `/languages/br/dashboard` | the figures and the latest changes of a language |
| `/languages/br/labels` | its grammatical labels, with how many entries use each |
| `/languages/br/paradigms` | where its inflection tables are |
| `/entries?q=&l=` | words that start with `q`, in the languages `l` |
| `/entries/<key>` | one entry, and where its record is |
| `/translate?q=&from=&to=` | translations, through other languages too |
| `/sources?q=` | the works that examples can cite |
| `/corpora/plugins` | the plugins and their corpora |
| `/leaderboards` | the [leaderboards](/docs/leaderboards) |
| `/activity` | the figures of the [activity page](/activity) |

## Before you rely on it

- **It gives addresses, not contents.** For a word you get its spellings and the address of its record, `recordURI`. The definitions are read on the
  server of its author, with `com.atproto.repo.getRecord`.
- **It may change without notice** until version 1.0. The [records](/docs/lexicons) are the lasting part.
- **Searches are limited** to one every few seconds for each internet address. Sooner, it answers 429 and says how long to wait.
- **A page on another site cannot call it** from the browser. A program or a server can.
- **You write through your own account**, by publishing a record on your server. Leksis picks it up within seconds.
