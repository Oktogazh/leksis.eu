import { useEffect, useState, useSyncExternalStore } from "react";
import { DraftSync, type DraftSource, type DraftState } from "../../lib/draft-sync";

const LOADING: DraftState<never> = { status: "loading", content: null, other: null, message: "", error: null, code: 0 };
const never = () => () => undefined;

/** The draft of one document, saved by itself while the page is open. `make` must be stable. */
export function useDraft<T>(make: (() => DraftSource<T>) | null): { sync: DraftSync<T> | null; state: DraftState<T> } {
  const [sync, setSync] = useState<DraftSync<T> | null>(null);
  useEffect(() => {
    if (!make) return;
    const s = new DraftSync(make());
    setSync(s);
    return () => s.close();
  }, [make]);
  const state = useSyncExternalStore<DraftState<T>>(sync?.subscribe ?? never, sync?.snapshot ?? (() => LOADING));
  return { sync, state };
}
