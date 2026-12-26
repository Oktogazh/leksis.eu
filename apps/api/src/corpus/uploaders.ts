// Who may upload corpora (ADR-0022 §10): for now Alan and the accounts hosted
// on Leksis's own PDS. The list is configuration — `CORPUS_UPLOADERS`, comma-separated
// entries, each a handle, a DID, or `pds:<origin>` for every account that PDS hosts — with
// the default below when the variable is unset.
//
// An account counts as hosted on a PDS of the list only when that PDS confirms it.

import { Resolver } from "node:dns/promises";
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
  /** The account's PDS as its DID document names it. `isHostedOn` confirms it. */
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

type Fetch = typeof fetch;

/** What a PDS answers for an account it does not serve. */
const NOT_SERVED = new Set(["RepoNotFound", "RepoDeactivated", "RepoSuspended", "RepoTakendown"]);

/** Whether the PDS at `origin` hosts this account and serves it now, by its own word. Throws when it gives no clear answer. */
export async function isHostedOn(origin: string, did: string, fetchFn: Fetch = publicFetch): Promise<boolean> {
  const r = await fetchFn(`${origin}/xrpc/com.atproto.sync.getRepoStatus?did=${encodeURIComponent(did)}`, { redirect: "error" });
  const body = (await r.json()) as { did?: unknown; active?: unknown; error?: unknown } | null;
  if (r.status === 400 && NOT_SERVED.has(String(body?.error))) return false;
  if (r.status === 200 && body?.did === did && typeof body.active === "boolean") return body.active;
  throw new Error(`${origin}: no clear answer about ${did} (HTTP ${r.status})`);
}

/**
 * Why an identity is allowed, or null when it is not. Only an account that the list does not name, and that
 * declares a PDS of the list, is asked about, at the address the list gives. Throws when that PDS cannot say.
 */
export async function allowedBecause(id: UploaderIdentity, list: AllowList, isHosted: typeof isHostedOn = isHostedOn): Promise<string | null> {
  if (list.dids.has(id.did.toLowerCase())) return `DID ${id.did} is on the allow-list`;
  if (id.handle && list.handles.has(id.handle.toLowerCase())) return `handle ${id.handle} is on the allow-list`;
  const declared = id.pds && URL.canParse(id.pds) ? new URL(id.pds).origin : null;
  const origin = [...list.pdsOrigins].find((o) => o === declared);
  return origin && (await isHosted(origin, id.did)) ? `account hosted on ${origin}` : null;
}

const DNS_TIMEOUT_MS = 2_000;
const DNS_TRIES = 2;
const DNS_MAX_MS = 5_000;

/** The TXT records of a name, or a failure in five seconds at most. `servers`: the machine's own by default. */
export async function lookupTxt(name: string, servers?: string[]): Promise<string[][]> {
  const resolver = new Resolver({ timeout: DNS_TIMEOUT_MS, tries: DNS_TRIES });
  if (servers) resolver.setServers(servers);
  // Each server of the machine has its own tries: together, they could take longer.
  const end = setTimeout(() => resolver.cancel(), DNS_MAX_MS);
  try {
    return await resolver.resolveTxt(name);
  } finally {
    clearTimeout(end);
  }
}

async function handleToDid(handle: string, fetchFn: Fetch): Promise<string | null> {
  try {
    const txt = await lookupTxt(`_atproto.${handle}`);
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

/** For the import commands: the verified uploader and why it is allowed. Throws, with what to say, when it is not. */
export async function admitUploader(
  handleOrDid: string,
  fetchFn: Fetch = publicFetch,
  list: AllowList = parseAllowList(),
): Promise<{ identity: UploaderIdentity; because: string }> {
  const identity = await resolveUploader(handleOrDid, fetchFn);
  const who = `${handleOrDid} (${identity.did}, PDS ${identity.pds})`;
  const because = await allowedBecause(identity, list, (origin, did) => isHostedOn(origin, did, fetchFn)).catch((err: unknown) => {
    throw new Error(`cannot check now that ${who} is hosted there, try again: ${(err as Error).message}`);
  });
  if (!because) throw new Error(`${who} is not on the allow-list, or its PDS does not confirm that it hosts it`);
  return { identity, because };
}

const REMEMBER_MS = 10 * 60_000;
/** Accounts looked up at once. */
export const MAX_ACCOUNT_LOOKUPS = 20;

/** The same rule for what is uploaded in the app: whether an account, already verified, is on the list. */
export class Uploaders {
  private known = new Map<string, { may: boolean; until: number }>();
  private running = 0;

  constructor(
    private resolve: (account: string) => Promise<UploaderIdentity> = (account) => resolveUploader(account),
    private list: () => AllowList = parseAllowList,
    private isHosted: typeof isHostedOn = isHostedOn,
  ) {}

  /** The account of a handle or a DID. Throws when there is none, or when it cannot be known now. */
  identify(handleOrDid: string): Promise<UploaderIdentity> {
    return this.resolve(handleOrDid);
  }

  /** Throws when it cannot be known now. */
  async may(did: string): Promise<boolean> {
    const now = Date.now();
    for (const [k, v] of this.known) if (v.until <= now) this.known.delete(k);
    const known = this.known.get(did);
    if (known) return known.may;
    if (this.running >= MAX_ACCOUNT_LOOKUPS) throw new Error("too many lookups at once, try again");
    this.running++;
    try {
      return await this.lookUp(did);
    } finally {
      this.running--;
    }
  }

  private async lookUp(did: string): Promise<boolean> {
    const id = await this.resolve(did).catch((err: unknown) => {
      if (err instanceof UnknownAccount) return null;
      throw err;
    });
    const may = id !== null && (await allowedBecause(id, this.list(), this.isHosted)) !== null;
    // A handle that could not be verified may be one of the list, on a bad day.
    if (may || id?.handle) this.known.set(did, { may, until: Date.now() + REMEMBER_MS });
    return may;
  }
}
