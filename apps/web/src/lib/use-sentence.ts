import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { SentenceResponse } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { fetchSentence } from "./corpus-client";
import { HttpError } from "./learn-client";
import { useOwnLanguages } from "./own-languages";
import { onItsWay, onTranslationsChange, ownVotes, translations, type SentVote } from "./translations";

/** Someone who reads one language only still sees what the sentence says elsewhere. */
const OTHERS = 3;

export interface SentenceState {
  details: SentenceResponse | null;
  failed: boolean;
  /** Not in the corpus, or no longer. */
  gone: boolean;
  /** What the person said that `details` does not know yet. */
  own: SentVote[];
  refresh: () => void;
}

/**
 * One sentence with its versions, read again when what the person wrote about it has arrived. Null
 * `address`: nothing to read yet. `also`: languages to read it in before the person's own, and then in
 * `OTHERS` languages at least. `weigh`: with what the person's votes weigh, to show the score a vote makes.
 */
export function useSentence(corpus: string, language: string, address: number | null, from: string | null, also?: readonly string[], weigh = false): SentenceState {
  const { did, agent } = useSession();
  const self = weigh ? agent : null;
  const others = [...new Set([...(also ?? []), ...useOwnLanguages()])].join(",");
  const atLeast = also ? OTHERS : 0;
  const [found, setFound] = useState<{ key: string; details: SentenceResponse } | null>(null);
  const [failed, setFailed] = useState<"gone" | "yes" | null>(null);
  const [again, setAgain] = useState(0);
  const going = useSyncExternalStore(onTranslationsChange, () => (address === null ? "" : onItsWay(corpus, language, address)));
  const key = `${corpus}/${language}/${address}/${from}/${did}`;
  /** Votes that arrived, until the sentence has been read with them: the thumbs and scores must not blink. */
  const held = useRef<{ key: string; votes: SentVote[] } | null>(null);
  const arrived = going === "";

  useEffect(() => {
    if (address === null) return;
    let stale = false;
    setFailed(null);
    fetchSentence(corpus, language, address, from, others ? others.split(",") : [], did, atLeast, self).then(
      (details) => {
        if (stale) return;
        if (arrived) held.current = null;
        setFound({ key, details });
      },
      (err: unknown) => !stale && setFailed(err instanceof HttpError && err.status === 404 ? "gone" : "yes"),
    );
    return () => {
      stale = true;
    };
    // `going` itself does not count: only that nothing is on its way any more.
  }, [corpus, language, address, from, did, others, atLeast, self, again, key, arrived]);

  const votes = address === null ? [] : ownVotes(corpus, language, address);
  if (held.current?.key !== key) held.current = null;
  // One may have arrived before another left; one that was not accepted counts no more.
  const { problems } = translations().votes;
  const before = held.current?.votes.filter((x) => !votes.some((v) => v.key === x.key) && !problems.some((p) => p.id === x.id)) ?? [];
  const own = [...before, ...votes];
  if (own.length) held.current = { key, votes: own };
  const refresh = useCallback(() => setAgain((n) => n + 1), []);
  return { details: found?.key === key ? found.details : null, failed: failed !== null, gone: failed === "gone", own, refresh };
}
