// What a person chose in the app follows their account (ADR-0033): the theme, the look and its colours, the language practised, the hint, the
// keyboards, and the settings of Translate, in their `eu.leksis.profile` record.
//
// On connecting, what the account holds replaces what this browser had; an account that holds nothing takes what was
// chosen here. Afterwards each change is saved after a pause. One that could not be saved is still the latest word at the
// next connection, so it is noted in this browser until it is.

import type { Agent } from "@atproto/api";
import { LEKSIS_PROFILE_COLLECTION, parseProfileSettings, type ProfileSettings } from "@leksis/types";
import { chosenTheme, onThemeChange, setTheme } from "../theme/ThemeProvider";
import { chosenColours, chosenLook, onLookChange, setColours, setLook } from "../theme/look";
import { localState, onLocalChange, setPreference } from "./learn-client";
import { changeProfile } from "./profile";
import { onTranslationsChange, takeTranslateChoices, translateChoices } from "./translations";

const SAVE_AFTER_MS = 3_000;
const RETRY_MS = 30_000;
/** By account, the choices that are not on it yet. */
const WAITING_KEY = "leksis.settings.waiting";

/** What was chosen here. In one order, so that two of them compare as text. */
export function chosenHere(): ProfileSettings {
  const theme = chosenTheme();
  const look = chosenLook();
  const colours = chosenColours();
  const { study, hint, keyboard, ownKeyboards } = localState();
  const translate = translateChoices();
  return parseProfileSettings({
    ...(theme && { theme }),
    ...(look && { look }),
    ...(colours && { colours }),
    ...(study && { study }),
    ...(hint !== null && { hint }),
    ...(!keyboard && { keyboard }),
    ...(ownKeyboards.length && { ownKeyboards }),
    ...(Object.keys(translate).length && { translate }),
  });
}

function show(s: ProfileSettings): void {
  if (s.theme) setTheme(s.theme);
  if (s.look) setLook(s.look);
  if (s.colours) setColours(s.colours);
  setPreference({ ...(s.study && { study: s.study }), hint: s.hint ?? null, keyboard: s.keyboard ?? true, ownKeyboards: s.ownKeyboards ?? [] });
  takeTranslateChoices(s.translate ?? {});
}

let session: { agent: Agent; did: string; interfaceLanguage: () => string } | null = null;
/** What the account holds; null until it was read. */
let saved: Choices | null = null;
/** What was chosen here when it was last looked at. */
let shown: Choices = {};
let timer: ReturnType<typeof setTimeout> | undefined;
let applying = false;
const appliedListeners = new Set<() => void>();
/** The account's choices have just replaced those of this browser. */
export function onSettingsApplied(f: () => void): () => void {
  appliedListeners.add(f);
  return () => appliedListeners.delete(f);
}

/** Whether the account was asked what it holds: always true without one, and after a failure. */
let asked = true;
const readListeners = new Set<() => void>();
export const settingsRead = (): boolean => asked;
export function onSettingsRead(f: () => void): () => void {
  readListeners.add(f);
  return () => readListeners.delete(f);
}
function setAsked(to: boolean): void {
  if (asked === to) return;
  asked = to;
  readListeners.forEach((f) => f());
}

/** Each setting by its name, those of Translate too (`translate.from`); null for one taken back. */
type Choices = Record<string, unknown>;
const APART = "translate.";
function choicesOf({ translate, ...rest }: ProfileSettings): Choices {
  return { ...rest, ...Object.fromEntries(Object.entries(translate ?? {}).map(([k, v]) => [APART + k, v])) };
}
function settingsOf(c: Choices): ProfileSettings {
  const chosen = Object.entries(c).filter(([, v]) => v !== null);
  const translate = Object.fromEntries(chosen.filter(([k]) => k.startsWith(APART)).map(([k, v]) => [k.slice(APART.length), v]));
  return parseProfileSettings({ ...Object.fromEntries(chosen.filter(([k]) => !k.startsWith(APART))), translate });
}
/** What was chosen between the two. */
function changes(before: Choices, now: Choices): Choices {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(now)])];
  return Object.fromEntries(keys.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(now[k])).map((k) => [k, now[k] ?? null]));
}

/** What each account does not have yet. */
let kept: Record<string, Choices> | null = null;
function allWaiting(): Record<string, Choices> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(WAITING_KEY) ?? "{}");
    return typeof v === "object" && v !== null ? (v as Record<string, Choices>) : {};
  } catch {
    // No storage: known as long as the page is open.
    return kept ?? {};
  }
}
const waiting = (did: string): Choices => allWaiting()[did] ?? {};
function noteWaiting(did: string, choices: Choices): void {
  const { [did]: _former, ...others } = allWaiting();
  void _former;
  kept = Object.keys(choices).length ? { ...others, [did]: choices } : others;
  try {
    if (Object.keys(kept).length) localStorage.setItem(WAITING_KEY, JSON.stringify(kept));
    else localStorage.removeItem(WAITING_KEY);
  } catch {
    // The same.
  }
}

