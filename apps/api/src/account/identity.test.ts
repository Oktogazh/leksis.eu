// Reading an account's identity (ADR-0025): documents served here, over real connections.

import assert from "node:assert/strict";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { gzipSync } from "node:zlib";
import { Secp256k1Keypair } from "@atproto/crypto";
import { AccountKeys, createPublicFetch, publicFetch } from "./identity";

const key = (await Secp256k1Keypair.create()).did();
const method = (did: string) => ({ id: `${did}#atproto`, type: "Multikey", controller: did, publicKeyMultibase: key.slice("did:key:".length) });
const document = (did: string, more: object = {}) => ({
  "@context": ["https://www.w3.org/ns/did/v1"],
  id: did,
  alsoKnownAs: ["at://someone.test"],
  verificationMethod: [method(did)],
  service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: "https://pds.test" }],
  ...more,
});

/** What each site answers. Not listed: nothing, ever. */
const sites = new Map<string, (res: ServerResponse) => void>();
let asked = 0;
const server = createServer((req, res) => {
  asked++;
  sites.get(decodeURIComponent(req.url!.slice(1)))?.(res);
});
await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
after(() => {
  server.closeAllConnections();
  server.close();
});
/** The network, with every site on the server above. */
const network = ((input: Request | URL | string, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const name = url.hostname === "plc.directory" ? decodeURIComponent(url.pathname.slice(1)) : url.hostname;
  return fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/${encodeURIComponent(name)}`, {
    redirect: init?.redirect,
    signal: init?.signal ?? (input instanceof Request ? input.signal : null),
  });
}) as typeof fetch;
const json = (body: unknown) => (res: ServerResponse) => void res.end(JSON.stringify(body));
const keys = () => new AccountKeys({ fetch: network });

test("the key of an ordinary document, on a site or in the directory", async () => {
  const web = "did:web:good.test";
  const plc = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa";
  sites.set("good.test", json(document(web)));
  sites.set(plc, json(document(plc, { verificationMethod: [{ id: "#other" }, { ...method(plc), id: "#atproto" }] })));
  const k = keys();
  assert.equal(await k.resolveAtprotoKey(web), key);
  assert.equal(await k.resolveAtprotoKey(plc), key);
  const before = asked;
  assert.equal(await k.resolveAtprotoKey(web), key);
  assert.equal(asked, before, "remembered");
});

test("a large document of the directory is read, and only its key is kept", async () => {
  const did = "did:plc:bbbbbbbbbbbbbbbbbbbbbbbb";
  sites.set(did, json(document(did, { alsoKnownAs: Array.from({ length: 1000 }, (_, i) => `at://name-${i}.example.test`) })));
  const k = keys();
  assert.equal(await k.resolveAtprotoKey(did), key);
  assert.deepEqual(Object.keys((await k.resolve(did))!), ["id", "verificationMethod"]);
});

test("a document that is too large is refused, compressed or not", async () => {
  const did = "did:web:large.test";
  const text = JSON.stringify(document(did, { alsoKnownAs: ["a".repeat(70_000)] }));
  sites.set("large.test", (res) => void res.end(text));
  await assert.rejects(keys().resolveAtprotoKey(did));
  sites.set("large.test", (res) => void res.writeHead(200, { "content-encoding": "gzip" }).end(gzipSync(text)));
  await assert.rejects(keys().resolveAtprotoKey(did));
});

test("a document without a usable key, or of another account, is refused", async () => {
  const did = "did:web:odd.test";
  const long = { ...method(did), publicKeyMultibase: `z${"2".repeat(60_000)}` };
  for (const body of [null, 1, [], {}, document("did:web:good.test"), document(did, { verificationMethod: {} }), document(did, { verificationMethod: Array(20_000).fill(0) }), document(did, { verificationMethod: [null, long] })]) {
    sites.set("odd.test", json(body));
    await assert.rejects(keys().resolveAtprotoKey(did));
  }
});

test("lookups end in time, and those of slow sites are counted apart", async () => {
  sites.set("drip.test", (res) => {
    const drip = setInterval(() => res.write(" "), 100);
    res.on("close", () => clearInterval(drip));
  });
  const plc = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa";
  const k = keys();
  const start = Date.now();
  const waiting = Array.from({ length: 30 }, (_, i) => k.resolveAtprotoKey(i ? `did:web:silent${i}.test` : "did:web:drip.test"));
  const all = Promise.allSettled(waiting);
  await assert.rejects(waiting[29]!, /too many lookups/);
  assert.equal(await k.resolveAtprotoKey(plc), key);
  assert.ok(Date.now() - start < 1_500, "neither waited");
  assert.equal((await all).filter((r) => r.status === "rejected").length, 30);
  assert.ok(Date.now() - start < 4_500, "all ended");
  assert.equal(await k.resolveAtprotoKey("did:web:good.test"), key, "and there is room again");
});

test("only public addresses are fetched", async () => {
  for (const url of ["http://good.test/", "https://127.0.0.1/", "https://2130706433/", "https://[::1]/", "https://good.test:8529/"]) {
    const before = asked;
    await assert.rejects(createPublicFetch(network)(url, { redirect: "follow" }), url);
    assert.equal(asked, before, url);
  }
  // A name is checked where it leads, when connecting.
  await assert.rejects(publicFetch("https://localhost/", { redirect: "follow" }));
});
