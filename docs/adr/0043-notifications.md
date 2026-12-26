# ADR-0043 — Notifications on the device: a lesson is waiting

- **Status:** **Accepted** on 2026-12-26; built.
- **Date:** 2026-12-26
- **Deciders:** Alan Kersaudy asked for the due lesson to show on the home screen of an iPhone, as a message if possible, for the installed web app. What is marked
  *default* was chosen in the build.

## Decision

1. **One notification, in three places**: the red dot on Learn, as before; the number on the icon (Badging API); a message (Web Push). All follow one rule,
   `dueLesson`, read in the time zone of the device.
2. **Accepted for each device**, from Learn, by a press: browsers want one, and an iPhone gives the number with the same permission, to an app of the home screen only.
3. **Once a day at most, from 9:00** where the device is. None after 14 days without opening Leksis there. *Default.*
4. **The message is sent empty.** The words, in the language of the pages, are kept on the device and shown by `sw.js`. The service that carries it learns
   nothing of the lesson, and no encryption library is needed.
5. **The key that signs is made by the API** and kept in the database, as the login's is (ADR-0036): nothing to set on the server. If it is lost, everybody has to accept again.
6. The server writes only to the services of Apple, Google, Mozilla and Microsoft, never to another address a browser may send.
7. `noticeDevices` holds the address, the learner session, the time zone, the last opening and the last day told. It goes at logout, with "Delete my Leksis data", and when the
   service says that the address is gone.
8. **`sw.js` does notifications only.** It keeps no page: playing offline is as before.

## Consequences

- A lesson finished on a computer is known to the server, so the phone is not told; its number stays until Leksis is opened there.
- Every notification is listed on the page `notifications` of the docs. A new one is added there, and in `apps/web/src/lib/notices.ts`.
- The native apps will have their own way to send; the rule stays.
