// The corpus directory format (manifest.json + one JSON-lines file per language) and its
// validator. Documented in apps/api/corpora/README.md; types in @leksis/types (corpus.ts).
//
// The validator is pure: it takes a loaded corpus and returns every problem it finds, so a
// directory is judged whole before a single document is written.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  ADDED_AFTER,
  CORPUS_FORMAT_VERSION,
  isLevelRange,
  LEVEL_RANGE_MAX,
  isValidLanguageTag,
  normalizeLanguageTag,
  type CorpusLine,
  type CorpusManifest,
} from "@leksis/types";

/** A corpus in memory: its manifest and, per language tag, its lines. */
export interface LoadedCorpus {
  manifest: CorpusManifest;
  lines: Map<string, CorpusLine[]>;
}

export interface ValidationReport {
  errors: string[];
  warnings: string[];
}

const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const isTag = (t: string) => isValidLanguageTag(t) && normalizeLanguageTag(t) === t;

/** Shape-check a parsed manifest. Returns errors; an empty list means it is a CorpusManifest. */
export function manifestErrors(m: unknown): string[] {
  const e: string[] = [];
  if (!isObj(m)) return ["manifest: not a JSON object"];
  if (m.format !== CORPUS_FORMAT_VERSION) e.push(`manifest.format: expected ${CORPUS_FORMAT_VERSION}`);
  if (typeof m.id !== "string" || !ID_RE.test(m.id)) e.push("manifest.id: lowercase letters, digits and hyphens");
  for (const k of ["title", "summary", "citation", "version"] as const) {
    if (!isStr(m[k])) e.push(`manifest.${k}: non-empty string required`);
  }
  if (m.licence !== undefined && !isStr(m.licence)) e.push("manifest.licence: an SPDX identifier, or left out");
  if (m.url !== undefined && !isStr(m.url)) e.push("manifest.url: string");
  if (m.purpose !== undefined && m.purpose !== "learning" && m.purpose !== "reference") e.push("manifest.purpose: learning or reference");
  if (m.priority !== undefined && !(Number.isInteger(m.priority) && (m.priority as number) >= 1)) e.push("manifest.priority: a whole number, 1 or more");
  if (typeof m.sourceLanguage !== "string" || !isTag(m.sourceLanguage)) {
    e.push("manifest.sourceLanguage: lowercase BCP 47 tag required");
  }
  const n = m.addresses;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1) e.push("manifest.addresses: positive integer");
  else if (n > ADDED_AFTER) e.push(`manifest.addresses: ${ADDED_AFTER} at most, those after it are for sentences added in the app`);
  if (m.description !== undefined) {
    const d = m.description;
    if (
      !Array.isArray(d) || d.length !== 2 || !d.every((x) => Number.isInteger(x)) ||
      d[0] < 1 || d[1] < d[0] || (typeof n === "number" && d[1] > n)
    ) {
      e.push("manifest.description: [first, last] addresses within 1..addresses");
    }
  }
  if (m.difficultyBands !== undefined) {
    const b = m.difficultyBands;
    if (!Array.isArray(b) || !b.every((x) => isObj(x) && isStr(x.label) && typeof x.from === "number" && typeof x.to === "number" && x.from <= x.to)) {
      e.push("manifest.difficultyBands: [{label, from, to}] with from ≤ to");
    }
  }
  if (m.levels !== undefined && !isLevelRange(m.levels)) e.push(`manifest.levels: {from, to}, whole numbers, from 0 to ${LEVEL_RANGE_MAX}, from < to`);
  const p = m.plugin;
  if (!isObj(p)) e.push("manifest.plugin: object required");
  else {
    if (typeof p.id !== "string" || !ID_RE.test(p.id)) e.push("manifest.plugin.id: lowercase letters, digits and hyphens");
    if (!isStr(p.title)) e.push("manifest.plugin.title: non-empty string required");
    if (!isStr(p.summary)) e.push("manifest.plugin.summary: non-empty string required");
    if (p.visibility !== "public" && p.visibility !== "private") e.push("manifest.plugin.visibility: public or private");
    if (p.price !== null && !(typeof p.price === "number" && p.price >= 0)) e.push("manifest.plugin.price: null or a number ≥ 0");
  }
  const f = m.files;
  if (!isObj(f) || Object.keys(f).length === 0) e.push("manifest.files: at least one language file");
  else {
    for (const [tag, file] of Object.entries(f)) {
      if (!isTag(tag)) e.push(`manifest.files: "${tag}" is not a lowercase BCP 47 tag`);
      if (typeof file !== "string" || !/^[A-Za-z0-9._-]+\.jsonl$/.test(file)) {
        e.push(`manifest.files.${tag}: a .jsonl file name in the directory`);
      }
    }
    if (typeof m.sourceLanguage === "string" && !(m.sourceLanguage in f)) {
      e.push("manifest.sourceLanguage: must have a file");
    }
  }
  if (m.upstream !== undefined) {
    const u = m.upstream;
    if (!isObj(u) || !isStr(u.adapter) || !isStr(u.url) || (u.sha256 !== undefined && !/^[0-9a-f]{64}$/.test(String(u.sha256)))) {
      e.push("manifest.upstream: {adapter, url, sha256?}");
    }
  }
  return e;
}

