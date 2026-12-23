// A stand-in for an account's server (PDS) and for the public directory of accounts, to try the
// signed-in parts of the app on this machine when no real account can log in here.
//
//   node scripts/stand-in-pds.mjs [--owner <did>]
//
// It holds three accounts, `owner`, `other` and `third`, with keys made at each start, and signs real tokens
// with them. Nothing it does leaves this machine: it listens on 127.0.0.1 only, its records live in
// memory, and only an API started with DEV_PLC_URL believes it (which an API in production ignores).
//
//   DEV_PLC_URL=http://127.0.0.1:2583 npm run dev -w @leksis/api
//   VITE_DEV_PDS=http://127.0.0.1:2583 VITE_DEV_HANDLE=owner VITE_DEV_PASSWORD=none \
//     LEKSIS_API=http://127.0.0.1:8080 npm run dev -w @leksis/web
//
// It is also a stand-in firehose: an API started with JETSTREAM_URL=ws://127.0.0.1:2583/subscribe
// hears of each record 1.5 s after it was written. To try what goes wrong:
//
//   curl 'http://127.0.0.1:2583/control?slow=3000'      each answer takes 3 s
//   curl 'http://127.0.0.1:2583/control?down=1'         no answer at all
//   curl 'http://127.0.0.1:2583/control?expired=1'      sessions are over, until the next login
//   curl 'http://127.0.0.1:2583/control?firehose=60000' the firehose is a minute late
//
// --owner gives the first account the DID of a plugin's owner in the local database.

import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { Secp256k1Keypair } from "@atproto/crypto";
import { createServiceJwt } from "@atproto/xrpc-server";
import { WebSocketServer } from "ws";

const PORT = 2583;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const { values } = parseArgs({ options: { owner: { type: "string", default: "did:plc:standinowner222222222222" } } });

const accounts = await Promise.all(
  [["owner", values.owner], ["other", "did:plc:standinother222222222222"], ["third", "did:plc:standinthird222222222222"]].map(async ([name, did]) => ({
    name, did, handle: `${name}.standin.test`, keypair: await Secp256k1Keypair.create(), session: randomBytes(16).toString("hex"),
    /** `collection/rkey` → { cid, value } */
    records: new Map(),
  })),
);
const didDoc = (a) => ({
  id: a.did,
  alsoKnownAs: [`at://${a.handle}`],
  verificationMethod: [{ id: `${a.did}#atproto`, type: "Multikey", controller: a.did, publicKeyMultibase: a.keypair.did().slice("did:key:".length) }],
  service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: ORIGIN }],
});
const session = (a) => ({ did: a.did, handle: a.handle, active: true, didDoc: didDoc(a), accessJwt: a.session, refreshJwt: a.session });

class Refusal extends Error {
  constructor(status, error, message = error) {
    super(message);
    Object.assign(this, { status, error });
  }
}
const control = { slow: 0, down: 0, expired: 0, firehose: 1500 };
const listeners = new WebSocketServer({ noServer: true });
/** As Jetstream says it. */
function announce(a, operation, key, more = {}) {
  const [collection, rkey] = key.split("/");
  setTimeout(() => {
    const event = JSON.stringify({ did: a.did, time_us: Date.now() * 1000, kind: "commit", commit: { operation, collection, rkey, ...more } });
    for (const c of listeners.clients) c.send(event);
  }, control.firehose);
}

let revision = 0;
/** Not the hash of the record, but well formed: `@atproto/api` refuses an answer whose cid is not. */
function newCid() {
  const bytes = Buffer.concat([Buffer.from([1, 0x71, 0x12, 32]), createHash("sha256").update(`${process.pid}/${++revision}`).digest()]);
  const bits = [...bytes].map((b) => b.toString(2).padStart(8, "0")).join("");
  return "b" + bits.match(/.{1,5}/g).map((g) => "abcdefghijklmnopqrstuvwxyz234567"[parseInt(g.padEnd(5, "0"), 2)]).join("");
}

