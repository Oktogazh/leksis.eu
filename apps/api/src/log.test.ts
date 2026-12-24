// What the API logs when the database refuses or does not answer: never the request, which holds the headers. The
// database here is a stand-in that only fails.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { inspect } from "node:util";
import { Database } from "arangojs";
import { Hono } from "hono";
import type { AccountVerifier } from "./account/verify";
import { contributionRoutes } from "./contributions/routes";
import { interfaceRoutes } from "./corpus/interface";
import { corpusRoutes } from "./corpus/routes";
import { editorRoutes } from "./courses/editor";
import { courseRoutes } from "./courses/routes";
import { leaderboardRoutes } from "./leaderboards/routes";
import { learnRoutes } from "./learning/routes";
import { errorLine } from "./log";

const PASSWORD = "stand-in-for-a-test";
const LEAK = new RegExp(`authorization|basic |bearer |${PASSWORD}|${Buffer.from(`root:${PASSWORD}`).toString("base64")}`, "i");

test("an error is its message and its number", () => {
  const err = Object.assign(new Error("lock\n timeout"), { errorNum: 18, request: { headers: { authorization: "Basic x" } } });
  assert.equal(errorLine(err), "lock timeout (error 18)");
  assert.equal(errorLine("gone"), "gone");
  for (const nothing of [null, undefined, {}, { message: 3 }]) assert.equal(errorLine(nothing), "unknown error");
});

test("no route logs the request of a database error", async (t) => {
  // Two ways to fail: it answers with an error, or it hangs up, as when it stops. The second one holds the request.
  let hangsUp = true;
  const server = createServer((req, res) => {
    if (hangsUp) return void req.socket.destroy();
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: true, code: 500, errorNum: 4, errorMessage: "out of memory" }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const db = new Database({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, databaseName: "x", auth: { username: "root", password: PASSWORD } });
  t.after(() => {
    db.close();
    server.close();
    server.closeAllConnections();
  });
  const failure = await db.query("RETURN 1").then(() => null, (err: unknown) => err);
  assert.match(inspect(failure, { depth: 9, showHidden: true }), LEAK, "the error does hold it");

  const accounts = { verify: async () => "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa" } as unknown as AccountVerifier;
  const app = new Hono();
  app.route("/corpora", contributionRoutes(db, accounts));
  app.route("/corpora", corpusRoutes(db));
  app.route("/interface", interfaceRoutes(db));
  app.route("/courses", courseRoutes(db, accounts));
  app.route("/editor", editorRoutes(db, accounts));
  app.route("/learn", learnRoutes(db, { accounts }));
  app.route("/leaderboards", leaderboardRoutes(db, accounts));
  const logged: string[] = [];
  t.mock.method(console, "error", (...x: unknown[]) => void logged.push(x.map((y) => (typeof y === "string" ? y : inspect(y, { depth: 9 }))).join(" ")));
  const paths = ["/corpora/work?language=gv", "/corpora/inv/sentences/1?language=gv", "/corpora/plugins", "/interface/fr", "/courses/c", "/editor/c", "/learn/me", "/leaderboards?list=rating&period=week", "/leaderboards/me?period=week"];
  for (hangsUp of [true, false]) {
    logged.length = 0;
    for (const path of paths) {
      const r = await app.request(path, { headers: { authorization: "Bearer a.b.c", "x-learner-session": "s" } });
      assert.ok(r.status >= 500, `${path}: ${r.status}`);
      assert.doesNotMatch(await r.text(), LEAK, path);
    }
    assert.equal(logged.length, paths.length, logged.join("\n"));
    for (const line of logged) {
      assert.doesNotMatch(line, LEAK);
      assert.match(line, hangsUp ? /failed: ./ : /failed: .*\(error 4\)$/);
    }
  }
});

test("nor does a script that stops on one", () => {
  const code = `import { endOnError } from ${JSON.stringify(new URL("./log.ts", import.meta.url).href)};
    endOnError("import failed");
    await Promise.reject(Object.assign(new Error("no"), { errorNum: 4, request: { headers: { authorization: "Basic x" } } }));`;
  const { status, stderr } = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code], { encoding: "utf8" });
  assert.deepEqual([status, stderr.trim()], [1, "import failed: no (error 4)"]);
});
