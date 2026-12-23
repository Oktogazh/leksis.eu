// Reading the public identity of an account: its DID document, and the addresses it names. All of
// it is written by others, so every lookup has a bounded size, time and number, and stays on the
// public internet.

import { createSafeFetch } from "@atproto-labs/fetch-node";
import { DidResolver, MemoryCache, PoorlyFormattedDidDocumentError, type DidDocument } from "@atproto/identity";

const MINUTE = 60_000;
/** Real documents hold one or two kB; the largest the public directory accepts, about ten. */
const MAX_DOCUMENT_BYTES = 64 * 1024;
const MAX_FETCH_MS = 5_000;
/** An account's public key is written in about 50 characters, 90 in the oldest form. */
const MAX_KEY_LENGTH = 200;
/** Lookups under way at once. Counted apart: accounts of the public directory do not wait for other sites. */
const MAX_LOOKUPS = { directory: 100, sites: 20 };

/** `fetch` for an address given by someone else: https, a public host, a bounded answer. Say what to do with redirects. */
export const createPublicFetch = (fetchFn: typeof fetch = globalThis.fetch) =>
  createSafeFetch({ fetch: fetchFn, allowIpHost: false, responseMaxSize: MAX_DOCUMENT_BYTES, timeout: MAX_FETCH_MS }) as unknown as typeof fetch;

export const publicFetch = createPublicFetch();

/** The keys accounts sign with, from their DID documents, kept for ten minutes to an hour. */
export class AccountKeys extends DidResolver {
  private running = { directory: 0, sites: 0 };

  constructor({ plcUrl, fetch: fetchFn = globalThis.fetch }: { plcUrl?: string; fetch?: typeof fetch } = {}) {
    super({
      ...(plcUrl ? { plcUrl } : {}),
      fetch: fetchFn,
      safeFetch: createPublicFetch(fetchFn),
      didCache: new MemoryCache(10 * MINUTE, 60 * MINUTE),
    });
  }

  override async resolveNoCheck(did: string): Promise<unknown> {
    const lane = did.startsWith("did:plc:") ? "directory" : "sites";
    if (this.running[lane] >= MAX_LOOKUPS[lane]) throw new Error("too many lookups at once");
    this.running[lane]++;
    try {
      return await super.resolveNoCheck(did);
    } finally {
      this.running[lane]--;
    }
  }

  /** Only the signing key is read, so only it is checked and kept, whatever else the document holds. */
  override validateDidDoc(did: string, val: unknown): DidDocument {
    const doc = val as { id?: unknown; verificationMethod?: unknown } | null;
    const methods: unknown[] = doc?.id === did && Array.isArray(doc.verificationMethod) ? doc.verificationMethod : [];
    const key = methods.find((m) => {
      const id = (m as { id?: unknown } | null)?.id;
      return id === "#atproto" || id === `${did}#atproto`;
    }) as { type?: unknown; publicKeyMultibase?: unknown } | undefined;
    const { type, publicKeyMultibase } = key ?? {};
    if (typeof type !== "string" || typeof publicKeyMultibase !== "string" || publicKeyMultibase.length > MAX_KEY_LENGTH) {
      throw new PoorlyFormattedDidDocumentError(did, val);
    }
    return { id: did, verificationMethod: [{ id: "#atproto", type, controller: did, publicKeyMultibase }] };
  }
}
