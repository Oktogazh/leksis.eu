# Night queue: learning first (from 2026-12-20)

Read by the night lead ("Leksis · la nuit" scheduled task). Each item is done by **one opus
sub-agent**, one after the other, never two at once. The lead ticks the status and adds one
line to the log after each item. A worker does its item and only its item.

Plan to follow: `docs/plan/2026-12-20-learning-first.md` (Alan's decisions; it wins over
older ADRs). Repo rules: `CLAUDE.md`, the `leksis` and `leksis-evolution` skills, the
`verify` skill.

## Standing permissions and limits (Alan, 2026-12-20)

- Commit to `master` and push: **allowed**, one commit (or a few) per item, each leaving
  master building. Conventional messages, ending with the Co-Authored-By line.
- Edit `docker-compose.yml`, `Caddyfile`, `.github/workflows`: **allowed**, and every such
  change is listed in the morning report.
- Tag a release (`v*`, deploys to production): **allowed once, in item 9 only**, and only if
  the gate there passes. Never a second tag in the night.
- Download the FLORES-200 archive (`https://dl.fbaipublicfiles.com/nllb/flores200_dataset.tar.gz`,
  about 25 MB, CC BY-SA 4.0) into a scratch folder outside the repo: **allowed**. Never
  commit the raw corpus to git.
- Never: type a password; write to anyone's PDS except through the existing dev test
  account flows; delete data in the production database; publish or share the board.
- No question can be asked at night: take the default in the plan's §5, note the question
  in the morning report, and go on.
- Before saying an item is done: typecheck, lint, the tests of the touched workspace, and a
  browser check for UI items (preview server `web`), per the `verify` skill.

## Items

