// Saving what is being written in the editor, without ever losing it (ADR-0025).
//
// Every change is kept in this browser at once, then sent after a pause. A copy in the browser goes
// only once the server has that very text. A save says which content it started from: if somebody
// saved in between (another tab, another device), nothing is overwritten and the writer chooses.

import { canonical, type ContentTag } from "@leksis/types";
import { HttpError, OfflineError } from "./http-error";

const PREFIX = "leksis.editor.v1";
const PAUSE_MS = 1_200;
/** Someone who never pauses is saved this often. */
const LONGEST_MS = 10_000;
const RETRY_MS = 10_000;

export interface Stored<T> {
  content: T;
  tag: ContentTag;
}
/** Text not saved yet, as kept in this browser. */
interface Kept<T> {
  content: T;
  from: ContentTag;
  at: number;
}

export type SaveStatus =
  | "loading"
  /** Nothing to show: see `message`. */
  | "failed"
  | "saved"
  | "waiting"
  | "saving"
  /** The server cannot be reached: tried again by itself. */
  | "offline"
  /** The server refuses this content or this account: see `message`. */
  | "refused"
  /** Changed elsewhere: `other` is what is stored. */
  | "conflict";

export interface DraftState<T> {
  status: SaveStatus;
  content: T | null;
  other: Stored<T> | null;
  message: string;
  /** The failure `message` comes from. */
  error: unknown;
  /** Status of the server's refusal, 0 without one. */
  code: number;
}

export interface DraftSource<T> {
  /** Unique to the account and the document. */
  key: string;
  load(): Promise<Stored<T>>;
  save(content: T, from: ContentTag): Promise<ContentTag>;
  /** What is stored now, read from a 409. */
  current(body: unknown): Stored<T>;
}

/** One per page load, so that two tabs never write over each other's copy. */
const PAGE = Math.random().toString(36).slice(2, 10);

const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);

/** Saves on their way from pages already left: reading waits for them. */
const leaving = new Set<Promise<unknown>>();
export const settled = async (): Promise<void> => void (await Promise.allSettled([...leaving]));

function keptKeys(key: string): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith(`${PREFIX}|${key}|`)) keys.push(k);
    }
  } catch {
    // No storage.
  }
  return keys;
}

/** Of the documents `keys`, those with text in this browser that the server does not have. */
export const unsaved = (keys: string[]): string[] => keys.filter((k) => keptKeys(k).length > 0);

/** Give up what this browser holds of the document `key`, and of those whose key starts with `under`. */
export function forgetKept(key: string, under: string): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(`${PREFIX}|${key}|`) || k.startsWith(`${PREFIX}|${under}`)) localStorage.removeItem(k);
  } catch {
    // No storage.
  }
}

export class DraftSync<T> {
  state: DraftState<T> = { status: "loading", content: null, other: null, message: "", error: null, code: 0 };
  private listeners = new Set<() => void>();
  /** The stored content the present one started from. */
  private from: ContentTag = "";
  /** Sent without an answer: it may be stored all the same. */
  private maybeStored: T | null = null;
  private keptHere = true;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private firstUnsaved = 0;
  private running: Promise<void> | null = null;
  private closed = false;

  constructor(private source: DraftSource<T>) {
    void this.load();
    if (typeof window !== "undefined") {
      window.addEventListener("online", this.retry);
      window.addEventListener("beforeunload", this.warn);
    }
  }

  subscribe = (f: () => void) => {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  };
  snapshot = () => this.state;
  private set(s: Partial<DraftState<T>>) {
    this.state = { ...this.state, message: "", error: null, code: 0, ...s };
    this.listeners.forEach((f) => f());
  }

  private retry = () => {
    if (this.state.status === "offline") void this.flush();
  };
  /** The only case where leaving loses something: a browser that keeps nothing. */
  private warn = (e: BeforeUnloadEvent) => {
    if (!this.keptHere && this.state.status !== "saved") e.preventDefault();
  };

  private get ownKey() {
    return `${PREFIX}|${this.source.key}|${PAGE}`;
  }
  private keep(content: T) {
    try {
      localStorage.setItem(this.ownKey, JSON.stringify({ content, from: this.from, at: Date.now() } satisfies Kept<T>));
      this.keptHere = true;
    } catch {
      this.keptHere = false;
    }
  }
  private read(k: string): Kept<T> | null {
    try {
      return JSON.parse(localStorage.getItem(k) ?? "null") as Kept<T> | null;
    } catch {
      return null;
    }
  }
  /** `content` is stored, or given up: its copy goes, unless it already says something newer. */
  private forget(content: T) {
    const kept = this.read(this.ownKey);
    if (kept && same(kept.content, content)) localStorage.removeItem(this.ownKey);
  }
  /** A copy left by an earlier visit becomes this page's own. */
  private takeUp({ k, kept }: { k: string; kept: Kept<T> }) {
    this.from = kept.from;
    this.keep(kept.content);
    if (this.keptHere) localStorage.removeItem(k);
  }

