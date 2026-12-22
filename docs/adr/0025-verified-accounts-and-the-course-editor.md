# ADR-0025 — Verified accounts, and the course editor

- **Status:** **Accepted** on 2026-12-23. Built: the account check and a first version of the editor.
- **Date:** 2026-12-23
- **Deciders:** Alan Kersaudy (a first version of the editor, 22 December). The choices below were made
  in the build.
- **Amends:** ADR-0002 ("the API is never in the auth path"), ADR-0022 §9 (a private plugin's lessons
  are closed to everyone), ADR-0023 (its last consequence: a corpus import no longer writes over a
  plugin title set in the app).

## Context

Until now the API wrote nothing on behalf of an account, so it never had to know who was calling.
The editor changes that: only a plugin's owner may read its drafts or publish. A DID sent by the
browser proves nothing: anyone can send any.

## Decision

### Who is calling

1. **AT Protocol service auth.** The browser asks its own PDS for a token
   (`com.atproto.server.getServiceAuth`), signed with the account's key; the API verifies it. No
   session, cookie or secret is added to the server, and the API never sees the account's own tokens.
   Login stays entirely in the browser (ADR-0002).
2. **Verified with the maintained packages** (`@atproto/xrpc-server`, `@atproto/identity`), in one
   place, `apps/api/src/account/verify.ts`: audience, method, expiry, and the signature against the key
   of the account's DID document. Added on top: only a plain account DID, five minutes of life at most,
   and **one use per token**.
3. **The audience is `did:web:leksis.eu`** and each route has its own method
   (`ACCOUNT_METHODS`). Nothing has to be published for this: a PDS signs for any audience, and only
   our API reads it as its own name. No setting is needed on the server.
4. **The permission already granted covers it** (`transition:generic`), so nobody logs in again.
5. **A token is never kept, logged or put in an address.** The browser asks for a new one for each
   request.

### Used for

6. Every read and write of the editor, and the lessons of a private plugin for its owner. Everything
   else stays as it was: public reads need no account, and a learner session is attached to none
   (ADR-0024).

### The editor

7. **A working copy is the published course with the drafts over it.** A draft is one document per
   lesson, and one for the fields of the course. A draft equal to what is published is removed; a new
   lesson is a new id in the list of lessons.
8. **A save says which content it started from**, by a tag computed from that content. If the stored
   one is different, nothing is written and the answer carries it: the writer chooses. Saving the same
   content twice is not a conflict, so a save whose answer was lost can be repeated.
9. **The browser keeps every change until the server has it**, per account and per tab. A reload, a lost
   connection or an expired login loses no text.
10. **Publishing publishes what was checked.** The check returns the tag of the whole working copy;
    publishing with another one is refused. It uses the importer's validator, sanitiser and publishing
    function, raises the last number of the version, and removes the drafts in the same transaction.
11. **The course's title is the plugin's title** once published from the app, and a corpus import then
    leaves it alone (`titleFromApp`).
12. **The link to a recording is tested in the browser, never fetched by the API**, which would otherwise
    request any address somebody types.

Left for later: the learners' view, creating sentences from moments of a recording, restoring an earlier
version, starting a course in the app, and several teachers for one plugin.

## Consequences

- Discarding removes the drafts for good: they were never published, so there is no version to keep.
- A text the browser could not save is in that browser only, until it opens the editor again.
- Each of these requests costs one more, to the account's PDS.
- If the directory of accounts (`plc.directory`) cannot be reached and a key is not remembered (ten
  minutes to an hour), the answer is "try again", not a refusal.
- Used tokens are remembered in the API's memory: after a restart, one still valid could be used
  again, for a minute. There is one API process.
- A replaced key may be accepted for up to an hour.
- For development, `scripts/stand-in-pds.mjs` signs real tokens for invented accounts. The API believes
  it only when started with `DEV_PLC_URL`, which it ignores in production; the script is in neither
  image.
