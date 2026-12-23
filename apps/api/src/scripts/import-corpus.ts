// Import a corpus into the `leksis` database (ADR-0022 §6).
//
//   npm run corpus:import -- <corpus-dir> --uploader <handle|did> [--source <archive|dir>]
//                            [--dry-run] [--emit <dir>]
//
// <corpus-dir> holds a manifest.json. When the manifest names an `upstream` adapter
// (FLORES-200), --source points at the upstream archive or its extracted directory and the
// lines are read from there; otherwise they are the directory's own JSON-lines files.
// The whole corpus is validated before anything is written, and the uploader must be on
// the allow-list (CORPUS_UPLOADERS); what an allowed account uploads is certified.
// --dry-run validates and plans without connecting to the database; --emit writes the
// corpus out in the directory format (how an upstream corpus is inspected).
//
// Requires ARANGO_URL / ARANGO_DB / ARANGO_USER / ARANGO_PASSWORD, as db:init does.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { Database } from "arangojs";
import type { CorpusManifest } from "@leksis/types";
import { FLORES_TO_BCP47 } from "../corpus/flores-codes";
import { FLORES_ADAPTER, loadFlores } from "../corpus/flores";
import { loadCorpusDir, manifestErrors, validateCorpus, type LoadedCorpus } from "../corpus/format";
import { AddressHeld, keyIndex, planLanguage, writeCorpus } from "../corpus/import";
import { allowedBecause, parseAllowList, resolveUploader } from "../corpus/uploaders";

/** Hosts the importer writes to without --allow-remote: this machine, or the compose stack's internal service. */
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "arangodb"]);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    uploader: { type: "string" },
    source: { type: "string" },
    "dry-run": { type: "boolean", default: false },
    emit: { type: "string" },
    "allow-remote": { type: "boolean", default: false },
  },
});

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

const dir = positionals[0] ? resolve(positionals[0]) : fail("usage: import-corpus <corpus-dir> --uploader <handle|did> [--source …] [--dry-run] [--emit dir]");
if (!values.uploader) fail("--uploader <handle|did> is required: only allow-listed accounts may upload corpora");

// 1. Load.
const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf-8")) as CorpusManifest;
const merr = manifestErrors(manifest);
if (merr.length) fail(`manifest.json:\n  ${merr.join("\n  ")}`);
let corpus: LoadedCorpus;
const loadWarnings: string[] = [];
if (manifest.upstream) {
  if (manifest.upstream.adapter !== FLORES_ADAPTER) fail(`unknown adapter ${manifest.upstream.adapter}`);
  if (!values.source) fail(`--source required: the ${manifest.upstream.adapter} lines are read from ${manifest.upstream.url}`);
  const r = await loadFlores(manifest, resolve(values.source));
  corpus = r.corpus;
  loadWarnings.push(...r.warnings);
  const doubtful = Object.entries(FLORES_TO_BCP47).filter(([, v]) => v.doubtful);
  console.log(`FLORES codes mapped: ${Object.keys(FLORES_TO_BCP47).length}, of which ${doubtful.length} flagged doubtful`);
} else {
  const r = await loadCorpusDir(dir);
  if (!r.corpus || r.errors.length) fail(`cannot load ${dir}:\n  ${r.errors.slice(0, 30).join("\n  ")}`);
  corpus = r.corpus;
}

// 2. Validate the whole corpus before anything else.
const report = validateCorpus(corpus);
for (const w of [...loadWarnings, ...report.warnings].slice(0, 20)) console.warn(`warning: ${w}`);
if (report.errors.length) fail(`${report.errors.length} validation errors:\n  ${report.errors.slice(0, 30).join("\n  ")}`);
const lineCount = [...corpus.lines.values()].reduce((n, l) => n + l.length, 0);
console.log(`valid: ${manifest.id} v${manifest.version}, ${corpus.lines.size} languages, ${lineCount} segments, ${manifest.addresses} addresses`);

// 3. The uploader: resolved, verified, and on the allow-list — or nothing happens.
const identity = await resolveUploader(values.uploader!).catch((e: Error) => fail(`uploader: ${e.message}`));
const because = allowedBecause(identity, parseAllowList());
if (!because) fail(`uploader ${values.uploader} (${identity.did}, PDS ${identity.pds}) is not on the corpus allow-list`);
console.log(`uploader ${identity.handle ?? identity.did} (${identity.did}) allowed: ${because}; corpus certified`);

const ctx = { ownerDID: identity.did, certified: true, now: new Date().toISOString() };

if (values.emit) {
  const out = resolve(values.emit);
  await mkdir(out, { recursive: true });
  const { upstream: _upstream, ...plain } = manifest;
  void _upstream;
  await writeFile(join(out, "manifest.json"), JSON.stringify(plain, null, 2) + "\n");
  for (const [tag, lines] of corpus.lines) {
    await writeFile(join(out, manifest.files[tag]!), lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  }
  console.log(`emitted the directory format to ${out}`);
}

if (values["dry-run"]) {
  const idx = keyIndex(corpus);
  let edges = 0;
  for (const tag of corpus.lines.keys()) edges += planLanguage(corpus, tag, idx, ctx).edges.length;
  console.log(`dry run: would write 1 plugin, 1 corpus, ${corpus.lines.size} editions, ${lineCount} segments, ${edges} translations`);
  process.exit(0);
}

// 4. Write — to a local database only, unless told otherwise.
const url = process.env.ARANGO_URL ?? "http://127.0.0.1:8529";
const dbName = process.env.ARANGO_DB ?? "leksis";
const host = new URL(url).hostname;
if (!LOCAL_HOSTS.has(host) && !values["allow-remote"]) fail(`refusing to write to ${url}: not a local database (pass --allow-remote)`);
console.log(`writing to ${url}, database "${dbName}"`);
const db = new Database({
  url,
  databaseName: dbName,
  auth: { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" },
});
const result = await writeCorpus(db, corpus, ctx, (m) => console.log(m)).catch((e: Error) => (e instanceof AddressHeld ? fail(e.message) : Promise.reject(e)));
console.log(
  `done: ${result.segmentsCreated} segments created, ${result.segmentsArchived} archived; ` +
    `${result.edgesCreated} translations created, ${result.edgesArchived} archived; ${result.editions} editions written; ` +
    `${result.difficultiesChanged} starting difficulties changed, ${result.exercisesReseeded} exercises with unplayed gaps moved; ` +
    `${result.contributed} sentences written on by people kept`,
);
