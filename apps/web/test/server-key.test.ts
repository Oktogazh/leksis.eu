// Logging in with the server's key (ADR-0036): the library's client in front of an account's server that checks the
// signatures as real ones do, and of our API's own routes.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { calculateJwkThumbprint, createLocalJWKSet, decodeProtectedHeader, jwtVerify } from "jose";
import { OAuthClient, WebcryptoKey, type OAuthClientMetadataInput } from "@atproto/oauth-client-browser";
import metadata from "../src/auth/client-metadata.json";
import { withServerKey, withoutKey } from "../src/auth/server-key";
import { newSecret, signingKey } from "../../api/src/oauth/key";
import { oauthRoutes } from "../../api/src/oauth/routes";

const SITE = "https://leksis.eu";
const PDS = "https://pds.example";
const DID = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa";
const key = await signingKey("leksis-1", await newSecret());
const api = oauthRoutes({ get: async () => key });
const jwks = createLocalJWKSet({ keys: [key.jwk] });

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
// The library opens a channel between tabs when it is loaded, which would keep the test running.
after(() => setTimeout(() => process.exit(), 200).unref());
let down = false;
/** What the account's server was asked, once the signature was found good. */
const asked: Record<string, string>[] = [];

async function web(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const req = new Request(input, init);
  const url = new URL(req.url);
  if (url.origin === SITE) return down ? new Response("", { status: 502 }) : api.request(url.pathname.replace("/api/oauth", ""), { method: req.method, headers: req.headers, body: await req.text() });
  if (url.host === "plc.directory")
    return json({ id: DID, alsoKnownAs: ["at://a.example"], service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: PDS }] });
  if (url.pathname === "/.well-known/oauth-protected-resource") return json({ resource: PDS, authorization_servers: [PDS] });
  if (url.pathname === "/.well-known/oauth-authorization-server")
    return json({
      issuer: PDS, authorization_endpoint: `${PDS}/authorize`, token_endpoint: `${PDS}/token`, pushed_authorization_request_endpoint: `${PDS}/par`, require_pushed_authorization_requests: true,
      token_endpoint_auth_methods_supported: ["none", "private_key_jwt"], token_endpoint_auth_signing_alg_values_supported: ["ES256"], dpop_signing_alg_values_supported: ["ES256"],
      response_types_supported: ["code"], client_id_metadata_document_supported: true, scopes_supported: ["atproto"],
    });
  if (url.pathname === "/par" || url.pathname === "/token") {
    const body = Object.fromEntries(new URLSearchParams(await req.text()));
    const browser = await calculateJwkThumbprint(decodeProtectedHeader(req.headers.get("DPoP")!).jwk!);
    const { payload } = await jwtVerify(body.client_assertion ?? "", jwks, { issuer: metadata.client_id, subject: metadata.client_id, audience: PDS });
    assert.deepEqual(payload.cnf, { jkt: browser });
    asked.push({ path: url.pathname, ...body });
    if (url.pathname === "/par") return json({ request_uri: "urn:x", expires_in: 60 }, 201);
    return json({ access_token: "new", refresh_token: "next", token_type: "DPoP", expires_in: 3600, scope: "atproto transition:generic", sub: DID });
  }
  throw new Error(`unexpected ${req.url}`);
}

/** As a browser makes it. */
const browserKey = async () =>
  WebcryptoKey.fromKeypair((await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"])) as CryptoKeyPair, crypto.randomUUID());

function start(session?: object) {
  globalThis.fetch = web as typeof fetch;
  const store = <V>(kept = new Map<string, V>()) => ({ kept, get: async (k: string) => kept.get(k), set: async (k: string, v: V) => void kept.set(k, v), del: async (k: string) => void kept.delete(k) });
  const sessions = store<Record<string, unknown>>(new Map(session ? [[DID, session as Record<string, unknown>]] : []));
  const client = new OAuthClient({
    clientMetadata: withoutKey(metadata) as OAuthClientMetadataInput, responseMode: "fragment", handleResolver: { resolve: async () => DID as never }, fetch: web as typeof fetch,
    stateStore: store() as never, sessionStore: sessions as never,
    runtimeImplementation: {
      createKey: browserKey,
      getRandomValues: (n) => crypto.getRandomValues(new Uint8Array(n)),
      digest: async (bytes, { name }) => new Uint8Array(await crypto.subtle.digest(name.replace("sha", "SHA-"), bytes as BufferSource)),
      requestLock: (_, fn) => fn(),
    },
  });
  return { client: withServerKey(client, metadata, SITE), sessions };
}
const old = async (authMethod: unknown) => ({
  dpopKey: await browserKey(), authMethod,
  tokenSet: { iss: PDS, sub: DID, aud: PDS, scope: "atproto transition:generic", access_token: "old", refresh_token: "first", token_type: "DPoP", expires_at: new Date(0).toISOString() },
});

test("logging in is asked for with the key", async () => {
  asked.length = 0;
  const url = await start().client.authorize("a.example");
  assert.equal(url.origin, PDS);
  assert.deepEqual(asked.map((a) => a.path), ["/par"]);
});

for (const [what, method] of [["opened before the key", { method: "none" }], ["opened with the key", { method: "private_key_jwt", kid: "leksis-1" }]] as const)
  test(`a session ${what} is renewed with it, without a new login`, async () => {
    asked.length = 0;
    const { client, sessions } = start(await old(method));
    assert.equal((await client.restore(DID)).did, DID);
    assert.deepEqual(asked.map((a) => [a.path, a.grant_type, a.refresh_token]), [["/token", "refresh_token", "first"]]);
    const kept = sessions.kept.get(DID) as { authMethod: unknown; tokenSet: { refresh_token: string } };
    assert.deepEqual([kept.authMethod, kept.tokenSet.refresh_token], [{ method: "private_key_jwt", kid: "leksis-1" }, "next"]);
  });

test("our server down: the session is kept, and renewed later", async () => {
  const { client, sessions } = start(await old({ method: "none" }));
  down = true;
  await assert.rejects(client.restore(DID));
  assert.ok(sessions.kept.has(DID));
  down = false;
  assert.equal((await client.restore(DID)).did, DID);
});
