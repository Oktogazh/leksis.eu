// The private key of Leksis as a login client (ADR-0036). Made by the API the first time it is needed and kept in the
// database, which only the API reaches: there is nothing to set on the server. Without it, every session ends.

import type { Database } from "arangojs";
import { exportJWK, generateKeyPair, importJWK, type JWK, type KeyLike } from "jose";
import { LOGIN_KEY_ID } from "@leksis/types";

export const LOGIN_KEY_COLLECTION = "loginKeys";

export interface SigningKey {
  kid: string;
  sign: KeyLike;
  /** Published, without the private part. */
  jwk: JWK;
}

export async function signingKey(kid: string, secret: JWK): Promise<SigningKey> {
  const { kty, crv, x, y } = secret;
  return { kid, sign: (await importJWK(secret, "ES256")) as KeyLike, jwk: { kty, crv, x, y, kid, alg: "ES256", use: "sig" } as JWK };
}

export const newSecret = async (): Promise<JWK> => exportJWK((await generateKeyPair("ES256", { extractable: true })).privateKey);

export class LoginKey {
  private key: Promise<SigningKey> | null = null;
  /** `id`: which key. The one that signs the notifications (ADR-0043) is kept beside the login's. */
  constructor(private readonly db: Database, private readonly id: string = LOGIN_KEY_ID) {}

  get(): Promise<SigningKey> {
    if (!this.key) {
      this.key = this.load();
      // A failure is not kept: the next call tries again.
      this.key.catch(() => (this.key = null));
    }
    return this.key;
  }

  private async load(): Promise<SigningKey> {
    const col = this.db.collection(LOGIN_KEY_COLLECTION);
    if (!(await col.exists())) await col.create().catch(async (err) => { if (!(await col.exists())) throw err; });
    let doc = await col.document(this.id, { graceful: true });
    if (!doc) {
      // Two at once: the first one written is everybody's.
      await col.save({ _key: this.id, secret: await newSecret(), createdAt: new Date().toISOString() }, { overwriteMode: "ignore", waitForSync: true });
      doc = await col.document(this.id);
    }
    return signingKey(this.id, doc.secret as JWK);
  }
}
