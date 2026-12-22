// Who may be believed (ADR-0025): tokens signed with keys made here, against DID documents made here.

import assert from "node:assert/strict";
import { test } from "node:test";
import { P256Keypair, Secp256k1Keypair, type Keypair } from "@atproto/crypto";
import { DidResolver } from "@atproto/identity";
import { createServiceJwt } from "@atproto/xrpc-server";
import { ACCOUNT_METHODS, LEKSIS_SERVICE_DID } from "@leksis/types";
import { AccountError, AccountVerifier } from "./verify";

const ALICE = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa";
const BOB = "did:plc:bbbbbbbbbbbbbbbbbbbbbbbb";
const METHOD = ACCOUNT_METHODS.getLesson;

const keys = new Map<string, Keypair>([
  [ALICE, await Secp256k1Keypair.create()],
  [BOB, await P256Keypair.create()],
]);
let down = false;
let asked = 0;
/** A directory holding the two accounts, read through the real resolver. */
const directory = (async (url: URL | string) => {
  asked++;
  if (down) throw new Error("unreachable");
  const did = decodeURIComponent(new URL(url).pathname.slice(1));
  const key = keys.get(did);
  if (!key) return new Response("{}", { status: 404 });
  return Response.json({
    id: did,
    alsoKnownAs: ["at://someone.test"],
    verificationMethod: [{ id: `${did}#atproto`, type: "Multikey", controller: did, publicKeyMultibase: key.did().slice("did:key:".length) }],
    service: [],
  });
}) as typeof fetch;
const verifier = () => new AccountVerifier(new DidResolver({ fetch: directory }));

const now = () => Math.floor(Date.now() / 1000);
type Claims = Partial<Parameters<typeof createServiceJwt>[0]>;
const token = async (claims: Claims = {}) =>
  `Bearer ${await createServiceJwt({ iss: ALICE, aud: LEKSIS_SERVICE_DID, lxm: METHOD, keypair: keys.get(claims.iss ?? ALICE)!, ...claims } as Parameters<typeof createServiceJwt>[0])}`;
const refused = (header: string | undefined, message: RegExp, status = 401, v = verifier()) =>
  assert.rejects(v.verify(header, METHOD), (err: unknown) => {
    assert.ok(err instanceof AccountError, String(err));
    assert.equal(err.status, status);
    assert.match(err.message, message);
    if (header) assert.ok(!err.message.includes(header.slice(-20)), "a token in a message");
    return true;
  });

test("a token signed by the account is believed, with either kind of key", async () => {
  assert.equal(await verifier().verify(await token(), METHOD), ALICE);
  assert.equal(await verifier().verify(await token({ iss: BOB }), METHOD), BOB);
});

test("no token, or something else in its place", async () => {
  for (const h of [undefined, "", "Bearer", "Bearer x", "Basic a.b.c", "Bearer a.b.c", `Bearer ${"a".repeat(5000)}.b.c`, ALICE]) {
    await refused(h, /log in|malformed/);
  }
});

test("expired, or living too long", async () => {
  await refused(await token({ exp: now() - 5 }), /expired/);
  await refused(await token({ exp: now() + 3600 }), /too long/);
});

test("for another service, another method, or no method", async () => {
  await refused(await token({ aud: "did:web:example.com" }), /audience/);
  await refused(await token({ lxm: "eu.leksis.course.other" }), /method/);
  await refused(await token({ lxm: null }), /method/);
});

test("signed by someone else, or changed after signing", async () => {
  await refused(await token({ keypair: keys.get(BOB)! }), /signature/);
  await refused(await token({ keypair: await Secp256k1Keypair.create() }), /signature/);
  const [head, , sig] = (await token({ iss: BOB })).split(".");
  const claims = Buffer.from(JSON.stringify({ iss: ALICE, aud: LEKSIS_SERVICE_DID, lxm: METHOD, exp: now() + 60 })).toString("base64url");
  await refused([head, claims, sig].join("."), /signature/);
  const none = Buffer.from(JSON.stringify({ typ: "JWT", alg: "none" })).toString("base64url");
  await refused(`Bearer ${none}.${claims}.${sig}`, /signature/);
});

test("a token is used once, even by two requests at the same time", async () => {
  const v = verifier();
  const t = await token();
  const both = await Promise.allSettled([v.verify(t, METHOD), v.verify(t, METHOD)]);
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  await refused(t, /already used/, 401, v);
  assert.equal(await v.verify(await token(), METHOD), ALICE);
});

test("an unknown account, a service of an account, an address that is not an account", async () => {
  await refused(await token({ iss: "did:plc:cccccccccccccccccccccccc", keypair: keys.get(ALICE)! }), /unknown account/);
  for (const iss of [`${ALICE}#atproto_labeler`, "did:web:127.0.0.1%3A8529", "did:key:zQ3sh"]) {
    const before = asked;
    await refused(await token({ iss, keypair: keys.get(ALICE)! }), /not an account|not a valid did/);
    assert.equal(asked, before, "nothing is fetched for it");
  }
});

test("a new key is found; a directory that is down is not a refusal", async () => {
  const v = verifier();
  assert.equal(await v.verify(await token(), METHOD), ALICE);
  const old = keys.get(ALICE)!;
  keys.set(ALICE, await Secp256k1Keypair.create());
  assert.equal(await v.verify(await token(), METHOD), ALICE);
  await refused(await token({ keypair: old }), /signature/, 401, v);
  down = true;
  await refused(await token(), /try again/, 503);
  down = false;
});
