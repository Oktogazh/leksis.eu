# Records and lexicons

Leksis is built on the [AT Protocol](https://atproto.com). What people write is stored as records on the server of their account, their PDS. Leksis reads them from the
public stream of the network, checks them, and builds an index. Any other app can read the same records.

A **lexicon** is the schema of one kind of record. Those of Leksis are in the
[`lexicons` folder](https://github.com/Oktogazh/leksis.eu/tree/master/lexicons) of the repository.

| Lexicon | Key | What it holds |
|---|---|---|
| `eu.leksis.language` | the tag | names, grammar, keyboards and spelling of a language |
| `eu.leksis.entry` | generated | a word |
| `eu.leksis.paradigm` | from its categories | inflection tables and their rules |
| `eu.leksis.relation` | generated | same meaning, or opposite, between two sets of senses |
| `eu.leksis.cognate` | generated | same origin, between two words |
| `eu.leksis.source` | the OCLC number | a work that examples cite |
| `eu.leksis.segment` | generated | a translation or a correction of a sentence of a corpus |
| `eu.leksis.vote` | from the sentence and the version | a vote for or against |
| `eu.leksis.comment` | generated | a comment on a sentence |
| `eu.leksis.rating` | the course | one to five stars for a course |
| `eu.leksis.progress` | `self` | levels, courses and finished lessons |
| `eu.leksis.practice` | the day | one day of practice |
| `eu.leksis.profile` | `self` | preferences |

`eu.leksis.defs` holds the shapes that several of them share.

## Rules worth knowing

- **Records are whole.** A change is a new version of the full record, never a patch. For an entry, `subject` holds the address of the version it follows.
- **The last one wins**, whoever wrote it, for the dictionary. Former versions are kept, marked as no longer current. For the sentences of a corpus,
  [votes](/docs/votes) decide.
- **A record that contradicts itself is ignored**: one that uses a feature it does not declare, or goes over a limit of its lexicon. The version before stays.
- **A deleted record leaves the index.** The most recent of those left takes its place.
- **Lexicons may still change** until version 1.0, without staying compatible.

Corpora and courses are not records: they are loaded into Leksis, see [Making a plugin](/docs/plugins). Answers to exercises are private and never written as records.