  async load(): Promise<void> {
    this.set({ status: "loading", content: null, other: null });
    await settled();
    // The newest text this browser has and the server may not.
    const [last] = keptKeys(this.source.key)
      .map((k) => ({ k, kept: this.read(k) }))
      .filter((x): x is { k: string; kept: Kept<T> } => x.kept !== null)
      .sort((a, b) => b.kept.at - a.kept.at);
    let stored: Stored<T>;
    try {
      stored = await this.source.load();
    } catch (err) {
      if (this.closed) return;
      const code = err instanceof HttpError ? err.status : 0;
      if (last && (err instanceof OfflineError || code >= 500)) {
        // Going on without the server: the save will say whether it moved meanwhile.
        this.takeUp(last);
        this.set({ status: "offline", content: last.kept.content });
        this.schedule(RETRY_MS);
      } else this.set({ status: "failed", message: err instanceof Error ? err.message : String(err), error: err, code });
      return;
    }
    if (this.closed) return;
    if (!last || same(last.kept.content, stored.content)) {
      if (last) localStorage.removeItem(last.k);
      this.from = stored.tag;
      return this.set({ status: "saved", content: stored.content });
    }
    // In a conflict too, the copy goes on saying what it started from: a reload must ask again.
    this.takeUp(last);
    if (last.kept.from === stored.tag) {
      this.set({ status: "waiting", content: last.kept.content });
      this.schedule(0);
    } else this.set({ status: "conflict", content: last.kept.content, other: stored });
  }

  /** Read again what is stored, once everything here is saved. Failing to changes nothing. */
  async reload(): Promise<void> {
    if (!(await this.flush())) return;
    const stored = await this.source.load().catch(() => null);
    if (!stored || this.state.status !== "saved") return;
    this.from = stored.tag;
    this.set({ status: "saved", content: stored.content });
  }

  change(content: T): void {
    if (this.state.content === null) return;
    // What is compared and stored is what JSON keeps.
    const clean = JSON.parse(JSON.stringify(content)) as T;
    this.keep(clean);
    if (this.state.status === "conflict") return this.set({ status: "conflict", content: clean });
    if (this.state.status === "saved" || !this.firstUnsaved) this.firstUnsaved = Date.now();
    this.set({ status: this.running ? "saving" : "waiting", content: clean });
    this.schedule(Math.min(PAUSE_MS, Math.max(0, this.firstUnsaved + LONGEST_MS - Date.now())));
  }

  private schedule(ms: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = this.closed ? null : setTimeout(() => void this.flush(), ms);
  }

  /** Save now. True when the server has everything. */
  async flush(): Promise<boolean> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    while (this.state.content !== null && !["saved", "conflict", "loading", "failed"].includes(this.state.status)) {
      await (this.running ??= this.send(this.state.content).finally(() => {
        this.running = null;
      }));
      // Otherwise saved, or something was written meanwhile: once more.
      if (["offline", "refused"].includes(this.state.status)) break;
    }
    return this.state.status === "saved";
  }

  private async send(content: T): Promise<void> {
    this.set({ status: "saving" });
    try {
      this.from = await this.source.save(content, this.from);
      this.maybeStored = null;
      this.forget(content);
      const rest = this.state.content!;
      if (same(rest, content)) {
        this.firstUnsaved = 0;
        this.set({ status: "saved" });
      } else {
        // The copy kept for the rest must say that it now starts from here.
        this.keep(rest);
        this.firstUnsaved = Date.now();
        this.set({ status: "waiting" });
        this.schedule(PAUSE_MS);
      }
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) {
        const other = this.source.current(err.body);
        if (this.maybeStored !== null && same(other.content, this.maybeStored)) {
          // One's own earlier save, whose answer was lost.
          this.maybeStored = null;
          this.from = other.tag;
          this.keep(this.state.content!);
          this.set({ status: "waiting" });
          this.schedule(0);
        } else this.set({ status: "conflict", other });
      } else if (err instanceof HttpError && err.status < 500 && err.status !== 429) {
        this.set({ status: "refused", message: err.message, error: err, code: err.status });
      } else {
        this.maybeStored = content;
        this.set({ status: "offline" });
        this.schedule(RETRY_MS);
      }
    }
  }

  /** After a conflict: one's own text replaces the stored one. */
  async keepMine(): Promise<void> {
    if (!this.state.other) return;
    this.from = this.state.other.tag;
    this.keep(this.state.content!);
    this.set({ status: "waiting", other: null });
    await this.flush();
  }
  /** After a conflict: one's own text is given up. */
  takeOther(): void {
    const { other, content } = this.state;
    if (!other) return;
    this.from = other.tag;
    this.forget(content!);
    this.set({ status: "saved", content: other.content, other: null });
  }

  /** The page is left: what is not saved is sent, and stays in the browser if it cannot be. */
  close(): void {
    const last = this.flush();
    this.closed = true;
    leaving.add(last);
    void last.finally(() => leaving.delete(last));
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.retry);
      window.removeEventListener("beforeunload", this.warn);
    }
  }
}
