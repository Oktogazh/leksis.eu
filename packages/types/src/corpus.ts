// Corpora (ADR-0022 §6–12): the directory format a corpus is brought in with, and the
// documents the importer writes into the `leksis` database. Corpora are NOT PDS records —
// they are too heavy — so this file is the whole contract between an importer, the API
// and the front. The format is documented for humans in apps/api/corpora/README.md.

import type { CourseRating } from "./rating.js";

/** Version of the directory format; bumped on any breaking change to the manifest or lines. */
export const CORPUS_FORMAT_VERSION = 1;

/** Plugin visibility (ADR-0022 §9): what evaluates stays accessible, what teaches may be private. */
export type PluginVisibility = "public" | "private";

/** The state of one address in one language (an edition row). */
export type EditionState = "translated" | "to-verify" | "to-translate";

/** A named band of starting difficulty, on the rating scale (e.g. A1 = 0–300). */
export interface DifficultyBand {
  label: string;
  from: number;
  to: number;
}

/** The levels a corpus is for: whole numbers, `from` under `to` (ADR-0050). */
export interface LevelRange {
  from: number;
  to: number;
}
/** The highest level a range may name. */
export const LEVEL_RANGE_MAX = 4000;
export const isLevelRange = (x: unknown): x is LevelRange => {
  const { from, to } = (x ?? {}) as Partial<LevelRange>;
  return Number.isInteger(from) && Number.isInteger(to) && from! >= 0 && from! < to! && to! <= LEVEL_RANGE_MAX;
};

/** What a corpus is for (see `CorpusManifest.purpose`). */
export type CorpusPurpose = "learning" | "reference";

/** `manifest.json` at the root of a corpus directory. */
export interface CorpusManifest {
  /** Format version, `CORPUS_FORMAT_VERSION`. */
  format: number;
  /** Corpus id, `[a-z0-9][a-z0-9-]*` — the `corpora` document key. */
  id: string;
  title: string;
  /** Prose description shown in the store. */
  summary: string;
  /** SPDX licence identifier (`CC-BY-SA-4.0`). Left out when the sentences carry none. */
  licence?: string;
  /** How the corpus must be cited. */
  citation: string;
  url?: string;
  /** Semantic version of this corpus; a patch bumps it (ADR-0022 §11). */
  version: string;
  /** Lowercase BCP 47 tag of the language the others were translated from. */
  sourceLanguage: string;
  /** Number of addresses: every line's `address` is an integer in 1..addresses. */
  addresses: number;
  /** The description range: the first and last address that describe the corpus to a reader. */
  description?: [number, number];
  difficultyBands?: DifficultyBand[];
  /** The levels it is for. Left out, it is for everybody, and its sentences without a difficulty start at the ordinary one. */
  levels?: LevelRange;
  /** The plugin this corpus belongs to (created or updated by the import). */
  plugin: {
    id: string;
    title: string;
    summary: string;
    visibility: PluginVisibility;
    /** Display price in euros, null when free. No payment code exists (ADR-0022 §22). */
    price: number | null;
  };
  /**
   * What the corpus is for. `learning` (default): its segments are played as exercises.
   * `reference`: listed in the store and translated like any corpus, never played — the
   * interface corpus (the app's own strings) is one.
   */
  purpose?: CorpusPurpose;
  /**
   * To be translated before the others, in every language, until it has every sentence: 1 first, then 2… Left out, it
   * comes after all of those.
   */
  priority?: number;
  /** Language tag → JSON-lines file name, relative to the directory. */
  files: Record<string, string>;
  /**
   * When the lines are not in the directory: the upstream archive an adapter reads at import
   * time (ADR-0022 §5 default). `files` then names the files the adapter would emit.
   */
  upstream?: {
    adapter: string;
    url: string;
    sha256?: string;
  };
}

