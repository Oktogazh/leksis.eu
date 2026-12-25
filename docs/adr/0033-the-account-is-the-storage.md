# ADR-0033 — Logged in, everything lives on the account

- **Status:** **Accepted** on 2026-12-25.
- **Date:** 2026-12-25
- **Deciders:** Alan Kersaudy (`docs/plan/2026-12-25-public-by-default.md`, Q2 and group C). What is marked *default* was chosen in the build.
- **Amends:** ADR-0005 (the profile record), ADR-0017 (the theme and the preferences of a browser), ADR-0024 (what a login does with what was done logged out).

## Context

Levels, lessons and practice days followed the account, but the settings did not, so each device asked again. And whoever logged in took what had been done in the
browser before, even on a machine others use.

## Decision

1. **Logged in, everything is on the account; logged out, in this browser.**
2. **The settings join `eu.leksis.profile`**, as an optional `settings` object: theme, language practised last, hint, keyboards, and the settings of Translate. No new
   record type: that record already held the language of the pages. Only what was chosen is written. The languages and the settings are saved
   apart, each on the record as it is then (`swapRecord`), so that neither undoes the other.
3. **On connecting, the account's settings replace the browser's.** An account without any takes those chosen here. A change that could not be saved is kept in the browser under
   the account's name, also through a logout, and is the latest word at the next connection. Each setting is saved by itself, never the whole of them, so a page left open does not undo
   what another device chose. *Default:* on two devices, the last change of one setting wins.
4. **What was done logged out joins an account without progress, and is dropped by one that has some**: a progress record or a practice day. Until the account's server has answered,
   nothing is dropped and the session is not linked. The login window says it, to those who have something to lose.
5. **Logging out saves first, for four seconds at most, then empties the browser** of levels, courses, lessons, days and settings. What stays: what could not be sent yet; and the
   secret of the learner session, under the account's name. That last one keeps a browser one device: a progress record holds at most 100 of them per
   language, and a new one at each login would use them up. The theme and the language of the pages stay, so that the page does not change under the reader's eyes.
   Logging in to another account without logging out empties the settings of Translate too.
6. **A profile without languages is one that only keeps settings**: the dictionary asks for them all the same, once per browser when the answer is none (*default*).

## Not on the account

- **Course drafts.** The plan had them follow. What is on an account is public, and a draft is seen by its owner alone (ADR-0025). They already are on
  Leksis's server and open from any device.
- **A translation being typed**, for the same reason: it stays in this browser until it is sent.
- **Where one stopped in a recording.** It stays in the browser while one is logged in. Finished lessons do follow.
- The keys of the login, the secret of the learner session, and copies that can be fetched again.

## Consequences

- The theme, the last language and the settings of Translate are public, like the rest. The privacy page says so.
- The code that added the sessions of a browser together at login (`joining`) is gone.
