// Tests for the corpus format, the FLORES mapping and adapter, the import plan and the
// uploader allow-list. Pure: no database (the importer's writes are verified by running it
// against a local ArangoDB, see apps/api/corpora/README.md).
//   npm test -w @leksis/api

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { interfaceTextProblem, isValidLanguageTag, neededIn, type CorpusLine, type CorpusManifest } from "@leksis/types";
import { FLORES_TO_BCP47, floresToBcp47 } from "./flores-codes";
import { FLORES_DEV, FLORES_DEVTEST, loadFlores } from "./flores";
import { loadCorpusDir, manifestErrors, validateCorpus, type LoadedCorpus } from "./format";
import { keyIndex, planCorpus, planLanguage } from "./import";
import { segmentKey, textHash } from "./keys";
import { interfaceLanguages } from "./interface";
import { allowedBecause, parseAllowList, resolveUploader, type UploaderIdentity } from "./uploaders";

const corpora = join(dirname(fileURLToPath(import.meta.url)), "../../corpora");
const ctx = { ownerDID: "did:plc:test", certified: true, now: "2026-12-20T00:00:00.000Z" };

function tiny(lines: Record<string, CorpusLine[]>, over: Partial<CorpusManifest> = {}): LoadedCorpus {
  const manifest: CorpusManifest = {
    format: 1,
    id: "tiny",
    title: "Tiny",
    summary: "A test corpus.",
    licence: "CC0-1.0",
    citation: "Test.",
    version: "1.0.0",
    sourceLanguage: "en",
    addresses: 3,
    plugin: { id: "tiny", title: "Tiny", summary: "Test.", visibility: "public", price: null },
    files: Object.fromEntries(Object.keys(lines).map((t) => [t, `${t}.jsonl`])),
    ...over,
  };
  return { manifest, lines: new Map(Object.entries(lines)) };
}

const en: CorpusLine[] = [
  { address: 1, text: "One." },
  { address: 2, text: "Two." },
  { address: 3, text: "Three." },
];
const br: CorpusLine[] = [
  { address: 1, text: "Unan.", from: "en" },
  { address: 3, text: "Tri.", from: "en", state: "to-verify" },
];

test("a corpus may have no licence, but not an empty one", () => {
  const bare: CorpusManifest = { ...tiny({ en }).manifest };
  delete bare.licence;
  assert.deepEqual(manifestErrors(bare), []);
  assert.equal(planCorpus({ manifest: bare, lines: new Map([["en", en]]) }, ctx).corpus.licence, null);
  assert.match(manifestErrors({ ...bare, licence: "" }).join(), /licence/);
  assert.match(manifestErrors({ ...bare, licence: null }).join(), /licence/);
});

test("FLORES table: 204 codes, unique valid lowercase tags", () => {
  const entries = Object.entries(FLORES_TO_BCP47);
  assert.equal(entries.length, 204);
  const tags = entries.map(([, v]) => v.tag);
  assert.equal(new Set(tags).size, 204, "two FLORES codes map to one tag");
  for (const [code, { tag, doubtful, note }] of entries) {
    assert.match(code, /^[a-z]{3}_[A-Z][a-z]{3}$/);
    assert.ok(isValidLanguageTag(tag) && tag === tag.toLowerCase(), `${code} → ${tag}`);
    if (doubtful) assert.ok(note, `${code} is doubtful without a note`);
  }
  assert.equal(floresToBcp47("ukr_Cyrl"), "uk");
  assert.throws(() => floresToBcp47("xxx_Latn"));
});

test("FLORES manifest lists exactly the mapped tags", async () => {
  const m = JSON.parse(await readFile(join(corpora, "flores200/manifest.json"), "utf-8")) as CorpusManifest;
  assert.deepEqual(Object.keys(m.files).sort(), Object.values(FLORES_TO_BCP47).map((v) => v.tag).sort());
  assert.equal(m.addresses, FLORES_DEV + FLORES_DEVTEST);
  assert.equal(m.upstream?.adapter, "flores200");
});

