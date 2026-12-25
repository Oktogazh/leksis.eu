// Signing for the login. The key in the database itself: OAUTH_TEST_DB=leksis_oauth_test, a scratch database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Database } from "arangojs";
import { SignJWT, calculateJwkThumbprint, createLocalJWKSet, exportJWK, generateKeyPair, jwtVerify } from "jose";
import { CLIENT_ASSERTION_PATH, LOGIN_KEY_ID } from "@leksis/types";
import { LOGIN_KEY_COLLECTION, LoginKey, newSecret, signingKey } from "./key";
import { CLIENT_ID, oauthRoutes } from "./routes";

const key = await signingKey(LOGIN_KEY_ID, await newSecret());
const app = oauthRoutes({ get: async () => key });
const browser = await generateKeyPair("ES256");
const jwk = await exportJWK(browser.publicKey);
const now = () => Math.floor(Date.now() / 1000);
const proof = (claims = {}, typ = "dpop+jwt", sign = browser.privateKey) =>
  new SignJWT({ htm: "POST", htu: `https://leksis.eu${CLIENT_ASSERTION_PATH}`, jti: "a", iat: now(), ...claims }).setProtectedHeader({ alg: "ES256", typ, jwk }).sign(sign);
const ask = (aud: unknown, DPoP: string) => app.request("/client-assertion", { method: "POST", headers: { DPoP }, body: JSON.stringify({ aud }) });

test("the published key has no private part, and checks what is signed for one server and one browser", async () => {
  const jwks = await (await app.request("/jwks.json")).json();
  assert.deepEqual(Object.keys(jwks.keys[0]).sort(), ["alg", "crv", "kid", "kty", "use", "x", "y"]);
  const res = await ask("https://pds.example", await proof());
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  const { client_assertion } = await res.json();
  const { payload, protectedHeader } = await jwtVerify(client_assertion, createLocalJWKSet(jwks), { audience: "https://pds.example", issuer: CLIENT_ID, subject: CLIENT_ID });
  assert.equal(protectedHeader.kid, LOGIN_KEY_ID);
  assert.equal(payload.exp! - payload.iat!, 60);
  assert.deepEqual(payload.cnf, { jkt: await calculateJwkThumbprint(jwk) });
  assert.ok(payload.jti);
});

test("nothing is signed without a good proof, nor for something that is no server", async () => {
  const other = (await generateKeyPair("ES256")).privateKey;
  for (const bad of ["", "x.y.z", await proof({ htm: "GET" }), await proof({ htu: "https://evil.example/api/oauth/client-assertion" }), await proof({ iat: now() - 900 }),
    await proof({ iat: now() + 900 }), await proof({}, "jwt"), await proof({}, "dpop+jwt", other)])
    assert.equal((await ask("https://pds.example", bad)).status, 401);
  for (const aud of [undefined, 5, "", "pds.example", "http://pds.example", "https://pds.example/", "https://pds.example/path", ["https://pds.example"], `https://${"a".repeat(400)}.example`])
    assert.equal((await ask(aud, await proof())).status, 400);
});

test("without the database, an answer that may be asked for again", async () => {
  const down = oauthRoutes({ get: async () => { throw new Error("down"); } });
  assert.equal((await down.request("/jwks.json")).status, 503);
});

test("one key, whoever asks first, and the same after a restart", { skip: !process.env.OAUTH_TEST_DB }, async () => {
  const name = process.env.OAUTH_TEST_DB!;
  assert.match(name, /_test$/);
  const auth = { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" };
  const server = new Database({ url: process.env.ARANGO_URL ?? "http://127.0.0.1:8529", auth });
  if (!(await server.database(name).exists())) await server.createDatabase(name);
  const db = server.database(name);
  try {
    const keys = await Promise.all(Array.from({ length: 6 }, () => new LoginKey(db).get()));
    keys.push(await new LoginKey(db).get());
    assert.equal(new Set(keys.map((k) => k.jwk.x)).size, 1);
    assert.equal((await db.collection(LOGIN_KEY_COLLECTION).count()).count, 1);
  } finally {
    await server.dropDatabase(name);
  }
});
