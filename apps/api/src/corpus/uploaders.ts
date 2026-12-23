// Who may upload and certify corpora (ADR-0022 §10): for now Alan and the accounts hosted
// on Leksis's own PDS. The list is configuration — `CORPUS_UPLOADERS`, comma-separated
// entries, each a handle, a DID, or `pds:<origin>` for every account that PDS hosts — with
// the default below when the variable is unset. Everything an allowed account uploads is
// certified for normal play.

import { resolveTxt } from "node:dns/promises";
import { publicFetch } from "../account/identity";

export const DEFAULT_CORPUS_UPLOADERS = "alankersaudy.bsky.social,pds:https://pds.leksis.eu";

export interface AllowList {
  handles: Set<string>;
  dids: Set<string>;
  pdsOrigins: Set<string>;
}

export interface UploaderIdentity {
  did: string;
  /** The handle, verified both ways (the DID document claims it and it resolves to the DID). */
  handle: string | null;
  /** Origin of the account's PDS, from its DID document. */
  pds: string | null;
}

export function parseAllowList(spec: string = process.env.CORPUS_UPLOADERS ?? DEFAULT_CORPUS_UPLOADERS): AllowList {
  const list: AllowList = { handles: new Set(), dids: new Set(), pdsOrigins: new Set() };
  for (const raw of spec.split(",")) {
    const entry = raw.trim().toLowerCase();
    if (!entry) continue;
    if (entry.startsWith("pds:")) list.pdsOrigins.add(new URL(entry.slice(4)).origin);
    else if (entry.startsWith("did:")) list.dids.add(entry);
    else list.handles.add(entry);
  }
  return list;
}

/** Why an identity is allowed, or null when it is not. */
export function allowedBecause(id: UploaderIdentity, list: AllowList): string | null {
  if (list.dids.has(id.did.toLowerCase())) return `DID ${id.did} is on the allow-list`;
  if (id.handle && list.handles.has(id.handle.toLowerCase())) return `handle ${id.handle} is on the allow-list`;
  if (id.pds && list.pdsOrigins.has(new URL(id.pds).origin)) return `account hosted on ${new URL(id.pds).origin}`;
  return null;
}

type Fetch = typeof fetch;

async function handleToDid(handle: string, fetchFn: Fetch): Promise<string | null> {
  try {
    const txt = await resolveTxt(`_atproto.${handle}`);
    for (const parts of txt) {
      const v = parts.join("");
      if (v.startsWith("did=")) return v.slice(4);
    }
  } catch {
    // fall through to the HTTPS method
  }
  try {
    const r = await fetchFn(`https://${handle}/.well-known/atproto-did`, { redirect: "follow" });
    if (r.ok) {
      const v = (await r.text()).trim();
      if (v.startsWith("did:")) return v;
    }
  } catch {
    // unresolvable
  }
  return null;
}

/** The public directory answered: there is no such account. */
export class UnknownAccount extends Error {}

interface DidDoc {
  alsoKnownAs?: string[];
  service?: { id: string; type: string; serviceEndpoint: string }[];
}

async function didDocument(did: string, fetchFn: Fetch): Promise<DidDoc> {
  let url: string;
  if (did.startsWith("did:plc:")) url = `https://plc.directory/${did}`;
  else if (did.startsWith("did:web:")) url = `https://${did.slice("did:web:".length)}/.well-known/did.json`;
  else throw new Error(`unsupported DID method: ${did}`);
  const r = await fetchFn(url, { redirect: "error" });
  if (!r.ok) throw new (r.status === 404 || r.status === 410 ? UnknownAccount : Error)(`${url}: HTTP ${r.status}`);
  return (await r.json()) as DidDoc;
}

/**
 * Resolve a handle or DID to a verified identity. Fails closed: an unresolvable handle, or a
 * handle the DID document does not claim, throws rather than degrading to "allowed".
 */
export async function resolveUploader(handleOrDid: string, fetchFn: Fetch = publicFetch): Promise<UploaderIdentity> {
  const input = handleOrDid.trim().toLowerCase().replace(/^@/, "");
  const did = input.startsWith("did:") ? input : await handleToDid(input, fetchFn);
  if (!did) throw new Error(`cannot resolve handle ${input}`);
  const doc = await didDocument(did, fetchFn);
  const claimed = (doc.alsoKnownAs ?? []).find((a) => a.startsWith("at://"))?.slice(5).toLowerCase() ?? null;
  if (!input.startsWith("did:") && claimed !== input) {
    throw new Error(`handle ${input} is not claimed by ${did} (claims ${claimed ?? "nothing"})`);
  }
  let handle = claimed;
  if (handle && input.startsWith("did:") && (await handleToDid(handle, fetchFn)) !== did) handle = null;
  const pds = doc.service?.find((s) => s.id.endsWith("#atproto_pds"))?.serviceEndpoint ?? null;
  return { did, handle, pds };
}

const REMEMBER_MS = 10 * 60_000;

/** The same rule for what is uploaded in the app: whether an account, already verified, is on the list. */
export class Uploaders {
  private known = new Map<string, { may: boolean; until: number }>();

  constructor(
    private resolve: (did: string) => Promise<UploaderIdentity> = (did) => resolveUploader(did),
    private list: () => AllowList = parseAllowList,
  ) {}

  /** Throws when it cannot be known now. */
  async may(did: string): Promise<boolean> {
    const now = Date.now();
    for (const [k, v] of this.known) if (v.until <= now) this.known.delete(k);
    const known = this.known.get(did);
    if (known) return known.may;
    const id = await this.resolve(did).catch((err: unknown) => {
      if (err instanceof UnknownAccount) return null;
      throw err;
    });
    const may = id !== null && allowedBecause(id, this.list()) !== null;
    // A handle that could not be verified may be one of the list, on a bad day.
    if (may || id?.handle) this.known.set(did, { may, until: now + REMEMBER_MS });
    return may;
  }
}