test("FLORES adapter merges dev and devtest into 2,009 addresses", async () => {
  const root = await mkdtemp(join(tmpdir(), "leksis-flores-test-"));
  await mkdir(join(root, "dev"));
  await mkdir(join(root, "devtest"));
  for (const code of Object.keys(FLORES_TO_BCP47)) {
    const dev = Array.from({ length: FLORES_DEV }, (_, i) => `${code} dev ${i + 1} `);
    const devtest = Array.from({ length: FLORES_DEVTEST }, (_, i) => `${code} devtest ${i + 1}`);
    await writeFile(join(root, "dev", `${code}.dev`), dev.join("\n") + "\n");
    await writeFile(join(root, "devtest", `${code}.devtest`), devtest.join("\n") + "\n");
  }
  const m = JSON.parse(await readFile(join(corpora, "flores200/manifest.json"), "utf-8")) as CorpusManifest;
  const { corpus } = await loadFlores({ ...m, upstream: { adapter: "flores200", url: "x" } }, root);
  const uk = corpus.lines.get("uk")!;
  assert.equal(uk.length, 2009);
  assert.deepEqual(uk[0], { address: 1, text: "ukr_Cyrl dev 1", from: "en", label: "dev 1" });
  assert.deepEqual(uk[997], { address: 998, text: "ukr_Cyrl devtest 1", from: "en", label: "devtest 1" });
  assert.equal(corpus.lines.get("en")![0]!.from, undefined);
  const report = validateCorpus(corpus);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.warnings, []);
  await rm(root, { recursive: true, force: true });
});

test("the Ukrainian learning corpus is a valid directory", async () => {
  const { corpus, errors } = await loadCorpusDir(join(corpora, "uk-learning"));
  assert.deepEqual(errors, []);
  assert.ok(corpus);
  const report = validateCorpus(corpus);
  assert.deepEqual(report.errors, []);
  assert.equal(corpus.lines.get("uk")!.length, 162);
  assert.equal(corpus.lines.get("fr")!.length, 162);
  for (const l of corpus.lines.get("uk")!) assert.doesNotMatch(l.text, /[[\]]/);
});

test("the interface corpus is a valid reference corpus, one labelled line per address", async () => {
  const { corpus, errors } = await loadCorpusDir(join(corpora, "leksis-interface"));
  assert.deepEqual(errors, []);
  assert.ok(corpus);
  assert.deepEqual(validateCorpus(corpus).errors, []);
  assert.equal(corpus.manifest.purpose, "reference");
  const labels = corpus.lines.get("en")!.map((l) => l.label);
  assert.equal(new Set(labels).size, labels.length, "one address per i18n key");
});

test("the interface corpus holds the app's present English texts", () => {
  const script = fileURLToPath(new URL("../../../../scripts/build-interface-corpus.mjs", import.meta.url));
  const run = spawnSync(process.execPath, [script, "--check"], { encoding: "utf-8" });
  assert.equal(run.status, 0, run.stderr);
});

test("every interface text is in French, made from the present English, with its placeholders", async () => {
  const { corpus } = await loadCorpusDir(join(corpora, "leksis-interface"));
  const english = corpus!.lines.get("en")!;
  const source = Object.fromEntries(english.filter((l) => !l.tags).map((l) => [l.label!, l.text]));
  const french = new Map(corpus!.lines.get("fr")!.map((l) => [l.address, l]));
  const problems: string[] = [];
  for (const { address, label, text, tags } of english) {
    const line = french.get(address);
    if (!line) {
      if (neededIn("fr", tags)) problems.push(`${label}: no French text`);
      continue;
    }
    if (line.sourceHash !== textHash(text)) problems.push(`${label}: the English changed since: ${text}`);
    const marks = interfaceTextProblem(source, label!, line.text, "fr");
    if (marks) problems.push(`${label}: missing ${marks.missing.join(" ") || "nothing"}, unknown ${marks.unknown.join(" ") || "nothing"}`);
    // Typography: see GLOSSARY.fr.md.
    if (/'|"| [:;!?%»€]|« /.test(line.text)) problems.push(`${label}: an apostrophe, a quote or a space is not the French one`);
  }
  assert.deepEqual(problems, [], "see The interface corpus in apps/api/corpora/README.md");
});

test("validator accepts a partial edition with a warning", () => {
  const r = validateCorpus(tiny({ en, br }));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, ["br: 2 of 3 addresses (partial edition)"]);
});

