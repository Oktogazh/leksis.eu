// The settings that follow the account (src/lib/account-settings.ts, ADR-0033), against an in-memory PDS.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { Agent } from "@atproto/api";

const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) },
});
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
console.warn = () => undefined; // Failures are provoked here.
const A = await import("../src/lib/account-settings");
const L = await import("../src/lib/learn-client");
const T = await import("../src/lib/translations");
const { setTheme, chosenTheme } = await import("../src/theme/ThemeProvider");
const { putProfile } = await import("../src/lib/profile");

type Value = Record<string, unknown>;
let record: { cid: string; value: Value } | null;
let up: boolean;
let puts: number;
let n = 0;
/** Called between the reading and the writing. */
let meanwhile: (() => void) | null;
const failure = (error: string) => Object.assign(new Error(error), { error });
const agent = {
  com: { atproto: { repo: {
    getRecord: async () => {
      if (!up) throw failure("Unreachable");
      if (!record) throw failure("RecordNotFound");
      return { data: structuredClone(record) };
    },
    putRecord: async ({ record: value, swapRecord }: { record: Value; swapRecord: string | null }) => {
      if (!up) throw failure("Unreachable");
      meanwhile?.();
      meanwhile = null;
      if ((record?.cid ?? null) !== swapRecord) throw failure("InvalidSwap");
      puts++;
      record = { cid: `c${++n}`, value: structuredClone(value) };
    },
  } } },
} as unknown as Agent;
const settle = () => new Promise((r) => setTimeout(r, 5));
const connect = async () => {
  A.connectSettings(agent, "did:a", () => "fr");
  await settle();
};
const usual = () => {
  A.connectSettings(null, null, () => "fr");
  L.setPreference({ study: null, hint: null, keyboard: true, ownKeyboards: [] });
  T.takeTranslateChoices({});
};

beforeEach(() => {
  usual();
  stored.clear();
  record = null;
  up = true;
  puts = 0;
  meanwhile = null;
});

test("nothing chosen, nothing written; an account without settings takes those of the browser", async () => {
  await connect();
  await A.flushSettings();
  assert.equal(record, null);
  setTheme("dark");
  L.setPreference({ study: "br" });
  T.changeSettings({ difficulty: "any" });
  T.chooseLanguage("gv");
  await A.flushSettings();
  assert.deepEqual(record!.value.settings, { theme: "dark", study: "br", translate: { difficulty: "any", languages: ["gv"] } });
  assert.deepEqual([record!.value.interfaceLanguage, record!.value.languages], ["fr", []]);
});

test("the account's settings replace those of the browser, and are not written back", async () => {
  setTheme("light");
  L.setPreference({ study: "uk", keyboard: false });
  record = { cid: "x", value: { interfaceLanguage: "en", languages: ["cy"], settings: { theme: "dark", study: "br", hint: "", translate: { from: "fr", order: "nonsense" } } } };
  let applied = 0;
  A.onSettingsApplied(() => applied++);
  await connect();
  const { study, hint, keyboard } = L.localState();
  assert.deepEqual([chosenTheme(), study, hint, keyboard, T.readLanguage(), T.settings().order, applied], ["dark", "br", "", true, "fr", "mixed", 1]);
  usual();
  await settle();
  assert.deepEqual([puts, (record.value.settings as Value).study], [0, "br"], "clearing the pages at logout is not a choice");
});

test("a change that could not be saved wins at the next connection", async () => {
  record = { cid: "x", value: { interfaceLanguage: "en", languages: [], settings: { theme: "dark" } } };
  await connect();
  up = false;
  setTheme("light");
  await A.flushSettings();
  A.connectSettings(null, null, () => "fr");
  up = true;
  await connect();
  await A.flushSettings();
  assert.deepEqual([chosenTheme(), record.value.settings], ["light", { theme: "light" }]);
  A.connectSettings(null, null, () => "fr");
});

test("changed while the account is being read: that stays", async () => {
  record = { cid: "x", value: { interfaceLanguage: "en", languages: [], settings: { theme: "dark", hint: "fr" } } };
  setTheme("dark");
  A.connectSettings(agent, "did:a", () => "fr");
  setTheme("light");
  await settle();
  await A.flushSettings();
  assert.deepEqual(record.value.settings, { theme: "light", hint: "fr" });
});

test("the languages and the settings never undo each other, nor what a newer version wrote", async () => {
  record = { cid: "x", value: { interfaceLanguage: "en", languages: ["cy"], settings: {}, later: 1 } };
  await connect();
  setTheme("dark");
  meanwhile = () => (record = { cid: "y", value: { ...record!.value, languages: ["cy", "br"] } });
  await A.flushSettings();
  await putProfile(agent, "did:a", { $type: "eu.leksis.profile", interfaceLanguage: "br", languages: ["br"], createdAt: "" });
  const { interfaceLanguage, languages, settings, later } = record.value;
  assert.deepEqual([interfaceLanguage, languages, settings, later], ["br", ["br"], { theme: "dark" }, 1]);
});
