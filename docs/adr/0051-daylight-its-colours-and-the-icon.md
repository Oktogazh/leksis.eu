# ADR-0051 — Daylight, its colours, the logo, and one page of settings

- **Status:** **Accepted** on 2026-12-28; built.
- **Date:** 2026-12-28
- **Deciders:** Alan Kersaudy, who chose the look, the logo and the mixes on drawings of the app's own screens (`docs/plan/2026-12-27-new-look-and-omnilingual.md`). What is marked
  *default* was chosen in the build.
- **Amends:** ADR-0033 (what follows the account).

## Decision

1. **A look is styling only.** It adds, moves and hides nothing, on any screen. There are two: **Daylight**, which everybody gets, and **Classic**, the one before it, unchanged.
2. **Classic is the app without `theme/daylight.css`.** Daylight's rules follow the classes the components already have, so a new page gets the look by being written like the others.
3. **Colours can be chosen in Daylight**: five mixes (Sky, Lagoon, Meadow, Dawn, Heather) or one's own, from two hues, the main colour and the light behind the page. Every colour turns its hue
   and keeps its luminance, so what is readable in Sky is readable in all of them. **Red, orange and yellow are not offered as a main colour** (*default*): in an exercise they mean a mistake
   or a second try.
4. **The logo is an L and a dash** on the shape of the masked word, with a gradient. Since v0.59.1 the shape and the letters are puffed, lit from the top left; the outline is the same. It follows the colours chosen, in the tab of the browser and **on the home screen of a phone**.
5. **The API draws the icons** at `/icons/<main hue>/<file>`, with the manifest that names them: a phone reads an address, it cannot be given an image the page made. No image library: the
   shape and its light are worked out once for each file (up to half a second), and a colour then takes the server up to 50 ms. Blue ones are files of the web app. There is no SVG since v0.59.1: one drawing,
   the same everywhere.
6. **Settings are one page**, `/settings`: interface, exercises, translation, account. What was in the panel of Translate is there too, and stays in its panel. The look and the colours are in
   `eu.leksis.profile`, with the rest of what a person chose (ADR-0033).
7. **Only the shape under Play, Translate and Learn moves** from one to the other. Movement between languages waits for more work.
8. **Shadows are short**: none reaches further than the empty space around what casts it, so nothing cuts one. The ring of the keyboard focus is a shadow too: a rule that sets one on
   something that can have the focus writes the ring before it (`colours.test.ts` checks it).
9. **One light falls on the whole page.** What is narrower than the page and is not a card, such as the title of a page or the strip of a lesson's player, has no ground of its own: a white
   one would cut the light.

## Consequences

- On an iPhone, the icon already on the home screen never changes: Leksis has to be added again. The page of settings says so.
- A phone with Android looks at the manifest from time to time, so an installed app may keep its former icon for a while.
- The addresses of the icons end with the number of the drawing (`LOGO_VERSION`), so that a browser does not keep the former one. It goes up each time the drawing changes.
- An account that holds a look this version does not know is shown Daylight, and keeps what it holds until another is chosen.