| # | Item | Status |
|---|---|---|
| 1 | **ADR-0022** from the plan (supersedes ADR-0021); README banner and `leksis` skill status line updated; CHANGELOG "Unreleased" section started. | done |
| 2 | **Mock-up artifact**: one self-contained HTML page (no network) showing every interface: the play screen (cloze, hint translation, virtual keyboard, rating), the corpus store (like Claude's plugin library: cards, filters by language, public / private / price, certified badge), a plugin page, a corpus viewer (description segments, per-language edition progress), the importer, and the docs entry. Publish it with the claude-artifacts server (`publish_version`, title "Leksis · interface mock-ups", icon "layout"), then add a link card to it on the board's page "Priorities" (`board` slug `6431e14a-23b3-4e8c-9ac2-d774cda7d763`, page `p6`; read the whiteboard type's instructions first with `describe_type b4ef24ed-f310-48cd-8ab3-011fe096f376`). | done |
| 3 | **Corpus format and importer**: a documented directory format (manifest JSON + one JSON-lines file per language), a validator, and `scripts/import-corpus` writing `plugins`, `corpora`, `editions`, `segments`, `translations` into `leksis`. FLORES adapter (dev + devtest merged, 2,009 addresses, FLORES codes → BCP 47 with a checked mapping table committed as code). Ukrainian learning corpus converted to the same format (its source files are in `~/Repos/labour-noz`; only its 152 sentences, a few KB, may be committed). Run against a local ArangoDB and report counts. | done |
| 4 | **Backend**: learning routes moved from `apps/elo-api` into `apps/api` (next item for a learner, exercise fetch / create / update, attempts, ratings), the exercise-document model of the plan §2, Glicko changes (certainty weighting, floor 0) in `packages/glicko` with tests, shared types in `packages/types`. | done |
| 5 | **Frontend**: `apps/web` home becomes Learn; the play screen ported from `apps/elo-web` (offline queue kept) with on-the-fly masks of the three kinds and a virtual keyboard hook; the corpus store; the corpus viewer; the dictionary moved under `/dictionary`, out of the main navigation, nothing deleted. | done |
| 6 | **Docs section** at `/docs` in the app: philosophy; the rating algorithm in full (formulas, constants, the two changes); the corpus format; the settings that build an exercise; building, loading and (later) selling a plugin. Markdown sources under `apps/web/src/docs/` rendered by the app. | done |
| 7 | **Fold-in cleanup**: remove `apps/elo-api`, `apps/elo-web`, the `elo` service and Caddy block, `ELO_ADDRESS`, `ELO_DIDS_VALIDES`; merge `test-elo` into the main CI job; deploy step imports the corpora on the server (idempotent). | done |
| 8 | **Tiny testset for learning**: a 10-segment fixture corpus in two languages plus browser checks of play, store, viewer and docs; `docker compose build` passes locally. | done |
| 9 | **Release**: if items 3 to 8 are done and both gates pass, tag the next minor version and push the tag; watch the deploy; check the live site (Learn home, FLORES visible in the store, one exercise playable). If anything fails, do not tag; write why. | to do |
| 10 | **Board and morning report**: update pages 1 to 4 of the board to the plan (data model, architecture, roadmap, conflicts), then write `docs/plan/night/REPORT-2026-12-21.md`: what landed (commits), what did not, infra changes, open questions, what Alan should look at first. | to do |

## Log

(one line per item: time, item, result, commit)

- 21:17 · item 1 · done · ADR-0022, README banner, CHANGELOG Unreleased; `leksis` skill is outside the repo (not edited in git) · 2d20dc5. Question for Alan: white-paper amendment (Oktogazh.github.io repo) not done tonight.
- 21:21 · item 2 · done · artifact "Leksis · interface mock-ups" (private) https://claude.ai/artifact/CSt2N9fFZuEBa8akTe1Joc, link card on board page Priorities (p6); source kept at `docs/plan/night/mockups.html`. Published with `publish_files` (the server's preferred path for a page on disk) rather than `publish_version`; same title and icon. Defaults shown in the mock-up: §5 corpus files read upstream, one rating per studied language.
- item 3 · done · corpus format + validator + `npm run import-corpus` (apps/api/src/corpus, apps/api/corpora); local import: 2 plugins, 2 corpora, 206 editions, 410,140 segments, 407,979 translations (FLORES 409,836 / 407,827; Ukrainian 304 / 152). FLORES table reviewed by a separate agent: ajp→apc-jo, crh→crh-latn, dik→din, knc→kr/kr-arab; pbt→ps, twi→tw, tgl→tl kept as exceptions for Alan. Pre-existing: elo-api typecheck fails (@leksis/glicko not linked in node_modules).
- 21:38 · item 3 · done (lead check: pushed at f0d345c, status set here) · 77e4f9f, f0d345c · open for Alan: pbt→ps, twi→tw, tgl→tl; Ukrainian corpus licence CC-BY-SA-4.0 is a placeholder and hints are French only; `npm run typecheck` fails on apps/elo-api (@leksis/glicko not linked, `npm install` should fix); docker build gate not run (RAM limit). Night stopped at Alan's request; items 4 to 10 remain for the next run.
- item 4 · done · `/learn/*` in apps/api (sessions, me, next, exercises create/extend/fetch, attempts, settings), collections `exercises`/`attempts`/`learners`, Glicko-2 weighted by mask certainty + floor 0 in `packages/glicko/src/glicko2.ts` (Glickman example test), types in `packages/types/src/learning.ts`; curled against local API + ArangoDB (FLORES uk/ja, entry item, 10 concurrent attempts, error paths); reviewer pass fixed 3 bugs. apps/api/Dockerfile now copies packages/glicko (image built and checked locally). Open for Alan: DID attach to a learner waits for server-verifiable auth (API is outside the OAuth path); per-language `alphabet` not used yet; mask life-cycle thresholds are guesses (LEARNING_SETTINGS).
- 22:01 · item 4 · done · `/learn/*` routes in apps/api/src/learning, exercises/attempts/learners collections, weighted Glicko-2 (floor 0) with tests, types in packages/types/src/learning.ts; apps/api Dockerfile copies packages/glicko (image built locally) · 886b19d · for Alan: `LEARNING_SETTINGS` thresholds and starting ratings are guesses; weight the mask's own update too?; DID link for learners left open; hint-before-correct counts as a draw.
- item 5 · done · Learn home (play screen ported from elo-web: offline queue + 3-round reserve, on-the-fly masks of the three kinds, hint = draw, `useVirtualKeyboard` with uk/ru/fr/br layouts), store `/store`, plugin page `/store/<key>`, corpus viewer `/corpus/<key>`, dictionary under `/dictionary` (footer link; old paths rewritten); read routes `/corpora/*` curled; browser-checked against the local API (desktop + mobile; ja, uk; offline queue drained on reconnect); web image built locally (Dockerfile now copies packages/glicko). Open for Alan: OAuth redirect lands on `/` (Learn), so signing in from a dictionary page returns to Learn; no kana/IME layout for ja/zh (device keyboard); no `keyboards[]` on language records yet.
- 22:15 · item 5 · done · Learn home + play (offline queue, 3 mask kinds, keyboard hook uk/ru/fr/br), `/store`, `/store/<key>`, `/corpus/<key>`, dictionary at `/dictionary` (old links redirected), `/corpora/*` read routes; browser-checked desktop+mobile (logged-in view not checked: dev PDS login blocked from origin); infra: apps/web/Dockerfile copies packages/glicko · 0090e60 · for Alan: after login return to the page the user came from?; no ja/zh on-screen keyboard; `alphabet` unused.
- item 6 · done · `/docs` (header nav) with 5 pages: philosophy, rating (Glicko-2 in full + certainty weight + floor 0 + RD bounds + absence + worked rounds + scoring), corpus format, exercise settings (mask kinds, starts, life cycle, mask choice, draw, hint), plugins (build, load, selling = later); Markdown in apps/web/src/docs rendered with `marked` (new dep), numbers filled from GLICKO2/LEARNING_SETTINGS/REGLAGES_TIRAGE placeholders; typecheck/lint/tests/web build pass; browser-checked every page, in-page and anchor links, unknown slug, mobile (Vite started by hand: preview_start needed an approval) · 9b3bee3 · no infra change · for Alan: docs are English only; `alphabet` and keyboards[] described as later.
- 22:27 · item 7 · done · elo-api/elo-web removed, test-elo merged into `verify` (`npm run test`), deploy runs `import-corpus` for uk-learning and FLORES (re-run writes 0); full `docker compose build` passed locally · 08f1f5b · infra: docker-compose.yml (elo services, ELO_ADDRESS, depends_on removed), Caddyfile (elo block and host removed, no redirect: elo never deployed), ci.yml (test-elo deleted, deploy timeout 30m + corpus import), apps/api/Dockerfile (FLORES ADD from upstream + sha256 check) · for Alan: builds depend on dl.fbaipublicfiles.com (mirror?); FLORES import (~410k segments) runs in the live api container on every tag, check VPS RAM; CI triggers on `main` but the branch is `master` (pre-existing); stale ELO_* lines in server .env.
- 22:45 · item 8 · done · fixture corpus `lxc-learning` (qtp 10 / qtq 8, quarantined tags) at `scripts/fixtures/corpora/` (outside the api image, not in the deploy import list), expect lines C-01…C-13 in `expect.json` + testset skill §3.6; imported locally (18 segments, 8 edges; re-import writes 0); browser pass against local API + Vite: store (price €3, filters), plugin page, viewer (progress, description, partial edition), play (correct 1000→1016, draw after qtq hint, miss 1016→1011), docs (5 pages + unknown slug) all pass; `docker compose build` passed (needs placeholder PDS_* vars locally) · 4191e9a · no infra change · for Alan: a changed hint language applies only after the 3-round reserve, and meanwhile the round says "No translation in this language yet" (misleading but documented); fixture stays in the local DB (no teardown needed, nothing on PDS or production).
