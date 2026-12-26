#!/usr/bin/env node
// Publish a corpus from a directory, for a bot (ADR-0050): the files, checks and writing of "Add a plugin" in Teach.
//
//   node --env-file=bot.env scripts/push-corpus.mjs <directory>           checks, writes nothing
//   node --env-file=bot.env scripts/push-corpus.mjs <directory> --write   then writes
//   … --only br,cy                                                         only these languages, added to a corpus that is there
//
// bot.env, never committed:
//   LEKSIS_PDS           the server of the bot's account (default https://bsky.social)
//   LEKSIS_HANDLE        its handle
//   LEKSIS_APP_PASSWORD  an app password of it
//   LEKSIS_API           default https://leksis.eu/api
// The account owns the plugin, or its owner chose it on the plugin's page.
//
// The languages of manifest.json go first, in one call. Every other <tag>.jsonl of the directory is then added to the corpus,
// a few at a time: a corpus of many languages is larger than one call may be.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { AtpAgent } from "@atproto/api";

/** One call, under the 10 MB the server takes: quotes in the lines are escaped on the way. */
const CALL_BYTES = 8 * 1024 * 1024;
/** And few enough languages for an answer to come in time. */
const CALL_LANGUAGES = 10;

const { values, positionals } = parseArgs({ allowPositionals: true, options: { write: { type: "boolean", default: false }, only: { type: "string" } } });
const dir = positionals[0];
const { LEKSIS_PDS = "https://bsky.social", LEKSIS_HANDLE, LEKSIS_APP_PASSWORD, LEKSIS_API = "https://leksis.eu/api" } = process.env;
const stop = (why) => {
  console.error(why);
  process.exit(1);
};
if (!dir) stop("Name the directory of the corpus.");
if (!LEKSIS_HANDLE || !LEKSIS_APP_PASSWORD) stop("Set LEKSIS_HANDLE and LEKSIS_APP_PASSWORD, for instance with --env-file.");

const read = (name) => readFileSync(join(dir, name), "utf8");
const manifest = JSON.parse(read("manifest.json"));
const listed = new Set(Object.values(manifest.files));
const only = values.only?.split(",").map((l) => `${l.trim()}.jsonl`);
const others = readdirSync(dir).filter((f) => f.endsWith(".jsonl") && (only ? only.includes(f) : !listed.has(f))).sort();
const missing = only?.filter((f) => !others.includes(f)) ?? [];
if (missing.length) stop(`Not in the directory: ${missing.join(", ")}`);

const agent = new AtpAgent({ service: LEKSIS_PDS });
await agent.login({ identifier: LEKSIS_HANDLE, password: LEKSIS_APP_PASSWORD });

async function call(method, path, files, check) {
  // Each word serves once.
  const { data } = await agent.com.atproto.server.getServiceAuth({ aud: "did:web:leksis.eu", lxm: method });
  const r = await fetch(`${LEKSIS_API}${path}`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${data.token}` }, body: JSON.stringify({ files, check }),
  });
  const answer = await r.json().catch(() => ({}));
  if (!r.ok) stop(`${path}: ${r.status} ${answer.error ?? ""}`);
  if (answer.errors.length) stop(answer.errors.join("\n"));
  return answer;
}

/** Files of a call, as many as fit. */
const batches = [];
let size = 0;
for (const name of others) {
  const text = read(name);
  const bytes = Buffer.byteLength(JSON.stringify(text));
  if (!batches.length || size + bytes > CALL_BYTES || Object.keys(batches.at(-1)).length === CALL_LANGUAGES) {
    batches.push({});
    size = 0;
  }
  batches.at(-1)[name] = text;
  size += bytes;
}

const own = Object.fromEntries(["manifest.json", ...listed].map((f) => [f, read(f)]));
if (!only) {
  const { corpus, warnings, replaces } = await call("eu.leksis.corpus.importCorpus", "/corpora/import", own, true);
  console.log(`${corpus.key} ${corpus.version}, ${replaces ? "in place of the one there" : "new"}: ${corpus.sentences} sentences, ${corpus.languages.length} languages`);
  for (const w of warnings) console.log(`  ${w}`);
  if (values.write) {
    await call("eu.leksis.corpus.importCorpus", "/corpora/import", own, false);
    console.log("  written");
  }
}
// Translations are checked against the corpus as it is there: before a --write there is none, or an older one.
if (!values.write && !only && others.length) console.log(`${others.length} more languages would follow. They are checked once the corpus is written, or now with --only.`);
else for (const files of batches) {
  const path = `/corpora/${manifest.id}/files`;
  const { languages } = await call("eu.leksis.corpus.importTranslations", path, files, !values.write);
  for (const l of languages) console.log(`${l.language}: ${l.added} added, ${l.changed} changed, ${l.same} the same${values.write ? ", written" : ""}`);
}