test("validator rejects broken lines", () => {
  const cases: [Record<string, CorpusLine[]>, RegExp][] = [
    [{ en: [...en, { address: 2, text: "Again." }] }, /address 2 repeated/],
    [{ en: [{ address: 4, text: "Four." }] }, /address: integer in 1\.\.3/],
    [{ en: [{ address: 1, text: " padded" }] }, /whitespace/],
    [{ en: [{ address: 1, text: "" }] }, /text: non-empty/],
    [{ en: [{ address: 1, text: "One.", from: "br" }] }, /source language carries no "from"/],
    [{ en, br: [{ address: 1, text: "Unan." }] }, /"from" required/],
    [{ en: en.slice(0, 1), br: [{ address: 2, text: "Daou.", from: "en" }] }, /has no segment at address 2/],
    [{ en, br: [{ address: 1, text: "Unan.", from: "EN" }] }, /from: lowercase BCP 47/],
  ];
  for (const [lines, re] of cases) {
    const r = validateCorpus(tiny(lines));
    assert.ok(r.errors.some((e) => re.test(e)), `${re} not in ${JSON.stringify(r.errors)}`);
  }
  assert.ok(validateCorpus(tiny({ en }, { sourceLanguage: "fr" })).errors.some((e) => /sourceLanguage: must have a file/.test(e)));
  assert.ok(validateCorpus(tiny({ en }, { id: "Bad Id" })).errors.some((e) => /manifest\.id/.test(e)));
});

test("import plan: content-addressed segments, edges into translations, edition counts", () => {
  const c = tiny({ en, br });
  const idx = keyIndex(c);
  const plan = planLanguage(c, "br", idx, ctx);
  assert.equal(plan.segments.length, 2);
  assert.equal(plan.segments[0]!._key, segmentKey("tiny", "br", 1, "Unan."));
  assert.equal(segmentKey("tiny", "br", 1, "Unan."), segmentKey("tiny", "br", 1, "Unan."));
  assert.notEqual(segmentKey("tiny", "br", 1, "Unan."), segmentKey("tiny", "br", 1, "Unan!"));
  assert.equal(plan.edges.length, 2);
  assert.equal(plan.edges[0]!._from, `segments/${segmentKey("tiny", "en", 1, "One.")}`);
  assert.equal(plan.edges[0]!._to, `segments/${plan.segments[0]!._key}`);
  assert.deepEqual(plan.edition.counts, { translated: 1, toVerify: 1, toTranslate: 1 });
  assert.equal(plan.edition.completion, 33.3);
  assert.equal(plan.edition._key, "tiny:br");
  assert.equal(planLanguage(c, "en", idx, ctx).edges.length, 0);
  const { plugin, corpus } = planCorpus(c, ctx);
  assert.equal(plugin.certified, true);
  assert.deepEqual(corpus.languages, ["br", "en"]);
});

test("a translation of a source text that changed is to verify, and not linked to the new text", () => {
  const line = { address: 1, text: "Unan.", from: "en", sourceHash: textHash("One.") };
  const before = tiny({ en, br: [line] });
  assert.equal(planLanguage(before, "br", keyIndex(before), ctx).edges.length, 1);
  assert.deepEqual(planLanguage(before, "br", keyIndex(before), ctx).edition.counts, { translated: 1, toVerify: 0, toTranslate: 2 });
  const after = tiny({ en: [{ address: 1, text: "Number one." }, ...en.slice(1)], br: [line] });
  const plan = planLanguage(after, "br", keyIndex(after), ctx);
  assert.equal(plan.edges.length, 0);
  assert.equal(plan.edition.rows["1"]!.state, "to-verify");
  assert.equal(plan.edition.rows["1"]!.outdated, true);
  assert.deepEqual(plan.edition.counts, { translated: 0, toVerify: 1, toTranslate: 2 });
});

