# ADR-0036 — The server holds a key and signs for the login

- **Status:** **Accepted** on 2026-12-25; built.
- **Date:** 2026-12-25
- **Deciders:** Alan Kersaudy (`docs/plan/2026-12-25-public-by-default.md`, Q1 and A3). What is marked *default* was chosen in the build.
- **Amends:** ADR-0002 (login in the browser only).

## Context

An app without a key of its own is a *public client*: the servers of the AT Protocol end its sessions after two weeks, used or not. Leksis asked
everybody to log in again twice a month. An app that proves who it is with a key keeps them much longer: Bluesky's server gives two years, and three
months without opening Leksis. A key cannot live in a web page, which anybody can read.

## Decision

1. **The API holds the key and signs; the session stays in the browser.** To log in and at each renewal, the browser asks `POST /oauth/client-assertion` for a
   statement, "this is Leksis", good for one minute and for one account's server. The tokens never reach us. This is the "client assertion backend" of the
   AT Protocol's proposals, not a login on our server.
2. **What it signs, and for whom.** The browser proves that it holds a key (DPoP proof, made for this address, less than 5 minutes old); the statement names that key
   (`cnf.jkt`), the server it is for (`aud`), and nobody. We learn which server an account is on, not which account. No list is kept.
   The proof's `jti` is not remembered (*default*): replaying one only gives a statement tied to a key the thief does not have.
3. **The key is made by the API** the first time, and kept in the database (`loginKeys`, *default*): nothing to set on the server, no change to the deployment. The public
   half is at `/api/oauth/jwks.json`, named in `client-metadata.json`. **A copy of the database contains the key**: treat one as a password.
4. **Sessions opened before are renewed with the key**, without a new login: the protocol's server allows a session to go from no key to a key, not back.
5. **A local run has no key** and logs in as before (loopback client).
6. **The library does not allow a browser to do this** (`@atproto/oauth-client-browser` 0.4): the client is built as a public one, then given the key (`auth/server-key.ts`).
   Its test runs the library whole in front of our real routes; read it before raising the library's version.

## Consequences

- **Easier:** people stay logged in for as long as they come back within three months.
- **Harder:** a renewal needs our API as well as the account's server. When it does not answer, the session waits and is tried again.
- Losing the key ends every session, once. To change it on purpose, or if it leaks: a new name in `LOGIN_KEY_ID`, a release, and everybody logs in again.
- Anybody can ask for a statement for a key of their own. It gives no access to any account: a login still has to be accepted by its owner, and its answer goes to leksis.eu only.
