#!/usr/bin/env node
// Write the names of languages the web app shows, one table per interface language that has one:
// apps/web/src/lib/language-names-en.ts and -fr.ts. Browsers know few small languages, and not the
// same ones: the app reads these tables instead, so a language has one name everywhere.
//
// The languages are those of apps/web/src/lib/language-list.ts, and the other tags FLORES-200 uses.
// The names are Unicode CLDR's, read from Node's Intl.DisplayNames (Unicode License v3, whose notice
// goes with the app: apps/web/public/unicode-license.txt). CLDR has none for a few: named by hand below.
//
// Usage: node scripts/build-language-names.mjs   (a Node with full ICU, as every official build)

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const lib = join(root, "apps/web/src/lib");
const LOCALES = ["en", "fr"];

/** Not in CLDR. The French is to verify. */
const BY_HAND = {
  acm: ["Mesopotamian Arabic", "arabe mésopotamien"],
  acq: ["Taʽizzi-Adeni Arabic", "arabe de Taëz et d’Aden"],
  apc: ["Levantine Arabic", "arabe levantin"],
  "apc-jo": ["Levantine Arabic (Jordan)", "arabe levantin (Jordanie)"],
  azb: ["South Azerbaijani", "azerbaïdjanais du Sud"],
  cjk: ["Chokwe", "tchokwé"],
  fuv: ["Nigerian Fulfulde", "peul du Nigeria"],
  hne: ["Chhattisgarhi", "chhattisgarhi"],
  kbp: ["Kabiyè", "kabiyè"],
  quy: ["Ayacucho Quechua", "quechua d’Ayacucho"],
  taq: ["Tamasheq", "tamasheq"],
  "taq-tfng": ["Tamasheq (Tifinagh)", "tamasheq (tifinagh)"],
};

const listed = /`([^`]*)`/.exec(readFileSync(join(lib, "language-list.ts"), "utf8"))[1].split(",").map((e) => e.split(":")[0].trim());
const flores = [...readFileSync(join(root, "apps/api/src/corpus/flores-codes.ts"), "utf8").matchAll(/"([a-z]{2,3}(?:-[a-z0-9]+)*)"/g)].map((m) => m[1]);
const tags = [...new Set([...listed, ...flores])].sort();

for (const [i, locale] of LOCALES.entries()) {
  const names = new Intl.DisplayNames([locale], { type: "language", fallback: "none" });
  const entries = tags.flatMap((tag) => {
    const name = BY_HAND[tag]?.[i] ?? names.of(tag);
    if (!name) {
      if (locale === "en") throw new Error(`${tag}: no English name, add it to BY_HAND`);
      return []; // The app then shows the English one.
    }
    if (/[|:`\\]/.test(name)) throw new Error(`${tag}: ${name} holds a separator`);
    return [`${tag}:${name}`];
  });
  const lines = [""];
  for (const e of entries) {
    if (lines.at(-1).length + e.length > 150) lines.push("");
    lines[lines.length - 1] += `${e}|`;
  }
  writeFileSync(
    join(lib, `language-names-${locale}.ts`),
    `// Languages named in "${locale}". Written by scripts/build-language-names.mjs: change that, not this file.\n` +
      `// Unicode CLDR ${process.versions.cldr}, Unicode License v3 (public/unicode-license.txt).\n` +
      `export default \`\n${lines.join("\n")}\`;\n`,
  );
  console.log(`${locale}: ${entries.length} of ${tags.length} languages`);
}
