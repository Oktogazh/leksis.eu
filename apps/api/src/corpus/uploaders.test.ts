// Who may upload (ADR-0022 §10): an account counts as hosted here only when our server confirms it.
// The directory and the servers are played by one local server, over real connections.

import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { createPublicFetch } from "../account/identity";
import { admitUploader, isHostedOn, lookupTxt, MAX_ACCOUNT_LOOKUPS, parseAllowList, resolveUploader, Uploaders } from "./uploaders";

const DID = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa";
const LISTED = "did:plc:bbbbbbbbbbbbbbbbbbbbbbbb";
const OURS = "https://pds.leksis.eu";
const list = parseAllowList(`pds:${OURS},${LISTED}`);

/** What our server answers. */
let answer: (res: ServerResponse) => void = () => undefined;
/** The PDS each account declares. */
let declared = OURS;
let asked: string[] = [];
const json = (status: number, body: unknown) => (res: ServerResponse) => void res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
const server = createServer((req, res) => {
  const url = new URL(decodeURIComponent(req.url!.slice(1)));
  if (url.hostname === "plc.directory") {
    return json(200, { alsoKnownAs: [], service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: declared }] })(res);
  }
  asked.push(url.href);
  answer(res);
});
await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
after(() => {
  server.closeAllConnections();
  server.close();
});
const network = createPublicFetch(((input: Request | URL | string, init?: RequestInit) => {
  const request = input instanceof Request ? input : null;
  return fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/${encodeURIComponent(request?.url ?? String(input))}`, {
    redirect: init?.redirect ?? request?.redirect,
    signal: init?.signal ?? request?.signal,
  });
}) as typeof fetch);

const inApp = (did = DID) =>
  new Uploaders((d) => resolveUploader(d, network), () => list, (origin, d) => isHostedOn(origin, d, network)).may(did);
const inCommand = (did = DID) => admitUploader(did, network, list);

test("hosted and served, by our server's own word: accepted", async () => {
  asked = [];
  answer = json(200, { did: DID, active: true, rev: "3mtmq7ys2iz22" });
  assert.equal(await inApp(), true);
  assert.equal((await inCommand()).because, `account hosted on ${OURS}`);
  const question = `${OURS}/xrpc/com.atproto.sync.getRepoStatus?did=${encodeURIComponent(DID)}`;
  assert.deepEqual(asked, [question, question]);
});

test("unknown to our server, deactivated, suspended or taken down: refused", async () => {
  const answers = [
    ...["RepoNotFound", "RepoDeactivated", "RepoSuspended", "RepoTakendown"].map((error) => json(400, { error, message: "no" })),
    ...["deactivated", "suspended", "takendown", "deleted"].map((status) => json(200, { did: DID, active: false, status })),
  ];
  for (answer of answers) {
    assert.equal(await inApp(), false);
    await assert.rejects(inCommand(), /not on the allow-list, or its PDS does not confirm/);
  }
});

test("no clear answer: neither accepted nor refused, to try again", async () => {
  const answers = [
    json(200, { did: LISTED, active: true }),
    json(200, { active: true }),
    json(200, { did: DID }),
    json(200, { did: DID, active: "true" }),
    json(200, null),
    json(400, { error: "InvalidRequest" }),
    json(403, { did: DID, active: true }),
    json(502, { did: DID, active: true }),
    json(200, { did: DID, active: true, more: "a".repeat(70_000) }),
    (res: ServerResponse) => void res.end("Forbidden"),
    (res: ServerResponse) => void res.writeHead(302, { location: "/elsewhere" }).end(),
    (res: ServerResponse) => void res.destroy(),
  ];
  for (answer of answers) {
    await assert.rejects(inApp());
    await assert.rejects(inCommand(), /cannot check now .* try again/);
  }
});

test("a server that never answers, or never ends, is given up on", { timeout: 20_000 }, async () => {
  answer = () => undefined;
  const silent = [assert.rejects(inApp()), assert.rejects(inCommand(), /try again/)];
  await new Promise((r) => setTimeout(r, 300));
  answer = (res) => void res.writeHead(200).write(`{"did":"${DID}",`);
  await Promise.all([...silent, assert.rejects(inApp()), assert.rejects(inCommand(), /try again/)]);
});

test("an account the list names, or that declares another server, is not asked about", async () => {
  asked = [];
  answer = (res) => void res.destroy();
  assert.equal(await inApp(LISTED), true);
  assert.match((await inCommand(LISTED)).because, /is on the allow-list/);
  for (declared of ["https://elsewhere.test", "https://pds.leksis.eu.elsewhere.test", "http://pds.leksis.eu", "not an address"]) {
    assert.equal(await inApp(), false, declared);
    await assert.rejects(inCommand(), /not on the allow-list/);
  }
  declared = OURS;
  assert.deepEqual(asked, []);
});

test("the answer is remembered, a failure is not", async () => {
  const uploaders = new Uploaders((d) => resolveUploader(d, network), () => list, (origin, d) => isHostedOn(origin, d, network));
  answer = (res) => void res.destroy();
  await assert.rejects(uploaders.may(DID));
  answer = json(200, { did: DID, active: true });
  asked = [];
  assert.deepEqual([await uploaders.may(DID), await uploaders.may(DID), asked.length], [true, true, 1]);
});

/** A name server that gives one TXT record after `delay` ms, or never answers. */
async function nameServer(delay: number | null) {
  const socket = createSocket("udp4");
  socket.on("message", (query, from) => {
    if (delay === null) return;
    const end = query.indexOf(0, 12) + 5;
    const text = Buffer.from(`did=${DID}`);
    const answer = Buffer.concat([
      query.subarray(0, 2), Buffer.from([0x81, 0x80, 0, 1, 0, 1, 0, 0, 0, 0]), query.subarray(12, end),
      Buffer.from([0xc0, 12, 0, 16, 0, 1, 0, 0, 0, 60, 0, text.length + 1, text.length]), text,
    ]);
    setTimeout(() => socket.send(answer, from.port, from.address), delay);
  });
  await new Promise<void>((ready) => socket.bind(0, "127.0.0.1", ready));
  return { address: `127.0.0.1:${socket.address().port}`, close: () => socket.close() };
}

test("names: a slow server is waited for, a silent one is given up on", { timeout: 20_000 }, async () => {
  const [slow, ...silent] = await Promise.all([nameServer(1_500), nameServer(null), nameServer(null), nameServer(null)]);
  try {
    assert.deepEqual(await lookupTxt("_atproto.someone.test", [slow!.address]), [[`did=${DID}`]]);
    const start = Date.now();
    await assert.rejects(lookupTxt("_atproto.someone.test", silent.map((s) => s.address)));
    assert.ok(Date.now() - start < 6_000);
  } finally {
    for (const s of [slow!, ...silent]) s.close();
  }
});

test("only so many accounts are looked up at once; one more is told to try again", async () => {
  let release = () => undefined as void;
  const gate = new Promise<void>((r) => (release = r));
  const uploaders = new Uploaders(async (did) => (await gate, { did, handle: "someone.test", pds: OURS }), () => list, async () => true);
  const waiting = Array.from({ length: MAX_ACCOUNT_LOOKUPS }, (_, i) => uploaders.may(`did:plc:${i}`));
  await assert.rejects(uploaders.may("did:plc:one-more"), /try again/);
  release();
  assert.ok((await Promise.all(waiting)).every(Boolean));
  assert.equal(await uploaders.may("did:plc:one-more"), true, "and there is room again");
});
