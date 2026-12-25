// What a person chose in the app follows their account (ADR-0033): the theme, the language practised, the hint, the
// keyboards, and the settings of Translate, in their `eu.leksis.profile` record.
//
// On connecting, what the account holds replaces what this browser had; an account that holds nothing takes what was
// chosen here. Afterwards each change is saved after a pause. One that could not be saved is still the latest word at the
// next connection, so it is noted in this browser until it is.

import type { Agent } from "@atproto/api";
import { LEKSIS_PROFILE_COLLECTION, parseProfileSettings, type ProfileSettings } from "@leksis/types";
import { chosenTheme, onThemeChange, setTheme } from "../theme/ThemeProvider";
import { localState, onLocalChange, setPreference } from "./learn-client";
import { changeProfile } from "./profile";
import { onTranslationsChange, takeTranslateChoices, translateChoices } from "./translations";

const SAVE_AFTER_MS = 3_000;
const RETRY_MS = 30_000;
/** The account whose last choices are not on it yet. */
const WAITING_KEY = "leksis.settings.waiting";

/** What was chosen here. In one order, so that two of them compare as text. */
export function chosenHere(): ProfileSettings {
  const theme = chosenTheme();
  const { study, hint, keyboard, ownKeyboards } = localState();
  const translate = translateChoices();
  return parseProfileSettings({
    ...(theme && { theme }),
    ...(study && { study }),
    ...(hint !== null && { hint }),
    ...(!keyboard && { keyboard }),
    ...(ownKeyboards.length && { ownKeyboards }),
    ...(Object.keys(translate).length && { translate }),
  });
}

function show(s: ProfileSettings): void {
  if (s.theme) setTheme(s.theme);
  setPreference({ ...(s.study && { study: s.study }), hint: s.hint ?? null, keyboard: s.keyboard ?? true, ownKeyboards: s.ownKeyboards ?? [] });
  takeTranslateChoices(s.translate ?? {});
}

let session: { agent: Agent; did: string; interfaceLanguage: () => string } | null = null;
/** What the account holds, as text; null until it was read. */
let saved: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let applying = false;
const appliedListeners = new Set<() => void>();
/** The account's choices have just replaced those of this browser. */
export function onSettingsApplied(f: () => void): () => void {
  appliedListeners.add(f);
  return () => appliedListeners.delete(f);
}

const waiting = (): string | null => {
  try {
    return localStorage.getItem(WAITING_KEY);
  } catch {
    return null;
  }
};
function noteWaiting(did: string | null): void {
  try {
    if (did) localStorage.setItem(WAITING_KEY, did);
    else localStorage.removeItem(WAITING_KEY);
  } catch {
    // No storage: known as long as the page is open.
  }
}

/** Called when the connected account changes. `interfaceLanguage`: for an account without a profile. */
export function connectSettings(agent: Agent | null, did: string | null, interfaceLanguage: () => string): void {
  clearTimeout(timer);
  saved = null;
  session = agent && did ? { agent, did, interfaceLanguage } : null;
  if (session) void read(chosenHere());
}

async function read(before: ProfileSettings): Promise<void> {
  const current = session!;
  let held: ProfileSettings | null = null;
  try {
    await changeProfile(current.agent, current.did, (now) => {
      held = now?.settings === undefined ? null : parseProfileSettings(now.settings);
      return null;
    });
  } catch (err) {
    console.warn("settings not read from the account:", err);
    if (session === current) timer = setTimeout(() => void read(before), RETRY_MS);
    return;
  }
  if (session !== current) return;
  if (held && waiting() !== current.did) {
    // Changed here while they were being read: that is the latest word. Not the language practised, which Play chooses by itself.
    const now = chosenHere();
    const mine = Object.fromEntries((["theme", "hint", "keyboard", "ownKeyboards", "translate"] as const).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(before[k])).map((k) => [k, now[k]]));
    applying = true;
    show({ ...(held as ProfileSettings), ...mine });
    applying = false;
    appliedListeners.forEach((f) => f());
  }
  saved = JSON.stringify(held ?? {});
  changed();
}

function changed(): void {
  if (!session || saved === null || applying || JSON.stringify(chosenHere()) === saved) return;
  noteWaiting(session.did);
  clearTimeout(timer);
  timer = setTimeout(() => void save(), SAVE_AFTER_MS);
}
onThemeChange(changed);
onLocalChange(changed);
onTranslationsChange(changed);

let saving: Promise<void> = Promise.resolve();
function save(): Promise<void> {
  saving = saving.then(async () => {
    const current = session;
    const settings = chosenHere();
    const text = JSON.stringify(settings);
    if (!current || saved === null || text === saved) return;
    try {
      await changeProfile(current.agent, current.did, (now) => ({
        ...(now ?? { $type: LEKSIS_PROFILE_COLLECTION, interfaceLanguage: current.interfaceLanguage(), languages: [], createdAt: new Date().toISOString() }),
        settings,
      }));
      if (session !== current) return;
      saved = text;
      noteWaiting(null);
      changed();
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
    changed();
  };
}
/** Their data was deleted: nothing waits to be saved for it. */
export const forgetSettings = (did: string): void => {
  if (waiting() === did) noteWaiting(null);
};