/** One line of a language file: one address in that language. */
export interface CorpusLine {
  /** Integer in 1..manifest.addresses, unique within the file. */
  address: number;
  /** The segment text: non-empty, trimmed, one line. */
  text: string;
  /** Language this text was translated from; absent on the source language. */
  from?: string;
  /**
   * The text this one was translated from: the first 10 hex digits of its sha256. Once the `from`
   * text is another one, the translation counts as `to-verify`, whatever its `state`.
   */
  sourceHash?: string;
  /** Default `translated`. */
  state?: "translated" | "to-verify";
  /** Upstream position, for provenance only (`dev 1`, `GEN 1:1`). */
  label?: string;
  /** Starting difficulty on the rating scale, when the corpus grades its segments. */
  difficulty?: number;
  /**
   * Free tags (grammar point, register…). On a source line, `plural:few` and the like mean that
   * only languages with that plural form need it (`neededIn`, interface.ts).
   */
  tags?: string[];
}

/** `plugins` document. */
export interface PluginDoc {
  _key: string;
  title: string;
  /** The title was written in the course editor: an import leaves it alone. */
  titleFromApp?: true;
  summary: string;
  ownerDID: string;
  visibility: PluginVisibility;
  price: number | null;
  corpora: string[];
  /** Accounts its owner lets change the sentences of its corpora, a bot for instance (ADR-0050). */
  maintainers?: string[];
  createdAt: string;
  updatedAt: string;
}

/** `corpora` document. */
export interface CorpusDoc {
  _key: string;
  plugin: string;
  title: string;
  summary: string;
  /** Null when the corpus names none: nothing is then shown. */
  licence: string | null;
  citation: string;
  url: string | null;
  version: string;
  /** Size, in addresses. */
  addresses: number;
  description: [number, number] | null;
  difficultyBands: DifficultyBand[];
  /** The levels it is for, from its files or its owner; absent or null: everybody. */
  levels?: LevelRange | null;
  /** They were written in the app: an import leaves them alone. */
  levelsFromApp?: true;
  sourceLanguage: string;
  languages: string[];
  /** Absent on corpora imported before it existed: read as `learning`. */
  purpose?: CorpusPurpose;
  /** As in the manifest; absent when it has none. */
  priority?: number;
  /** When the owner closed it to changes; the last one has no `to` while it is closed. */
  closures?: { from: string; to: string | null }[];
  /** Holds the sentences written in the lessons of the plugin's course: only a publication writes it. */
  fromLessons?: true;
  /**
   * The sentences its owner took out in the app (ADR-0041), by address, with the line each language had. An import
   * leaves them out as long as they are here; putting one back starts from these lines.
   */
  removed?: Record<string, { at: string; rows: Record<string, EditionRow> }>;
  importedBy: string;
  importedAt: string;
}

/**
 * One address of an edition. Addresses absent from `rows` are `to-translate`, if the source language
 * has a sentence there and this language needs it (`neededIn`).
 */
export interface EditionRow {
  state: "translated" | "to-verify";
  /** `segments` key of the current segment at this address. */
  segment: string;
  from: string | null;
  /** The source text changed after this translation was made: see `CorpusLine.sourceHash`. */
  outdated?: true;
  /** Its state before its source changed, given back if the source comes back. */
  was?: "translated" | "to-verify";
  /** People wrote or voted here (`sentenceVersions`): an import leaves the row alone. */
  contributed?: true;
  /** There is another version that is not below 0. */
  disputed?: true;
  /** In the corpus's own language: every version is below 0. The line stays, to be read and voted on, out of exercises. */
  rejected?: true;
}

/** `editions` document: one per corpus × language (ADR-0022 §12). */
export interface EditionDoc {
  /** `{corpus}:{language}` */
  _key: string;
  corpus: string;
  language: string;
  /** Address (as a decimal string) → row. */
  rows: Record<string, EditionRow>;
  /** `disputed`, left out when none: sentences with a version waiting beside the one shown. */
  counts: { translated: number; toVerify: number; toTranslate: number; disputed?: number };
  /** Translated share of the addresses this language needs, 0–100, one decimal. */
  completion: number;
  /** The account that added this language from the app. */
  addedBy?: string;
  /** And when. */
  addedAt?: string;
  updatedAt: string;
}

