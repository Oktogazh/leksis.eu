# ADR-0032 — Public by default, and a way out of everything

- **Status:** **Accepted** on 2026-12-25; released in v0.43.0.
- **Amended by ADR-0039:** without an account one follows no course, and is on no list (§1).
- **Date:** 2026-12-25
- **Deciders:** Alan Kersaudy (`docs/plan/2026-12-25-public-by-default.md`, questions 3 and 5, slices B1 to B3). What is marked
  *default* was chosen in the build.
- **Supersedes the consent parts of:** ADR-0024 (saving is asked), ADR-0027 §4 (the agreement about votes), ADR-0030 (asking to appear) and
  ADR-0031 §3 and §4 (a name is an agreement of its own). The rest of those ADRs stands.

## Context

Somebody who logged in was asked up to four things: to save their progress, to let their votes weigh by their levels, to appear in the
leaderboards, to show their name to the owners of their courses. Each had its own link on the server, its own way back, and its answer in
one browser, so that every new device asked again. Yet what is on an account of the AT Protocol is public by nature, as a like on Bluesky is.

## Decision

1. **Logging in is the choice.** With an account, one's progress is saved on it, votes weigh by the levels, the account is in the leaderboards, and the
   owners of the courses one follows see its name. Nothing is asked, and there is no setting for each. Without an account, nothing of that
   happens: one stays a number.
2. **It is said before.** The login window says that the name, the levels and the activity are public, and links to a page of the docs, "Terms of use and
   privacy" (`/docs/privacy`), also linked from the footer. There is no notice for those who logged in before (Alan is the only one).
3. **One link**, `learners.did`, written by `PUT /learn/me/account`. `board`, `named` and `leftAccount` are no longer written. On sessions not
   opened since, they allow nothing, but a language hidden there stays hidden, and levels that weighed for an account are not lent to another.
4. **Hiding a language stays**, and takes effect at once: out of the leaderboards, no level for the owners of courses. The records on
   the account still name it, and the page says so.
5. **`leaderboardMembers` now holds the accounts that are not in use**, as the network announces them. They are neither listed nor named until they are in use
   again; a deleted one loses its sessions. Nothing is kept of accounts that were never here.
6. **"Delete my Leksis data"**, at the end of the progress page, replaces every partial way back. The account's name is typed to confirm. In this order:
   saving stops; `DELETE /learn/me/data` removes the account's sessions, answers, numbers and place, all or nothing; every `eu.leksis.*` record leaves the account's own
   server; the server's copy goes once more, for what another device brought back meanwhile; the browser forgets the account; it logs out. Another tab saves nothing
   during that time, and starts afresh after it. A failure leaves the window open: trying again goes on from what is left, and closing it saves again.
7. **The records are listed from the server they are deleted from**, through the login, not from the one the public directory names, and until a
   listing comes back empty. The first version said "deleted" without having deleted anything when the two differed.
8. **What stays** (*default*): published courses, since people follow them, and drafts of courses; the rating of exercises, which leads to nobody; a language
   added to a corpus, without the name of who added it.
9. **The database still archives former versions of sentences** with the DID of their author, and the mark that a record was deleted, without its text. The page says so.
   Taking the DID out of them would change the rule that versions are archived: it is Alan's to decide.
10. **What was done logged out before coming back to an account is linked to it too**, after it was added: otherwise the owner of a course saw the same person twice, and
    deleting left it behind.

## Consequences

- **A device still logged in starts the account anew**, from nothing, at its next visit. The window asks to log out there first.
- Whoever wants to keep playing without being seen uses another account, or none. The page says it.
- The languages somebody learns can be personal data of a sensitive kind in Europe. **The page was not read by a lawyer**, names no address to write to,
  and does not say how long the web server's log is kept, which is not settled.
- An app of before this one, still open in a tab, calls routes that no longer exist: it is refused, and goes on by itself after a reload.
