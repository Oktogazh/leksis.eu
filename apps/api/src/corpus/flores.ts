// FLORES-200 adapter (ADR-0022 §7): reads the upstream archive (or its extracted directory)
// at import time and turns it into a LoadedCorpus in the Leksis format. The repository
// keeps only the manifest (apps/api/corpora/flores200/manifest.json) and the code table
// (flores-codes.ts); the sentences are never committed.
//
// dev (997 lines) and devtest (1,012 lines) are merged into one corpus of 2,009 addresses:
// dev line i is address i, devtest line i is address 997 + i. Every language was
// translated from English, so every non-English line carries `from: "en"`.

import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import type { CorpusLine, CorpusManifest } from "@leksis/types";
import { FLORES_TO_BCP47 } from "./flores-codes";
import type { LoadedCorpus } from "./format";

export const FLORES_ADAPTER = "flores200";
export const FLORES_DEV = 997;
export const FLORES_DEVTEST = 1012;
const SOURCE_CODE = "eng_Latn";

async function sha256(file: string): Promise<string> {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(file)) h.update(chunk as Buffer);
  return h.digest("hex");
}

/** Locate the `flores200_dataset` directory from an archive, an extracted root, or the dataset dir itself. */
export async function resolveFloresRoot(
  source: string,
  expectedSha?: string,
): Promise<{ root: string; extracted: string | null }> {
  const s = await stat(source);
  if (s.isFile()) {
    if (expectedSha) {
      const got = await sha256(source);
      if (got !== expectedSha) throw new Error(`archive sha256 ${got} ≠ manifest ${expectedSha}`);
    }
    // Extract into a fresh, empty directory; the archive is data, never executed.
    const out = await mkdtemp(join(tmpdir(), "leksis-flores-"));
    execFileSync("tar", ["-xzf", source, "-C", out], { stdio: "inherit" });
    return { root: (await resolveFloresRoot(out)).root, extracted: out };
  }
  if (existsSync(join(source, "dev")) && existsSync(join(source, "devtest"))) return { root: source, extracted: null };
  if (existsSync(join(source, "flores200_dataset"))) return { root: join(source, "flores200_dataset"), extracted: null };
  throw new Error(`${source}: no FLORES-200 dev/ and devtest/ directories found`);
}

function splitLines(text: string): string[] {
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

/**
 * Build the corpus from the committed manifest and an upstream source. Refuses an upstream
 * code the table does not map, a mapped code upstream does not have, and a split whose
 * line count is not FLORES's — a different release must be a reviewed change.
 */
export async function loadFlores(manifest: CorpusManifest, source: string): Promise<{ corpus: LoadedCorpus; warnings: string[] }> {
  const { root, extracted } = await resolveFloresRoot(source, manifest.upstream?.sha256);
  try {
    return await readFlores(manifest, root);
  } finally {
    // The lines are in memory now; an extraction this call made is removed.
    if (extracted) await rm(extracted, { recursive: true, force: true });
  }
}

async function readFlores(manifest: CorpusManifest, root: string): Promise<{ corpus: LoadedCorpus; warnings: string[] }> {
  const codes = (await readdir(join(root, "dev")))
    .filter((f) => f.endsWith(".dev"))
    .map((f) => f.slice(0, -".dev".length))
    .sort();
  const unmapped = codes.filter((c) => !FLORES_TO_BCP47[c]);
  if (unmapped.length) throw new Error(`FLORES codes without a mapping: ${unmapped.join(", ")}`);
  const missing = Object.keys(FLORES_TO_BCP47).filter((c) => !codes.includes(c));
  if (missing.length) throw new Error(`mapped FLORES codes absent upstream: ${missing.join(", ")}`);

  const source_tag = FLORES_TO_BCP47[SOURCE_CODE]!.tag;
  const lines = new Map<string, CorpusLine[]>();
  const warnings: string[] = [];
  for (const code of codes) {
    const tag = FLORES_TO_BCP47[code]!.tag;
    if (manifest.files[tag] === undefined) throw new Error(`manifest.files lacks ${tag} (${code})`);
    const dev = splitLines(await readFile(join(root, "dev", `${code}.dev`), "utf-8"));
    const devtest = splitLines(await readFile(join(root, "devtest", `${code}.devtest`), "utf-8"));
    if (dev.length !== FLORES_DEV || devtest.length !== FLORES_DEVTEST) {
      throw new Error(`${code}: ${dev.length}/${devtest.length} lines, expected ${FLORES_DEV}/${FLORES_DEVTEST}`);
    }
    const out: CorpusLine[] = [];
    const push = (raw: string, address: number, label: string) => {
      // Only edge whitespace and control breaks: inner spacing (French no-break spaces…) is text.
      const text = raw.replace(/[\t\r\n]/g, " ").trim();
      if (!text) {
        warnings.push(`${code} ${label}: empty upstream line skipped`);
        return;
      }
      out.push(tag === source_tag ? { address, text, label } : { address, text, from: source_tag, label });
    };
    dev.forEach((raw, i) => push(raw, i + 1, `dev ${i + 1}`));
    devtest.forEach((raw, i) => push(raw, FLORES_DEV + i + 1, `devtest ${i + 1}`));
    lines.set(tag, out);
  }
  return { corpus: { manifest, lines }, warnings };
}