/** `segments` document. Versioned: a superseded text keeps `current: false`. */
export interface SegmentDoc {
  /** `{corpus}.{language}.{address}.{sha256(text) first 10 hex}` — content-addressed. */
  _key: string;
  text: string;
  language: string;
  /** A DID, or `import` for text brought in by an importer. */
  author: string;
  /** Corpus version that introduced this text. */
  version: string;
  current: boolean;
  /**
   * Provenance only: translations are edges, never "same corpus, same address". `record`: the
   * original is this record, on its author's PDS; without it, the corpus files (ADR-0026).
   */
  origin: {
    corpus: string;
    address: number;
    label?: string;
    record?: string;
    /** `LessonSentence.id`, in the corpus of a course's lessons: what its address goes by. */
    sentence?: string;
  };
  difficulty?: number;
  tags?: string[];
  createdAt: string;
}

/** `translations` edge: source segment → translation segment. */
export interface TranslationEdge {
  _key: string;
  _from: string;
  _to: string;
  /** Higher wins among competing translations of one source. */
  preference: number;
  corpus: string;
  current: boolean;
  /** Made from an earlier text of the source: still a hint, no longer checked. */
  outdated?: boolean;
  createdAt: string;
}

// ---- Read API (store and corpus viewer) -----------------------------------------------

/** A corpus as the store lists it. */
export interface CorpusSummary {
  key: string;
  title: string;
  summary: string;
  /** Null when the corpus names none: nothing is then shown. */
  licence: string | null;
  version: string;
  addresses: number;
  sourceLanguage: string;
  languages: string[];
  /** Absent from an API older than v0.58.0. */
  levels?: LevelRange | null;
  /** Read with one plugin or one corpus, not with the list of all plugins. */
  difficulties?: CorpusDifficulties;
}

/** The difficulties the files give to the sentences, in the corpus's own language. */
export interface CorpusDifficulties {
  /** Sentences that have one, among `sentences`. */
  graded: number;
  sentences: number;
  /** Null when none has. */
  lowest: number | null;
  highest: number | null;
}

/** A plugin as the store lists it. */
export interface PluginSummary {
  key: string;
  title: string;
  summary: string;
  ownerDID: string;
  /** Absent from an API older than v0.58.0. */
  maintainers?: string[];
  visibility: PluginVisibility;
  price: number | null;
  corpora: CorpusSummary[];
  /** The course it carries, if any. Absent from an API older than 2026-12-22. */
  course?: { teaches: string; lessons: number } | null;
  /** Of its course, null when nobody rated it. Absent from an API older than 2026-12-26. */
  rating?: CourseRating | null;
}

/** GET /corpora/plugins */
export interface PluginsResponse {
  plugins: PluginSummary[];
}

/** One language that normal play can draw from: segments of every corpus but those for reference. */
export interface PlayableLanguage {
  language: string;
  segments: number;
}

/** GET /corpora/languages */
export interface PlayableLanguagesResponse {
  languages: PlayableLanguage[];
}

/** An edition without its rows. */
export interface EditionSummary {
  language: string;
  counts: EditionDoc["counts"];
  completion: number;
}

/** GET /corpora/:key */
export interface CorpusViewResponse {
  /** `closed`: only its owner can change it now. */
  corpus: Omit<CorpusDoc, "_key" | "closures" | "levelsFromApp"> & { key: string; closed: boolean; difficulties?: CorpusDifficulties };
  plugin: { key: string; title: string; ownerDID: string; maintainers?: string[]; visibility: PluginVisibility; price: number | null };
  editions: EditionSummary[];
  /** Whether its sentences can be read and translated: those of a private plugin cannot. */
  browsable: boolean;
}
