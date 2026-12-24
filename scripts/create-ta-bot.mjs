// The part of create-ta-bot.sh that runs in the api container, with `password` and `record` put before it.
const PDS = "http://pds:3000";
const handle = "ta-bot.leksis.eu";

async function xrpc(name, body, token) {
  const r = await fetch(`${PDS}/xrpc/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${name}: ${r.status} ${json.error ?? ""} ${json.message ?? ""}`);
  return json;
}

const known = await fetch(`${PDS}/xrpc/com.atproto.identity.resolveHandle?handle=${handle}`);
const session = known.ok
  ? await xrpc("com.atproto.server.createSession", { identifier: handle, password })
  : await xrpc("com.atproto.server.createAccount", { handle, email: "ta-bot@leksis.eu", password });
console.log(`${known.ok ? "Logged in" : "Account created"}: ${handle} ${session.did}`);

const { uri } = await xrpc(
  "com.atproto.repo.putRecord",
  { repo: session.did, collection: "eu.leksis.language", rkey: record.tag, record: { ...record, createdAt: new Date().toISOString() } },
  session.accessJwt,
);
console.log(`Tamil published: ${uri}`);
