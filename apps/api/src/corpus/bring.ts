// A corpus brought in from the app (ADR-0042): the same files, checks and writing as `npm run import-corpus`, for the same accounts.

import { aql, type Database } from "arangojs";
import { INTERFACE_CORPUS, type PluginDoc, type ImportCorpusRequest, type ImportCorpusResponse } from "@leksis/types";
import { direct } from "../contributions/settle";
import { AddedError } from "./added";
import { loadCorpus, validateCorpus } from "./format";
import { AddressHeld, writeCorpus } from "./import";

/** Problems told at once: the first ones are enough to see what is wrong. */
const TOLD = 30;
/** One at a time: it reads and writes whole corpora. */
let writing = false;
export async function oneImport<T>(f: () => Promise<T>): Promise<T> {
  if (writing) throw new AddedError(409, "another import is running, try again in a minute");
  writing = true;
  try {
    return await f();
  } finally {
    writing = false;
  }
}

/** Whether an owner lets this account edit a plugin. */
export async function maintains(db: Database, did: string): Promise<boolean> {
  return (await direct(db)<number>(aql`FOR p IN plugins FILTER ${did} IN p.maintainers LIMIT 1 RETURN 1`)).length > 0;
}

/** `mayAdd`: this account may add a plugin that is not there. Without it, only those it owns or helps with. */
export async function bringCorpus(db: Database, did: string, mayAdd: boolean, body: Partial<ImportCorpusRequest>): Promise<ImportCorpusResponse> {
  const { files, check } = body;
  if (typeof files !== "object" || files === null || Array.isArray(files) || !Object.values(files).every((f) => typeof f === "string")) throw new AddedError(400, "invalid files");
  const given = new Map(Object.entries(files));
  const { corpus, errors: unread } = await loadCorpus(async (name) => {
    const text = given.get(name);
    if (text === undefined) throw new Error("this file is missing");
    return text.replace(/^\uFEFF/, "");
  });
  const report = corpus && !unread.length ? validateCorpus(corpus) : { errors: [], warnings: [] };
  const errors = [...unread, ...report.errors];
  const none: ImportCorpusResponse = { errors: errors.slice(0, TOLD), warnings: report.warnings.slice(0, TOLD), corpus: null, replaces: false, written: false };
  if (!corpus) return none;

  const m = corpus.manifest;
  const [there] = await direct(db)<{ is: PluginDoc | null; plugin: string | null; fromLessons: boolean }>(aql`
    RETURN { is: DOCUMENT("plugins", ${m.plugin.id}), plugin: DOCUMENT("corpora", ${m.id}).plugin, fromLessons: DOCUMENT("corpora", ${m.id}).fromLessons == true }`);
  if (there!.is === null && !mayAdd) throw new AddedError(403, "this account cannot add a plugin");
  // Somebody the owner lets edit the plugin changes the corpora it has, and nothing of the plugin itself.
  const { is, plugin: of } = there!;
  const helps = is !== null && is.ownerDID !== did && of === is._key && (is.maintainers ?? []).includes(did);
  if (helps) m.plugin = { id: is._key, title: is.title, summary: is.summary, visibility: is.visibility, price: is.price };
  if (m.id === INTERFACE_CORPUS || there!.fromLessons || (is !== null && is.ownerDID !== did && !helps) || (there!.plugin !== null && there!.plugin !== m.plugin.id)) {
    throw new AddedError(409, "this name is taken by another plugin");
  }
  const found: ImportCorpusResponse = {
    ...none, replaces: there!.plugin !== null,
    corpus: { key: m.id, plugin: m.plugin.id, title: m.title, version: m.version, languages: [...corpus.lines.keys()], sentences: corpus.lines.get(m.sourceLanguage)?.length ?? 0, visibility: m.plugin.visibility },
  };
  if (errors.length || check !== false) return found;
  await oneImport(() => writeCorpus(db, corpus, { ownerDID: did, now: new Date().toISOString() })).catch((err) => {
    throw err instanceof AddressHeld ? new AddedError(409, "this name is taken by another plugin") : err;
  });
  return { ...found, written: true };
}
