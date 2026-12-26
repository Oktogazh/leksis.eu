#!/usr/bin/env node
// Build the interface corpus (apps/api/corpora/leksis-interface) from the web app's English
// strings (apps/web/src/i18n/locales/en.json). One address per i18n key, the key carried as the
// line's `label`; an address is never reused, so a key keeps its address across versions and a
// translation made against one version still lines up with the next:
//   - a key already in en.jsonl keeps its address (its text is updated);
//   - a new key gets the next free address;
//   - a removed key's address is left empty (the corpus's `addresses` never shrinks).
// Languages with more plural forms than English get theirs too: next to `minutes_one` and
// `minutes_other`, the addresses of `minutes_two`, `minutes_few`… hold the general English text and
// the tag `plural:two`, `plural:few`…, which spares them to the languages without that form.
// The other language files are translations. Each line keeps the hash of the English it was made
// from, so a changed English text makes it "to verify"; a removed key's line goes.
// The corpus is `purpose: "reference"`: listed in the store and translatable, never played.
//
// Usage: node scripts/build-interface-corpus.mjs           writes the corpus and, if anything
//                                                          changed, raises its version
//        node scripts/build-interface-corpus.mjs --check   writes nothing, fails when the corpus is
//                                                          not up to date (run by the api's tests)
//        node scripts/build-interface-corpus.mjs --texts fr texts.json
//                                                          also takes { "i18n.key": "text" }, new or
//                                                          read again, as French drafts to verify
// Then import it with npm run import-corpus -- corpora/leksis-interface …

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "apps/web/src/i18n/locales/en.json");
const dir = join(root, "apps/api/corpora/leksis-interface");
const out = join(dir, "en.jsonl");
const manifestPath = join(dir, "manifest.json");

/** Flatten nested i18n objects into dotted keys, in file order. */
function flatten(obj, prefix = "", acc = []) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") flatten(v, key, acc);
    else if (typeof v === "string") acc.push([key, v]);
  }
  return acc;
}

const parse = (path) =>
  existsSync(path) ? readFileSync(path, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)) : [];
const jsonl = (lines) => lines.map((l) => JSON.stringify(l) + "\n").join("");
const hash = (text) => createHash("sha256").update(text).digest("hex").slice(0, 10);

const strings = flatten(JSON.parse(readFileSync(source, "utf8")))
  // A corpus line is one trimmed line: collapse any inner line break into a space.
  .map(([k, v]) => [k, v.replace(/\s*\n\s*/g, " ").trim()])
  .filter(([, v]) => v.length > 0);
const byKey = new Map(strings);
const tags = new Map();
for (const [key] of [...strings]) {
  if (!key.endsWith("_one")) continue;
  const base = key.slice(0, -"_one".length);
  for (const form of ["zero", "two", "few", "many"]) {
    const extra = `${base}_${form}`;
    if (byKey.has(extra)) continue;
    tags.set(extra, [`plural:${form}`]);
    strings.push([extra, byKey.get(`${base}_other`) ?? byKey.get(base)]);
  }
}

const previous = new Map();
let maxAddress = 0;
for (const l of parse(out)) {
  previous.set(l.label, l.address);
  maxAddress = Math.max(maxAddress, l.address);
}
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
maxAddress = Math.max(maxAddress, manifest.addresses ?? 0);

const lines = strings.map(([label, text]) => {
  let address = previous.get(label);
  if (address === undefined) address = ++maxAddress;
  // To verify, as the translations are: nobody has judged it yet either.
  return { address, text, state: "to-verify", label, ...(tags.has(label) && { tags: tags.get(label) }) };
});
lines.sort((a, b) => a.address - b.address);

const english = new Map(lines.map((l) => [l.address, l]));
const addressOf = new Map(lines.map((l) => [l.label, l.address]));
const wanted = new Map([[out, jsonl(lines)]]);

const at = process.argv.indexOf("--texts");
const given = at < 0 ? null : { tag: process.argv[at + 1], texts: JSON.parse(readFileSync(process.argv[at + 2], "utf8")) };
if (given) manifest.files[given.tag] ??= `${given.tag}.jsonl`;
for (const [tag, file] of Object.entries(manifest.files)) {
  if (tag === "en") continue;
  const kept = new Map(parse(join(dir, file)).filter((l) => english.has(l.address)).map((l) => [l.address, l]));
  for (const [key, text] of tag === given?.tag ? Object.entries(given.texts) : []) {
    const address = addressOf.get(key);
    if (address === undefined) throw new Error(`${key}: no such text in en.json`);
    kept.set(address, { address, text, from: "en", sourceHash: hash(english.get(address).text), state: "to-verify" });
  }
  wanted.set(join(dir, file), jsonl([...kept.values()].sort((a, b) => a.address - b.address)));
}

manifest.addresses = maxAddress;
const json = (m) => JSON.stringify(m, null, 2) + "\n";
const stale = [...wanted].filter(([path, text]) => !existsSync(path) || readFileSync(path, "utf8") !== text);
const upToDate = !stale.length && readFileSync(manifestPath, "utf8") === json(manifest);

if (process.argv.includes("--check")) {
  if (!upToDate) {
    console.error(
      "The interface corpus does not match apps/web/src/i18n/locales/en.json. Run, from the repository root:\n" +
        "  node scripts/build-interface-corpus.mjs",
    );
    process.exit(1);
  }
} else if (upToDate) {
  console.log("The interface corpus is up to date.");
} else {
  const [major, minor] = manifest.version.split(".").map(Number);
  manifest.version = `${major}.${minor + 1}.0`;
  for (const [path, text] of stale) writeFileSync(path, text);
  writeFileSync(manifestPath, json(manifest));
  const added = lines.filter((l) => !previous.has(l.label)).length;
  console.log(`${lines.length} strings, ${added} new, ${maxAddress} addresses, version ${manifest.version} → ${dir}`);
}
