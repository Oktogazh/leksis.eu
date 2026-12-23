// The keys of the corpus documents. A segment's is made from its text, so that writing the same
// text again finds it.

import { createHash } from "node:crypto";

const hex = (s: string, n: number) => createHash("sha256").update(s).digest("hex").slice(0, n);

/** What a segment's key keeps of its text, and what `CorpusLine.sourceHash` holds. */
export const textHash = (text: string): string => hex(text, 10);

export function segmentKey(corpus: string, language: string, address: number, text: string): string {
  return `${corpus}.${language}.${address}.${textHash(text)}`;
}

export function editionKey(corpus: string, language: string): string {
  return `${corpus}:${language}`;
}

export function translationKey(fromKey: string, toKey: string): string {
  return hex(`${fromKey}>${toKey}`, 24);
}
