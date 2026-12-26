# ADR-0049 — Stars for courses

- **Status:** **Accepted** on 2026-12-26; built.
- **Date:** 2026-12-26
- **Deciders:** Alan Kersaudy (`docs/plan/next-run.md`, section 14). What is marked *default* was proposed there and chosen in the build.
- **Amends:** ADR-0046 (what goes with a deleted plugin).

## Decision

1. **One to five stars**, for plugins that carry a course, from people with an account who **added the course and finished a lesson** (*default*), never from its owner. No words with them
   (*default*): words need somebody to moderate them.
2. **A public record on the person's own server**, `eu.leksis.rating`: `plugin`, `stars`, `createdAt`. Its key is the plugin's, so an account has one for each course, writes over it to
   change it, and deletes it to take it back. The app says that it is public before the first star.
3. **The index copies them** into `ratings`, one document for each record, from the firehose. A record whose key is not its plugin, or whose stars are not a whole number from 1 to 5, is refused. Nothing is
   kept about a course that does not exist.
4. **Whether a rating counts is worked out when it is read**: the account added the course at some time, finished a lesson, is still in use, and does not own the plugin. A lesson heard of after the
   stars, or a course added and later removed, needs no special case.
5. **The plugin's card and page show the mean and the number.** Under 3 ratings, the number alone (*default*): one person would otherwise decide.
6. Deleting a plugin removes its ratings from the index. The records stay on their authors' servers, and count again only if they are written again.

## Consequences

- The API sends `rating` with each plugin: `{ count, mean }` or null. It never says who rated: that is in the public records only.
- The lexicon has to be published with the others (`scripts/publish-lexicons.mjs`).
- Nothing orders plugins by stars.