async function answer(method, q, body, me) {
  const mine = () => me ?? (() => { throw new Refusal(401, "AuthMissing"); })();
  const repo = (id) => accounts.find((a) => a.did === id || a.handle === id) ?? (() => { throw new Refusal(400, "RepoNotFound"); })();
  const uri = (a, key) => `at://${a.did}/${key}`;
  const put = (a, key, value) => {
    const old = a.records.get(key);
    // The same record again is not a new version, as on a real PDS.
    if (old && isDeepStrictEqual(old.value, value)) return { uri: uri(a, key), cid: old.cid };
    const cid = newCid();
    a.records.set(key, { cid, value });
    announce(a, old ? "update" : "create", key, { record: value, cid });
    return { uri: uri(a, key), cid };
  };
  const remove = (a, key) => a.records.delete(key) && announce(a, "delete", key);
  switch (method) {
    case "com.atproto.server.createSession": {
      const a = accounts.find((x) => x.name === body.identifier || x.handle === body.identifier || x.did === body.identifier);
      if (!a) throw new Refusal(401, "AuthenticationRequired");
      control.expired = 0;
      return session(a);
    }
    case "com.atproto.server.getSession":
    case "com.atproto.server.refreshSession":
      return session(mine());
    case "com.atproto.server.getServiceAuth": {
      const exp = q.get("exp") ? Number(q.get("exp")) : undefined;
      return { token: await createServiceJwt({ iss: mine().did, aud: q.get("aud"), lxm: q.get("lxm"), exp, keypair: me.keypair }) };
    }
    case "com.atproto.repo.describeRepo": {
      const a = repo(q.get("repo"));
      return { did: a.did, handle: a.handle, didDoc: didDoc(a), collections: [...new Set([...a.records.keys()].map((k) => k.split("/")[0]))], handleIsCorrect: true };
    }
    case "com.atproto.repo.getRecord": {
      const a = repo(q.get("repo"));
      const key = `${q.get("collection")}/${q.get("rkey")}`;
      const r = a.records.get(key);
      if (!r) throw new Refusal(400, "RecordNotFound");
      return { uri: uri(a, key), ...r };
    }
    case "com.atproto.repo.listRecords": {
      const a = repo(q.get("repo"));
      const records = [...a.records].filter(([k]) => k.startsWith(`${q.get("collection")}/`)).map(([k, r]) => ({ uri: uri(a, k), ...r }));
      return { records };
    }
    case "com.atproto.repo.createRecord":
      return put(mine(), `${body.collection}/${body.rkey ?? `r${Date.now()}`}`, body.record);
    case "com.atproto.repo.putRecord": {
      const key = `${body.collection}/${body.rkey}`;
      if (body.swapRecord !== undefined && (mine().records.get(key)?.cid ?? null) !== body.swapRecord) throw new Refusal(400, "InvalidSwap");
      return put(mine(), key, body.record);
    }
    case "com.atproto.repo.deleteRecord":
      remove(mine(), `${body.collection}/${body.rkey}`);
      return {};
    case "com.atproto.repo.applyWrites":
      if (body.writes.some((w) => w.$type !== "com.atproto.repo.applyWrites#delete")) throw new Refusal(501, "MethodNotImplemented", "deletions only");
      for (const w of body.writes) remove(mine(), `${w.collection}/${w.rkey}`);
      return {};
    default:
      throw new Refusal(501, "MethodNotImplemented");
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, ORIGIN);
  const send = (status, json) => {
    res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*, authorization", "access-control-allow-methods": "*" });
    res.end(json === undefined ? undefined : JSON.stringify(json));
  };
  if (req.method === "OPTIONS") return send(204);
  try {
    const path = decodeURIComponent(url.pathname);
    if (path === "/control") {
      for (const [k, v] of url.searchParams) if (k in control) control[k] = Number(v);
      return send(200, control);
    }
    if (control.down) return req.socket.destroy();
    if (control.slow) await new Promise((r) => setTimeout(r, control.slow));
    if (path.startsWith("/did:")) {
      const a = accounts.find((x) => x.did === path.slice(1));
      return a ? send(200, didDoc(a)) : send(404, {});
    }
    if (!path.startsWith("/xrpc/")) return send(404, {});
    let text = "";
    for await (const chunk of req) text += chunk;
    const me = accounts.find((a) => req.headers.authorization === `Bearer ${a.session}`);
    if (control.expired && req.headers.authorization) throw new Refusal(400, "ExpiredToken", "the session is over");
    send(200, await answer(path.slice("/xrpc/".length), url.searchParams, text ? JSON.parse(text) : {}, me));
  } catch (err) {
    send(err.status ?? 500, { error: err.error ?? "InternalServerError", message: err.message });
  }
});
server.on("upgrade", (req, socket, head) => listeners.handleUpgrade(req, socket, head, () => undefined));
server.listen(PORT, "127.0.0.1", () => console.log(`stand-in PDS on ${ORIGIN}: ${accounts.map((a) => `${a.name} = ${a.did}`).join(", ")}`));
