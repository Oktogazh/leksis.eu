# ADR-0025 — Verified accounts, and the course editor

- **Status:** **Accepted** on 2026-12-23. The account check is built; the editor follows in the same
  queue item.
- **Date:** 2026-12-23
- **Deciders:** Alan Kersaudy (a first version of the editor, 22 December). The choices below were made
  in the build.
- **Amends:** ADR-0002 ("the API is never in the auth path"), ADR-0022 §9 (a private plugin's lessons
  are closed to everyone).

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

## Consequences

- Each of these requests costs one more, to the account's PDS.
- If the directory of accounts (`plc.directory`) cannot be reached and a key is not remembered (ten
  minutes to an hour), the answer is "try again", not a refusal.
- Used tokens are remembered in the API's memory: after a restart, one still valid could be used
  again, for a minute. There is one API process.
- A replaced key may be accepted for up to an hour.
- For development, `scripts/stand-in-pds.mjs` signs real tokens for invented accounts. The API believes
  it only when started with `DEV_PLC_URL`, which it ignores in production; the script is in neither
  image.
