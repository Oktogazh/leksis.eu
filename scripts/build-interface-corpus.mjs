#!/usr/bin/env node
// Build the interface corpus (apps/api/corpora/leksis-interface) from the web app's English
// strings (apps/web/src/i18n/locales/en.json). One address per i18n key, the key carried as the
// line's `label`; an address is never reused, so a key keeps its address across versions and a
// translation made against one version still lines up with the next:
//   - a key already in en.jsonl keeps its address (its text is updated);
//   - a new key gets the next free address;
//   - a removed key's address is left empty (the corpus's `addresses` never shrinks).
// The corpus is `purpose: "reference"`: listed in the store and translatable, never played.
//
// Usage: node scripts/build-interface-corpus.mjs           writes the corpus and, if anything
//                                                          changed, raises its version
//        node scripts/build-interface-corpus.mjs --check   writes nothing, fails when the corpus is
//                                                          not up to date (run by the api's tests)
// Then import it with npm run import-corpus -- corpora/leksis-interface …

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

const strings = flatten(JSON.parse(readFileSync(source, "utf8")))
  // A corpus line is one trimmed line: collapse any inner line break into a space.
  .map(([k, v]) => [k, v.replace(/\s*\n\s*/g, " ").trim()])
  .filter(([, v]) => v.length > 0);

const previous = new Map();
let maxAddress = 0;
if (existsSync(out)) {
  for (const line of readFileSync(out, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const l = JSON.parse(line);
    previous.set(l.label, l.address);
    maxAddress = Math.max(maxAddress, l.address);
  }
}
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
maxAddress = Math.max(maxAddress, manifest.addresses ?? 0);

const lines = strings.map(([label, text]) => {
  let address = previous.get(label);
  if (address === undefined) address = ++maxAddress;
  return { address, text, label };
});
lines.sort((a, b) => a.address - b.address);

const text = lines.map((l) => JSON.stringify(l)).join("\n") + "\n";
manifest.addresses = maxAddress;
const upToDate =
  existsSync(out) && readFileSync(out, "utf8") === text && JSON.parse(readFileSync(manifestPath, "utf8")).addresses === maxAddress;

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
  writeFileSync(out, text);
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  const added = lines.filter((l) => !previous.has(l.label)).length;
  console.log(`${lines.length} strings, ${added} new, ${maxAddress} addresses, version ${manifest.version} → ${out}`);
}
