// The welcome (ADR-0052): what somebody who has never played is shown in place of Play. They choose their languages, complete
// one very easy word in each, the same for everybody, and see their level go from 0 to 300. Nothing is sent: their first
// real round comes after.

import { useEffect, useState, useSyncExternalStore } from "react";
import { useSession } from "../auth/SessionProvider";
import { onSettingsRead, settingsRead } from "./account-settings";
import { localState, onLocalChange, playedLanguages, setPreference } from "./learn-client";
import { accountWasHere } from "./learner-owner";
import { onPracticeChange, practiceView } from "./practice";

const DONE_KEY = "leksis.welcomed";
function welcomed(): boolean {
  try {
    return localStorage.getItem(DONE_KEY) !== null;
  } catch {
    // Without storage it would come back at each visit.
    return true;
  }
}
function noteWelcomed(): void {
  try {
    localStorage.setItem(DONE_KEY, "1");
  } catch {
    // See above.
  }
}

/** How long the account's server is waited for. */
const WAIT_MS = 4_000;
/** It did not answer in time: Play, as long as this page is open. */
let late = false;

/** Whether Play is the welcome for now; "unknown" while the account is asked what it holds. `chosen`: the languages, if any. */
export function useWelcome(): { state: "yes" | "no" | "unknown"; end: (chosen: string[]) => void } {
  const { study, me } = useSyncExternalStore(onLocalChange, localState);
  const settings = useSyncExternalStore(onSettingsRead, settingsRead);
  const { had } = useSyncExternalStore(onPracticeChange, practiceView);
  const { did, reconnecting } = useSession();
  const [over, setOver] = useState(() => late || welcomed());
  // Somebody who logged out, or whose login ran out, has played: their account says so, not this browser.
  const [former] = useState(accountWasHere);
  const began = study !== null || (me !== null && playedLanguages(me).length > 0);
  useEffect(() => {
    if (began) noteWelcomed();
  }, [began]);
  const state = over || began || (did === null && former) ? "no" : !settings || had === null || reconnecting ? "unknown" : had ? "no" : "yes";
  useEffect(() => {
    if (state !== "unknown") return;
    const timer = setTimeout(() => {
      late = true;
      setOver(true);
    }, WAIT_MS);
    return () => clearTimeout(timer);
  }, [state]);
  const end = (chosen: string[]) => {
    noteWelcomed();
    if (chosen.length) setPreference({ study: chosen[0], chosen });
    setOver(true);
  };
  return { state, end };
}