/** Shape-check one parsed line. */
export function lineErrors(l: unknown, addresses: number): string[] {
  if (!isObj(l)) return ["not a JSON object"];
  const e: string[] = [];
  if (typeof l.address !== "number" || !Number.isInteger(l.address) || l.address < 1 || l.address > addresses) {
    e.push(`address: integer in 1..${addresses}`);
  }
  if (typeof l.text !== "string" || l.text.trim() === "") e.push("text: non-empty string");
  else if (l.text !== l.text.trim()) e.push("text: leading or trailing whitespace");
  else if (/[\n\r]/.test(l.text)) e.push("text: one line");
  if (l.from !== undefined && (typeof l.from !== "string" || !isTag(l.from))) e.push("from: lowercase BCP 47 tag");
  if (l.sourceHash !== undefined && !/^[0-9a-f]{10}$/.test(String(l.sourceHash))) e.push("sourceHash: 10 hexadecimal digits");
  if (l.state !== undefined && l.state !== "translated" && l.state !== "to-verify") e.push("state: translated or to-verify");
  if (l.label !== undefined && typeof l.label !== "string") e.push("label: string");
  if (l.difficulty !== undefined && typeof l.difficulty !== "number") e.push("difficulty: number");
  if (l.tags !== undefined && !(Array.isArray(l.tags) && l.tags.every((t) => typeof t === "string"))) e.push("tags: string[]");
  return e;
}

/**
 * Validate a whole loaded corpus: per-line shape, unique addresses, `from` pointing at a
 * language of the corpus that has that address, the source language carrying no `from`.
 * Missing addresses are a warning, not an error: a corpus may be partially translated.
 */
export function validateCorpus(c: LoadedCorpus): ValidationReport {
  const errors = manifestErrors(c.manifest);
  const warnings: string[] = [];
  if (errors.length) return { errors, warnings };
  const m = c.manifest;
  const tags = Object.keys(m.files);
  const present = new Map<string, Set<number>>();
  for (const tag of tags) {
    const lines = c.lines.get(tag);
    if (!lines) {
      errors.push(`${tag}: no lines loaded`);
      continue;
    }
    const seen = new Set<number>();
    lines.forEach((l, i) => {
      for (const err of lineErrors(l, m.addresses)) errors.push(`${tag}:${i + 1}: ${err}`);
      if (seen.has(l.address)) errors.push(`${tag}:${i + 1}: address ${l.address} repeated`);
      seen.add(l.address);
    });
    present.set(tag, seen);
  }
  for (const tag of c.lines.keys()) if (!(tag in m.files)) errors.push(`${tag}: lines for a language the manifest does not list`);
  for (const tag of tags) {
    const lines = c.lines.get(tag) ?? [];
    lines.forEach((l, i) => {
      if (tag === m.sourceLanguage) {
        if (l.from !== undefined) errors.push(`${tag}:${i + 1}: the source language carries no "from"`);
        if (l.sourceHash !== undefined) errors.push(`${tag}:${i + 1}: the source language carries no "sourceHash"`);
        return;
      }
      if (l.from === undefined) errors.push(`${tag}:${i + 1}: "from" required outside the source language`);
      else if (l.from === tag) errors.push(`${tag}:${i + 1}: "from" is its own language`);
      else if (!present.get(l.from)?.has(l.address)) {
        errors.push(`${tag}:${i + 1}: "from" ${l.from} has no segment at address ${l.address}`);
      }
    });
    const n = present.get(tag)?.size ?? 0;
    if (n < m.addresses) warnings.push(`${tag}: ${n} of ${m.addresses} addresses (partial edition)`);
  }
  return { errors, warnings };
}

/** Parse a JSON-lines text into lines; a line that is not JSON is reported, not thrown. */
export function parseJsonl(text: string, name: string): { lines: CorpusLine[]; errors: string[] } {
  const lines: CorpusLine[] = [];
  const errors: string[] = [];
  text.split("\n").forEach((raw, i) => {
    if (raw.trim() === "") return;
    try {
      lines.push(JSON.parse(raw) as CorpusLine);
    } catch {
      errors.push(`${name}:${i + 1}: not valid JSON`);
    }
  });
  return { lines, errors };
}

/** Load a corpus directory, as `loadCorpus` does. */
export const loadCorpusDir = (dir: string) => loadCorpus((name) => readFile(join(dir, name), "utf-8"));

/**
 * Load a corpus from its files, each read by its name. Returns the corpus and the errors met while reading it (an
 * unreadable manifest or file, a malformed line); validation proper is `validateCorpus`.
 */
export async function loadCorpus(read: (name: string) => Promise<string>): Promise<{ corpus: LoadedCorpus | null; errors: string[] }> {
  let manifest: unknown;
  try {
    manifest = JSON.parse(await read("manifest.json"));
  } catch (err) {
    return { corpus: null, errors: [`manifest.json: ${(err as Error).message}`] };
  }
  const merr = manifestErrors(manifest);
  if (merr.length) return { corpus: null, errors: merr };
  const m = manifest as CorpusManifest;
  if (m.upstream) {
    return { corpus: null, errors: [`manifest.json: lines come from upstream (${m.upstream.adapter}); use that adapter`] };
  }
  const lines = new Map<string, CorpusLine[]>();
  const errors: string[] = [];
  for (const [tag, file] of Object.entries(m.files)) {
    let text: string;
    try {
      text = await read(file);
    } catch (err) {
      errors.push(`${file}: ${(err as Error).message}`);
      continue;
    }
    const r = parseJsonl(text, file);
    errors.push(...r.errors);
    lines.set(tag, r.lines);
  }
  return { corpus: { manifest: m, lines }, errors };
}
