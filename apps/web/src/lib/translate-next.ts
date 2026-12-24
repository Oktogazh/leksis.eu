// Which sentence comes next in Translate (ADR-0029), and what is known of those already met.
//
// Sentences to write are fetched several at a time and kept while the page is open: without a network
// one goes on with them, and a text written then goes to Judge with what is known here.

import { useSyncExternalStore } from "react";
import { JUDGE_SKIP_LIMIT, WRITE_AHEAD_LIMIT, type SentenceResponse, type ToWrite, type WorkResponse } from "@leksis/types";
import { fetchJudge, fetchWork, fetchWrite, type NextQuery } from "./corpus-client";
import { localState } from "./learn-client";
import type { TranslateTab } from "./routes";
import { drafts, ownText, placeOf, settings, stoppedAt, translations } from "./translations";

export interface Place {
  corpus: string;
  address: number;
}
export const nameOf = (p: Place): string => `${p.corpus}.${p.address}`;
const same = (a: Place, b: Place) => a.corpus === b.corpus && a.address === b.address;

// ---- what is known of a sentence ---------------------------------------------------------------

export interface KnownSentence extends Omit<ToWrite, "licence" | "sourceLanguage"> {
  /** Undefined: not known yet. */
  licence: string | null | undefined;
  /** The text shown in the language written; null when there is none. */
  text: string | null;
  sourceLanguage: string | null;
  closed: boolean;
  owner: string | null;
  /** The languages asked for when it was read. Null: it is what an exercise knew of it, the rest being still to read. */
  readWith: string | null;
}

let known = new Map<string, KnownSentence>();
export const knownSentence = (language: string, p: Place): KnownSentence | null => known.get(placeOf(p.corpus, language, p.address)) ?? null;
export const noteSentence = (language: string, s: KnownSentence): void => void known.set(placeOf(s.corpus, language, s.address), s);

/** The sentence in these languages, else in the corpus's own. */
export function textsToRead(d: SentenceResponse, help: readonly string[]): ToWrite["texts"] {
  const all = new Map([...d.others, d.source].map((x) => [x.language, x.text]));
  const asked = help.flatMap((language) => (language !== d.language && all.has(language) ? [{ language, text: all.get(language)! }] : []));
  return asked.length || d.source.language === d.language ? asked : [d.source];
}

export const fromDetails = (d: SentenceResponse, help: readonly string[]): KnownSentence => ({
  corpus: d.corpus, address: d.address, label: d.label, licence: d.licence, texts: textsToRead(d, help), languages: d.languages,
  text: d.text, sourceLanguage: d.sourceLanguage, closed: d.closed, owner: d.owner, readWith: help.join(),
});

// ---- what comes next ---------------------------------------------------------------------------

export interface Asked {
  language: string;
  corpus: string | null;
  did: string | null;
  help: readonly string[];
}
interface Line {
  ahead: ToWrite[];
  /** Skipped, judged or written in this visit, the last one last. */
  passed: string[];
  /** The one Judge shows. */
  judging: Place | null;
  /** In the order of the text, where one is. Correcting a sentence met elsewhere does not move it. */
  cursor: string | null;
  filling: Promise<void> | null;
}
let lines = new Map<string, Line>();
let work = new Map<string, WorkResponse>();
/** Another account, or none: nothing of the one before is used. */
export function forgetNext(): void {
  lines = new Map();
  work = new Map();
  known = new Map();
}

/** The key under which the place of a page is kept. */
export const pageOf = (tab: TranslateTab, language: string, corpus: string | null): string => `${tab}/${language}/${corpus ?? ""}`;

function lineOf(tab: "write" | "judge", a: Asked): Line {
  const { difficulty, order } = settings();
  const key = JSON.stringify([tab, a.language, a.corpus, a.did, difficulty, order, tab === "write" ? a.help : 0]);
  let line = lines.get(key);
  if (!line) lines.set(key, (line = { ahead: [], passed: [], judging: null, cursor: null, filling: null }));
  return line;
}

/** The level shown for a language, when there is one. */
export const levelIn = (language: string): number | null => {
  const { ratings, me } = localState();
  const r = ratings[language]?.r ?? me?.languages[language]?.rating.r;
  return r === undefined ? null : Math.round(r);
};

function query(a: Asked, line: Line, after: string | null): NextQuery {
  const { difficulty, order } = settings();
  return {
    language: a.language, corpus: a.corpus, voter: a.did, level: difficulty === "near" ? levelIn(a.language) : null, order, after: order === "text" ? after : null,
    not: line.passed.slice(-JUDGE_SKIP_LIMIT),
  };
}

const done = (language: string, p: Place) => ownText(p.corpus, language, p.address) !== null;
/** Fewer than this ahead: more are fetched, so that there are some when the network goes. */
const FEW = 4;

