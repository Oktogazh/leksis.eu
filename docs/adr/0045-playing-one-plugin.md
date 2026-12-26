# ADR-0045 — Playing one plugin, and correcting one's own text

- **Status:** **Accepted** on 2026-12-26; built.
- **Date:** 2026-12-26
- **Deciders:** Alan Kersaudy: "Play this plugin" gave sentences of other plugins, which is a bug; and one person may find several of their own versions right. What is
  marked *default* was chosen in the build.
- **Amends:** ADR-0022 §9 (Play chosen by language, never by plugin), ADR-0044 §7 (a correction votes against one's own text).

## Decision

1. **Play has a third source, beside a language and the finished lessons of a course: one plugin.** Its address is `/?study=<language>&plugin=<key>`, and every draw is
   `GET /learn/next?language=&plugin=`, which takes sentences from that plugin's corpora and from no other. When none is left, the page says so: it never falls back on
   the others. The exercises, the levels and the points are the ordinary ones.
2. **Play says it before the first sentence**, in a band with the title of the plugin and one way out, "Play everything". The finished lessons of a course use the same band. The
   languages offered are those of the plugin, and changing language stays in it.
3. **The button opens the plugin in the language it is about** (*default*): the one its course teaches; that of a corpus of three languages or fewer; else the one practised
   now, or one played before, when the plugin has it. A plugin with a course has the button too, "Play all its sentences", beside "Practise finished lessons".
4. **Not for a private plugin, nor for the texts of the app.** The sentences of a private plugin still come in ordinary play (ADR-0022 §9): to hand them out by plugin
   would be to give its content away.
5. **What one played elsewhere does not count in a plugin**: a small corpus would otherwise seem all played. Within it, a sentence waits for half of the plugin's sentences.
6. **Correcting one's own text casts no vote.** Judge asks, under the former text, whether to remove it; both stay if one says nothing. Correcting somebody else's text
   still votes against it. If the page could not read whose text it is, no vote is cast.
