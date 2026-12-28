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
const { chosenColours, chosenLook, colours, look, setColours, setLook } = await import("../src/theme/look");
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

test("a setting changed and changed back leaves nothing to save over the account at the next login", async () => {
  const settings = { theme: "dark", hint: "fr", keyboard: false, translate: { from: "fr" } };
  record = { cid: "x", value: { interfaceLanguage: "en", languages: [], settings } };
  await connect();
  setTheme("light");
  setTheme("dark");
  await A.flushSettings();
  usual();
  await connect();
  await A.flushSettings();
  assert.deepEqual([puts, record.value.settings, L.localState().hint], [0, settings, "fr"]);
});

test("what could not be saved before a logout is saved at the next login, and only that", async () => {
  record = { cid: "x", value: { interfaceLanguage: "en", languages: [], settings: { theme: "dark", hint: "fr", translate: { from: "fr", order: "newest" } } } };
  await connect();
  up = false;
  L.setPreference({ hint: null });
  T.chooseReadLanguage("br");
  await A.flushSettings();
  usual();
  up = true;
  await connect();
  await A.flushSettings();
  assert.deepEqual(record.value.settings, { theme: "dark", translate: { from: "br", order: "newest" } });
  assert.equal(T.readLanguage(), "br");
});

test("a page left open does not undo what another device chose since", async () => {
  record = { cid: "x", value: { interfaceLanguage: "en", languages: [], settings: { theme: "dark", hint: "fr", study: "br" } } };
  await connect();
  record = { cid: "y", value: { ...record.value, settings: { theme: "light", study: "br", translate: { from: "fr" } } } };
  L.setPreference({ study: "cy" });
  T.changeSettings({ difficulty: "any" });
  await A.flushSettings();
  assert.deepEqual(record.value.settings, { theme: "light", study: "cy", translate: { from: "fr", difficulty: "any" } });
});

test("changed before the account could be read: kept after the page is closed", async () => {
  record = { cid: "x", value: { interfaceLanguage: "en", languages: [], settings: { theme: "dark", hint: "fr" } } };
  setTheme("dark");
  up = false;
  await connect();
  setTheme("light");
  usual();
  up = true;
  await connect();
  await A.flushSettings();
  assert.deepEqual(record.value.settings, { theme: "light", hint: "fr" });
});

test("one account's choices waiting never go to another", async () => {
  record = { cid: "x", value: { interfaceLanguage: "en", languages: [], settings: { theme: "dark" } } };
  await connect();
  up = false;
  setTheme("light");
  await A.flushSettings();
  usual();
  up = true;
  A.connectSettings(agent, "did:b", () => "fr");
  await settle();
  await A.flushSettings();
  assert.deepEqual([puts, chosenTheme()], [0, "dark"]);
});

test("the look and its colours follow the account; what is not offered becomes the nearest, or stays out", async () => {
  assert.deepEqual([look(), colours(), chosenLook(), chosenColours()], ["daylight", { main: 255, light: 255 }, null, null], "before anybody chooses");
  record = { cid: "x", value: { interfaceLanguage: "en", languages: [], settings: { look: "classic", colours: { main: 40, light: 105 } } } };
  await connect();
  assert.deepEqual([look(), colours()], ["classic", { main: 115, light: 105 }]);
  setLook("daylight");
  setColours({ main: 195, light: 165 });
  await A.flushSettings();
  assert.deepEqual(record.value.settings, { look: "daylight", colours: { main: 195, light: 165 } });
  setLook("nonsense");
  assert.equal(look(), "daylight");
  A.connectSettings(null, null, () => "fr");
  for (const wrong of [{ main: 195 }, { main: 195.5, light: 10 }, { main: 195, light: 361 }, "blue"]) {
    record = { cid: "x", value: { interfaceLanguage: "en", languages: [], settings: { colours: wrong } } };
    await connect();
    assert.deepEqual(colours(), { main: 195, light: 165 }, JSON.stringify(wrong));
    A.connectSettings(null, null, () => "fr");
  }
});
