import { useEffect, useState } from "react";
import { fetchActorProfile } from "./actor-profile";

/** The handle of an account, from its own server; null until it is known, or when it has none that works. */
export function useHandle(did: string | null): string | null {
  const [handle, setHandle] = useState<{ of: string; name: string | null } | null>(null);
  useEffect(() => {
    if (!did) return;
    let stale = false;
    fetchActorProfile(did).then((p) => !stale && setHandle({ of: did, name: p.handle }), () => undefined);
    return () => {
      stale = true;
    };
  }, [did]);
  return handle?.of === did ? handle.name : null;
}
