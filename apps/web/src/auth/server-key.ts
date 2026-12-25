// Logging in with the server's key (ADR-0036). An account's server ends the sessions of an app without a key of its own
// after two weeks at most. The key stays on our server, which signs a short statement each time a session is opened or
// renewed; the session itself never leaves the browser.

import { Key, Keyset, type OAuthClient, type SignedJwt } from "@atproto/oauth-client-browser";
import { CLIENT_ASSERTION_PATH, LOGIN_KEY_ID, type ClientAssertionResponse } from "@leksis/types";

const TIMEOUT_MS = 15_000;

/** Our key as one browser sees it: it signs by asking the server, with a proof of the browser's own key. */
class ServerKey extends Key {
  constructor(private readonly site: string, private readonly browserKey?: Key) {
    super({ kty: "EC", crv: "P-256", x: "", y: "", alg: "ES256", kid: LOGIN_KEY_ID } as Key["jwk"]);
  }

  /** Good for signing. */
  override get isPrivate(): boolean {
    return true;
  }

  async createJwt(_: unknown, payload: { aud?: unknown }): Promise<SignedJwt> {
    const { browserKey } = this;
    if (!browserKey) throw new Error("no browser key to sign for");
    const address = this.site + CLIENT_ASSERTION_PATH;
    const proof = await browserKey.createJwt(
      { alg: browserKey.algorithms[0]!, typ: "dpop+jwt", jwk: browserKey.bareJwk } as Parameters<Key["createJwt"]>[0],
      { iat: Math.floor(Date.now() / 1000), jti: crypto.randomUUID(), htm: "POST", htu: address },
    );
    const res = await fetch(address, {
      method: "POST",
      headers: { "Content-Type": "application/json", DPoP: proof },
      body: JSON.stringify({ aud: payload.aud }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`POST ${CLIENT_ASSERTION_PATH} failed: ${res.status}`);
    return ((await res.json()) as ClientAssertionResponse).client_assertion as SignedJwt;
  }

  verifyJwt(): never {
    throw new Error("the server's key only signs");
  }
}

/** The parts of a client that hold what it logs in with. The library does not let a browser say it, so it is set afterwards. */
type Inside = {
  clientMetadata: OAuthClient["clientMetadata"];
  keyset?: Keyset;
  serverFactory: { clientMetadata: OAuthClient["clientMetadata"]; keyset?: Keyset; fromMetadata: OAuthClient["serverFactory"]["fromMetadata"] };
};

/** What the library accepts from a browser: the same description, without the key. */
export function withoutKey<M extends object>(metadata: M) {
  const { jwks_uri, token_endpoint_auth_signing_alg, ...rest } = metadata as M & { jwks_uri?: string; token_endpoint_auth_signing_alg?: string };
  void jwks_uri;
  void token_endpoint_auth_signing_alg;
  return { ...rest, token_endpoint_auth_method: "none" as const };
}

/** Makes `client`, built `withoutKey`, log in with the key of `site`. Sessions opened before are renewed with it too. */
export function withServerKey<C extends OAuthClient>(client: C, metadata: object, site: string): C {
  const inside = client as unknown as Inside;
  const { jwks_uri, token_endpoint_auth_signing_alg, token_endpoint_auth_method } = metadata as Partial<OAuthClient["clientMetadata"]>;
  const described = { ...client.clientMetadata, jwks_uri, token_endpoint_auth_signing_alg, token_endpoint_auth_method } as OAuthClient["clientMetadata"];
  inside.clientMetadata = described;
  inside.keyset = new Keyset([new ServerKey(site)]);

  const { serverFactory } = inside;
  const { fromMetadata } = serverFactory;
  serverFactory.clientMetadata = described;
  // Each session has a key of the browser's: the signature is asked for with that one. "none": it was opened before.
  serverFactory.fromMetadata = function (server, method, browserKey) {
    const own = Object.create(serverFactory, { keyset: { value: new Keyset([new ServerKey(site, browserKey)]) } }) as OAuthClient["serverFactory"];
    return fromMetadata.call(own, server, method?.method === "private_key_jwt" ? method : { method: "private_key_jwt", kid: LOGIN_KEY_ID }, browserKey);
  };
  return client;
}