test("completion counts the plural forms a language has, and not the addresses given up", () => {
  const forms = [
    { address: 1, text: "{{count}} day" },
    { address: 2, text: "{{count}} days" },
    { address: 3, text: "{{count}} days", tags: ["plural:few"] },
  ];
  const c = tiny({ en: forms, fr: [], br: [] }, { addresses: 9 });
  const plan = (tag: string) => planLanguage(c, tag, keyIndex(c), ctx).edition;
  assert.deepEqual(plan("en").counts, { translated: 2, toVerify: 0, toTranslate: 0 });
  assert.equal(plan("en").completion, 100);
  assert.equal(plan("fr").counts.toTranslate, 2);
  assert.equal(plan("br").counts.toTranslate, 3);
  const counts = (translated: number, toVerify: number, toTranslate: number) => ({ translated, toVerify, toTranslate });
  assert.deepEqual(
    interfaceLanguages([
      { language: "en", counts: counts(2, 0, 0) },
      { language: "br", counts: counts(0, 0, 3) },
      { language: "cy", counts: counts(1, 0, 2) },
      { language: "fr", counts: counts(0, 999, 1) },
    ]),
    [{ tag: "en", completion: 100 }, { tag: "fr", completion: 99 }, { tag: "cy", completion: 33 }],
  );
});

test("allow-list: handle, DID and PDS entries; everything else refused", async () => {
  const list = parseAllowList("alankersaudy.bsky.social, pds:https://pds.leksis.eu/, did:plc:abc");
  const allowed = (id: UploaderIdentity) => allowedBecause(id, list, async (origin) => origin === "https://pds.leksis.eu");
  assert.ok(await allowed({ did: "did:plc:x", handle: "alankersaudy.bsky.social", pds: "https://bsky.network" }));
  assert.ok(await allowed({ did: "did:plc:y", handle: "testaccount.leksis.eu", pds: "https://pds.leksis.eu" }));
  assert.ok(await allowed({ did: "did:plc:abc", handle: null, pds: null }));
  assert.equal(await allowed({ did: "did:plc:z", handle: "someone.bsky.social", pds: "https://morel.us-east.host.bsky.network" }), null);
  assert.equal(await allowed({ did: "did:plc:z", handle: "evil.pds.leksis.eu.example", pds: "https://pds.leksis.eu.example" }), null);
  // The default allows Alan and Leksis's PDS, nothing else.
  const def = parseAllowList(undefined);
  assert.deepEqual([...def.handles], ["alankersaudy.bsky.social"]);
  assert.deepEqual([...def.pdsOrigins], ["https://pds.leksis.eu"]);
});

test("uploader resolution reads the PDS from the DID document and fails closed on a foreign handle", async () => {
  const doc = {
    alsoKnownAs: ["at://someone.invalid"],
    service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: "https://pds.leksis.eu" }],
  };
  const fakeFetch = (async (url: string) => {
    if (url === "https://plc.directory/did:plc:abc") return new Response(JSON.stringify(doc));
    if (url === "https://someone.invalid/.well-known/atproto-did") return new Response("did:plc:abc");
    if (url === "https://other.invalid/.well-known/atproto-did") return new Response("did:plc:abc");
    return new Response("", { status: 404 });
  }) as typeof fetch;
  assert.deepEqual(await resolveUploader("did:plc:abc", fakeFetch), { did: "did:plc:abc", handle: "someone.invalid", pds: "https://pds.leksis.eu" });
  await assert.rejects(resolveUploader("other.invalid", fakeFetch), /not claimed/);
  await assert.rejects(resolveUploader("nobody.invalid", fakeFetch), /cannot resolve/);
});
