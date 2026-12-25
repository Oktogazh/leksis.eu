// "Delete my Leksis data" (ADR-0032): since being public is no longer a choice made in the app, there is a way out of
// all of it at once. The server's copy, then every eu.leksis.* record of their own server, then what this browser keeps.
// The AT Protocol account itself is not Leksis's, and is left alone. Courses stay: other people follow them.

import type { Agent } from "@atproto/api";
import { ACCOUNT_METHODS } from "@leksis/types";
import { asAccount, linkAll } from "./account";
import { forgetLearner } from "./learn-client";
import { learnerOwner, removeLearner } from "./learner-owner";
import { forgetSettings, stopSettings } from "./account-settings";
import { deleteRecords, listLeksisRecords, type DeleteProgress } from "./pds-repo";
import { alone, forgetPractice, stopPractice } from "./practice";
import { forgetTranslations, stopTranslations } from "./translations";

let done = false;
/** It was done since this page was loaded: the pages, now logged out, say so. */
export const dataDeleted = (): boolean => done;

let stopped: (() => void)[] = [];
/** They gave up after a failure: what they do is saved again. */
export function resumeSaving(): void {
  for (const resume of stopped.splice(0)) resume();
}

/**
 * Throws when a part could not be deleted. What was is gone, and it can be asked again: it starts over from what is left.
 * Saving stays stopped until `resumeSaving`. The caller logs out afterwards. A device still logged in starts the account anew
 * at its next visit.
 */
export async function deleteLeksisData(agent: Agent, did: string, onProgress: (p: DeleteProgress) => void): Promise<void> {
  // Before anything is deleted, so that nothing is written again behind it.
  stopped.push(...(await Promise.all([stopPractice(), stopTranslations(), stopSettings()])));
  const forget = () => asAccount(agent, ACCOUNT_METHODS.deleteLearnerData, "DELETE", "/learn/me/data");
  // Nor from another tab of this browser: its saving waits.
  await alone(async () => {
    await linkAll(agent, did);
    await forget();
    // Until a listing comes back empty: a long one comes in parts, and "deleted" is said of what was looked at.
    let before = 0;
    let last = "";
    for (;;) {
      const { records } = await listLeksisRecords(did, agent);
      if (records.length === 0) break;
      const uris = records.map((r) => r.uri).sort().join(" ");
      if (uris === last) throw new Error("the account's server keeps the records it was asked to delete");
      last = uris;
      await deleteRecords(agent, did, records, (p) => onProgress({ done: before + p.done, total: before + p.total }));
      before += records.length;
    }
    // Another device may have brought a session back while the records it reads were still there.
    await forget();
  });
  stopped = [];
  forgetPractice(did);
  forgetTranslations(did);
  forgetSettings(did);
  forgetLearner(did);
  done = true;
}

const NEWS_KEY = "leksis.deleted";
/** Logged out: the other tabs still hold the account's levels, and would keep them here again. */
export function tellOtherTabs(did: string): void {
  try {
    localStorage.setItem(NEWS_KEY, did);
    localStorage.removeItem(NEWS_KEY);
  } catch {
    // No storage: nothing is kept here.
  }
}
/** In another tab: start afresh. */
export function onDeletedElsewhere(reload: () => void): () => void {
  const heard = (e: StorageEvent) => {
    if (e.key !== NEWS_KEY || !e.newValue || e.newValue !== learnerOwner()) return;
    forgetPractice(e.newValue);
    forgetTranslations(e.newValue);
    forgetSettings(e.newValue);
    removeLearner(e.newValue);
    reload();
  };
  window.addEventListener("storage", heard);
  return () => window.removeEventListener("storage", heard);
}