/** Called when the connected account changes. `interfaceLanguage`: for an account without a profile. */
export function connectSettings(agent: Agent | null, did: string | null, interfaceLanguage: () => string): void {
  clearTimeout(timer);
  saved = null;
  session = agent && did ? { agent, did, interfaceLanguage } : null;
  setAsked(!session);
  if (!session) return;
  shown = choicesOf(chosenHere());
  void read();
}

async function read(): Promise<void> {
  const current = session!;
  let held: ProfileSettings | null = null;
  try {
    await changeProfile(current.agent, current.did, (now) => {
      held = now?.settings === undefined ? null : parseProfileSettings(now.settings);
      return null;
    });
  } catch (err) {
    console.warn("settings not read from the account:", err);
    if (session === current) {
      timer = setTimeout(() => void read(), RETRY_MS);
      setAsked(true);
    }
    return;
  }
  if (session !== current) return;
  const late = waiting(current.did);
  const from = held ? choicesOf(held) : Object.keys(late).length ? choicesOf(chosenHere()) : null;
  if (from) {
    applying = true;
    show(settingsOf({ ...from, ...late }));
    applying = false;
    appliedListeners.forEach((f) => f());
  }
  setAsked(true);
  saved = held ? choicesOf(held) : {};
  shown = choicesOf(chosenHere());
  // What this browser adds to it: the late choices, or all of them for an account without any.
  const more = held ? late : { ...choicesOf(chosenHere()), ...late };
  noteWaiting(current.did, Object.fromEntries(Object.entries(more).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(saved![k] ?? null))));
  soon();
}

function changed(): void {
  if (!session || applying) return;
  const now = choicesOf(chosenHere());
  const fresh = changes(shown, now);
  shown = now;
  // Play chooses the language by itself: not a choice as long as the account's is not known.
  if (saved === null) delete fresh.study;
  if (!Object.keys(fresh).length) return;
  const all = { ...waiting(session.did), ...fresh };
  noteWaiting(session.did, saved === null ? all : Object.fromEntries(Object.entries(all).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(saved![k] ?? null))));
  soon();
}
function soon(): void {
  if (!session || saved === null || !Object.keys(waiting(session.did)).length) return;
  clearTimeout(timer);
  timer = setTimeout(() => void save(), SAVE_AFTER_MS);
}
onThemeChange(changed);
onLookChange(changed);
onLocalChange(changed);
onTranslationsChange(changed);

let saving: Promise<void> = Promise.resolve();
/** Only what was chosen here is written: another device may have changed the rest since. */
function save(): Promise<void> {
  saving = saving.then(async () => {
    const current = session;
    if (!current || saved === null) return;
    const mine = waiting(current.did);
    if (!Object.keys(mine).length) return;
    try {
      await changeProfile(current.agent, current.did, (now) => ({
        ...(now ?? { $type: LEKSIS_PROFILE_COLLECTION, interfaceLanguage: current.interfaceLanguage(), languages: [], createdAt: new Date().toISOString() }),
        settings: settingsOf({ ...choicesOf(parseProfileSettings(now?.settings)), ...mine }),
      }));
      // Whoever is there now: these are written. What was chosen again meanwhile is not.
      noteWaiting(current.did, Object.fromEntries(Object.entries(waiting(current.did)).filter(([k, v]) => !(k in mine) || JSON.stringify(v) !== JSON.stringify(mine[k]))));
      if (session !== current) return;
      saved = { ...saved, ...mine };
      soon();
    } catch (err) {
      console.warn("settings not saved on the account:", err);
      if (session === current) timer = setTimeout(() => void save(), RETRY_MS);
    }
  });
  return saving;
}

/** Before logging out: what waits is saved now. Never throws. */
export async function flushSettings(): Promise<void> {
  clearTimeout(timer);
  await save();
}

/** Nothing is written on the account any more, until it connects again or what this gives is called. */
export async function stopSettings(): Promise<() => void> {
  const stopped = session;
  const held = saved;
  session = null;
  clearTimeout(timer);
  await saving;
  return () => {
    if (session || !stopped) return;
    session = stopped;
    saved = held;
    if (saved) soon();
    else void read();
  };
}
/** Their data was deleted: nothing waits to be saved for it. */
export const forgetSettings = (did: string): void => {
  noteWaiting(did, {});
};