function fill(a: Asked, line: Line): Promise<void> {
  line.filling ??= (async () => {
    const last = line.ahead.at(-1);
    const kept = stoppedAt(pageOf("write", a.language, a.corpus))?.split(".");
    const after = last ? nameOf(last) : (line.cursor ?? (kept ? `${kept[0]}.${Math.max(0, Number(kept[1]) - 1)}` : null));
    const ask = async (from: string | null, not: string[]) => (await fetchWrite({ ...query(a, { ...line, passed: not }, from), help: a.help, limit: WRITE_AHEAD_LIMIT })).next;
    const aside = [...line.passed, ...line.ahead.map(nameOf)];
    let found = await ask(after, aside);
    // At the end of the text: from its beginning.
    if (!found.length && after && settings().order === "text") found = await ask(null, aside);
    // Everything else was skipped: those come back, but not the one just left.
    if (!found.length && !line.ahead.length && line.passed.length > 1) found = await ask(null, (line.passed = line.passed.slice(-1)));
    if (!found.length && !line.ahead.length && line.passed.length) found = await ask(null, (line.passed = []));
    line.ahead.push(...found.filter((x) => !line.ahead.some((y) => same(x, y))));
  })().finally(() => {
    line.filling = null;
  });
  return line.filling;
}

function ahead(a: Asked): ToWrite[] {
  const line = lineOf("write", a);
  return (line.ahead = line.ahead.filter((p) => !line.passed.includes(nameOf(p)) && !done(a.language, p)));
}
/** Have the next sentences here before they are asked for. */
export function prepareNext(a: Asked): void {
  if (ahead(a).length < FEW) void fill(a, lineOf("write", a)).catch(() => undefined);
}

/** The sentence to write: one begun and not sent, else the next one. Null: none is left. */
export async function nextToWrite(a: Asked): Promise<Place | null> {
  const line = lineOf("write", a);
  const open = (p: Place) => !line.passed.includes(nameOf(p));
  const begun = drafts().map((k) => k.split("/")).filter(([corpus, language]) => language === a.language && (a.corpus === null || corpus === a.corpus))
    .map(([corpus, , address]) => ({ corpus: corpus!, address: Number(address) })).filter(open);
  const last = stoppedAt(pageOf("write", a.language, a.corpus));
  const draft = begun.find((p) => nameOf(p) === last) ?? begun[0];
  if (draft) return draft;
  // Twice: what was on its way may hold only sentences written meanwhile.
  for (let i = 0; i < 2 && !ahead(a).length; i++) await fill(a, line);
  const [next] = ahead(a);
  if (!next) return null;
  noteSentence(a.language, { text: null, closed: false, owner: null, ...knownSentence(a.language, next), ...next, readWith: a.help.join() });
  return { corpus: next.corpus, address: next.address };
}

/** A sentence to judge. Null: none is left. */
export async function nextToJudge(a: Asked): Promise<Place | null> {
  const line = lineOf("judge", a);
  if (line.judging) return line.judging;
  const from = line.cursor;
  let { next, left } = await fetchJudge(query(a, line, from));
  if (!next && from && settings().order === "text") ({ next, left } = await fetchJudge(query(a, line, null)));
  if (!next && left && line.passed.length) {
    line.passed = [];
    ({ next } = await fetchJudge(query(a, line, null)));
  }
  return (line.judging = next && { corpus: next.corpus, address: next.address });
}

/** Done with a sentence, or skipped: another one comes next. `here`: one goes on from there. */
export function pass(tab: "write" | "judge", a: Asked, p: Place, here = true): void {
  const line = lineOf(tab, a);
  if (here) line.cursor = nameOf(p);
  // The server is told of that many: one skipped longer ago may come back.
  line.passed = [...line.passed.filter((x) => x !== nameOf(p)), nameOf(p)].slice(-JUDGE_SKIP_LIMIT);
  line.ahead = line.ahead.filter((x) => !same(x, p));
  if (line.judging && same(line.judging, p)) line.judging = null;
}

// ---- what is left ------------------------------------------------------------------------------

const watchers = new Set<() => void>();
const watch = (f: () => void) => {
  watchers.add(f);
  return () => void watchers.delete(f);
};
/** The last counts read for a language, less what was written since. */
export const useWork = (language: string | null, did: string | null): WorkResponse | null => useSyncExternalStore(watch, () => work.get(`${language}/${did}`) ?? null);
export async function readWork(language: string, did: string | null): Promise<void> {
  const found = await fetchWork(language, did);
  work.set(`${language}/${did}`, found);
  watchers.forEach((f) => f());
}
/** How many first texts of this language and corpus the API may not have counted. */
export const onTheirWay = (language: string, corpus: string): number =>
  new Set(translations().outbox.filter((x) => x.first && (x.state === "waiting" || x.state === "written") && x.record.language === language && x.record.renders.corpus === corpus).map((x) => x.record.renders.address)).size;
