# Grammar and labels

Each language says for itself which grammatical words its dictionary uses, and what they are called there: *n.* and *nf.* in French, *ak.* in
Breton. It is done once, on the page of the language, with **Declare or rename a label**. Every entry then uses it.

## Tag and label

- A **tag** is for machines, the same in all languages: `NOUN`, `Gender=Fem`. Leksis takes them from
  [Universal Dependencies](https://universaldependencies.org), used by linguists for a great many languages.
- A **label** is for readers, in the language itself: a full form, and an abbreviation if the dictionary prints one.

Entries carry tags only. If you correct a label, every entry shows the new one. A tag that nobody has named yet shows as it is, and the page of the
language lists those left to name.

## Primitives

The building blocks. Declare only what the language uses, since only that is offered when somebody writes a word:

1. the **parts of speech**: noun, verb, adjective…;
2. the **features**: gender, number, case, tense…, then their **values**: feminine, plural…;
3. the **inflection classes**, if words are sorted by declension or conjugation group;
4. the **lexicographic labels**, which say how a word is used: *archaic*, *familiar*, *botany*;
5. the **plain abbreviations** of the dictionary, such as *s.o.* for *someone*.

If Universal Dependencies has no word for something, the language can declare its own. The Breton singulative is one.

## Categories

A category is a kind of headword: noun, then feminine noun, then feminine noun of the second declension. For each, say **which features define a
headword of it**, such as gender for nouns. Whoever adds a word then goes one step at a time: noun, then feminine.

You can name a category with a single abbreviation, like *nf.* Without a name, its parts show one after the other: *n. f.*

What a word's forms are, its plural for instance, does not go here but in [the inflection tables](/docs/inflection).
