import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { SentenceResponse } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { fetchSentence } from "./corpus-client";
import { useOwnLanguages } from "./own-languages";
import { onItsWay, onTranslationsChange, ownVotes, type SentVote } from "./translations";

export interface SentenceState {
  details: SentenceResponse | null;
  failed: boolean;
  /** What the person said that `details` does not know yet. */
  own: SentVote[];
  refresh: () => void;
}

/**
 * One sentence with its versions, read again when what the person wrote about it has arrived. Null
 * `address`: nothing to read yet.
 */
export function useSentence(corpus: string, language: string, address: number | null, from: string | null): SentenceState {
  const { did } = useSession();
  const others = useOwnLanguages().join(",");
  const [found, setFound] = useState<{ key: string; details: SentenceResponse } | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const going = useSyncExternalStore(onTranslationsChange, () => (address === null ? "" : onItsWay(corpus, language, address)));
  const key = `${corpus}/${language}/${address}/${from}/${did}`;
  /** Votes that arrived, until the sentence has been read with them: the choice must not blink. */
  const held = useRef<{ key: string; votes: SentVote[] } | null>(null);
  const arrived = going === "";

  useEffect(() => {
    if (address === null) return;
    let stale = false;
    setFailed(false);
    fetchSentence(corpus, language, address, from, others ? others.split(",") : [], did).then(
      (details) => {
        if (stale) return;
        if (arrived) held.current = null;
        setFound({ key, details });
      },
      () => !stale && setFailed(true),
    );
    return () => {
      stale = true;
    };
    // `going` itself does not count: only that nothing is on its way any more.
  }, [corpus, language, address, from, did, others, again, key, arrived]);

  const votes = address === null ? [] : ownVotes(corpus, language, address);
  if (votes.length) held.current = { key, votes };
  const refresh = useCallback(() => setAgain((n) => n + 1), []);
  return { details: found?.key === key ? found.details : null, failed, own: votes.length ? votes : held.current?.key === key ? held.current.votes : [], refresh };
}
