// Which account is calling (ADR-0025): the one place where the API believes a DID.
//
// The browser asks its own PDS for a short-lived token, signed with the account's key, naming this
// service (`aud`) and one method (`lxm`). `verifyJwt` checks audience, method, expiry and signature
// against the key of the account's DID document. On top of it, here: only a plain account DID, a
// short life, and one use per token.
//
// A token is never logged: errors say what was wrong with it, not what it was.

import { createHash } from "node:crypto";
import { DidNotFoundError, DidResolver, MemoryCache } from "@atproto/identity";
import { AuthRequiredError, verifyJwt } from "@atproto/xrpc-server";
import { LEKSIS_SERVICE_DID, type AccountMethod } from "@leksis/types";

const MINUTE = 60_000;
/** A PDS gives a token one minute by default. One that lives much longer is not ours. */
const MAX_LIFE_MS = 5 * MINUTE;
const MAX_LENGTH = 4_000;
const DID_RE = /^did:(?:plc:[a-z2-7]{24}|web:[a-z0-9.-]+)$/;

export class AccountError extends Error {
  constructor(
    public status: 401 | 503,
    message: string,
  ) {
    super(message);
  }
}

export interface DidKeys {
  resolveAtprotoKey(did: string, forceRefresh?: boolean): Promise<string>;
}

/** DID documents from the public directory, kept for ten minutes to an hour. */
function publicKeys(): DidKeys {
  // For a stand-in PDS in development (scripts/stand-in-pds.mjs). Never read in production.
  const dev = process.env.NODE_ENV === "production" ? undefined : process.env.DEV_PLC_URL;
  return new DidResolver({ ...(dev ? { plcUrl: dev } : {}), didCache: new MemoryCache(10 * MINUTE, 60 * MINUTE) });
}

export class AccountVerifier {
  /** Tokens already used, by the hash of what was signed, until they expire. */
  private used = new Map<string, number>();

  constructor(private keys: DidKeys = publicKeys()) {}

  /** The DID of the account whose PDS signed this `Authorization` header for this method. */
  async verify(authorization: string | undefined, method: AccountMethod): Promise<string> {
    const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(authorization ?? "")?.[1];
    if (!token || token.length > MAX_LENGTH) throw new AccountError(401, "log in to do this");

    let payload: Awaited<ReturnType<typeof verifyJwt>>;
    try {
      payload = await verifyJwt(token, LEKSIS_SERVICE_DID, method, async (iss, refresh) => {
        // `did#service` would be signed by another key than the account's.
        if (!DID_RE.test(iss)) throw new AccountError(401, "not an account");
        try {
          return await this.keys.resolveAtprotoKey(iss, refresh);
        } catch (err) {
          if (err instanceof DidNotFoundError) throw new AccountError(401, "unknown account");
          throw new AccountError(503, "the account's identity cannot be read now, try again");
        }
      });
    } catch (err) {
      if (err instanceof AccountError) throw err;
      if (err instanceof AuthRequiredError) throw new AccountError(401, err.message);
      throw new AccountError(401, "malformed token");
    }

    const now = Date.now();
    const exp = payload.exp * 1000;
    // Checked again: reading the key may have taken a while.
    if (!(exp > now)) throw new AccountError(401, "jwt expired");
    if (exp > now + MAX_LIFE_MS) throw new AccountError(401, "the token lives too long");
    // The signed part, not the signature: one message can have two valid signatures.
    const id = createHash("sha256").update(token.slice(0, token.lastIndexOf("."))).digest("base64url");
    for (const [k, until] of this.used) if (until <= now) this.used.delete(k);
    if (this.used.has(id)) throw new AccountError(401, "this token was already used");
    this.used.set(id, exp);
    return payload.iss;
  }
}
