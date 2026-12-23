#!/usr/bin/env node
// Whether the translations of the docs (apps/web/src/docs/<language>/) follow their English pages.
// `source.json`, beside each translation, holds the hash of every part of the English it was made from,
// so that a change tells which parts to translate again. A part is a heading and what follows it.
//
// Usage: node scripts/docs-translations.mjs                    lists the parts that changed, and fails if
//                                                              there are any (run by the web tests)
//        node scripts/docs-translations.mjs --done fr rating   once docs/fr/rating.md says the same as
//                                                              the English again; without a page, all

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const docs = fileURLToPath(new URL("../apps/web/src/docs/", import.meta.url));
const pagesIn = (dir) => readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)).sort();

/** Heading → hash of the part it opens. */
export function partsOf(markdown) {
  const parts = {};
  let heading = "";
  let code = false;
  const texts = new Map();
  for (const line of markdown.split("\n")) {
    if (line.startsWith("```")) code = !code;
    if (!code && /^#{1,6} /.test(line)) {
      heading = line;
      while (texts.has(heading)) heading += " (again)";
    }
    texts.set(heading, `${texts.get(heading) ?? ""}${line}\n`);
  }
  for (const [name, text] of texts) parts[name] = createHash("sha256").update(text.trim()).digest("hex").slice(0, 10);
  return parts;
}

/** What differs between the English a translation was made from and today's: one line each. */
export function changedParts(before = {}, now) {
  const out = [];
  for (const name of Object.keys(now)) if (before[name] !== now[name]) out.push(`${name in before ? "changed" : "new"}: ${name}`);
  for (const name of Object.keys(before)) if (!(name in now)) out.push(`removed: ${name}`);
  if (!out.length && Object.keys(before).join("\n") !== Object.keys(now).join("\n")) out.push("the parts are in another order");
  return out;
}

const read = (path) => readFileSync(path, "utf8");
const english = () => Object.fromEntries(pagesIn(docs).map((slug) => [slug, partsOf(read(join(docs, `${slug}.md`)))]));
export const translations = () => readdirSync(docs, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const sourceOf = (language) => {
  const path = join(docs, language, "source.json");
  return existsSync(path) ? JSON.parse(read(path)) : { state: "to-verify", pages: {} };
};

/** Every page whose translation is missing or behind: `fr/rating.md`, and why. */
export function behind() {
  const now = english();
  return translations().flatMap((language) => {
    const { pages } = sourceOf(language);
    const there = pagesIn(join(docs, language));
    return [
      ...Object.keys(now).flatMap((slug) => {
        const why = there.includes(slug) ? changedParts(pages[slug], now[slug]) : ["no translation"];
        return why.length ? [{ page: `${language}/${slug}.md`, why }] : [];
      }),
      ...there.filter((slug) => !now[slug]).map((slug) => ({ page: `${language}/${slug}.md`, why: ["no English page"] })),
    ];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf("--done");
  if (at > 0) {
    const [language, only] = process.argv.slice(at + 1);
    if (!language || !translations().includes(language)) throw new Error(`no docs in ${language}`);
    const now = english();
    if (only && !now[only]) throw new Error(`no page ${only}`);
    const source = sourceOf(language);
    const slugs = pagesIn(join(docs, language));
    source.pages = Object.fromEntries(slugs.filter((s) => now[s]).map((s) => [s, !only || s === only ? now[s] : (source.pages[s] ?? {})]));
    writeFileSync(join(docs, language, "source.json"), `${JSON.stringify(source, null, 2)}\n`);
  }
  const late = behind();
  for (const { page, why } of late) console.error(`${page}\n  ${why.join("\n  ")}`);
  if (late.length) {
    console.error("\nCorrect these translations in apps/web/src/docs/, then: node scripts/docs-translations.mjs --done <language> <page>");
    process.exit(1);
  }
  console.log("The translations of the docs follow the English.");
}
