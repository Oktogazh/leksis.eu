// Vérifie la construction du front : fichiers présents, module glicko empaqueté utilisable, documentation convertie.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const dist = join(dirname(fileURLToPath(import.meta.url)), "../dist");

test("dist contient la page, les modules, la documentation et le service worker", () => {
  for (const f of ["index.html", "api.js", "plus.js", "glicko.js", "algorithme.html", "sw.js", "manifest.webmanifest"]) assert.ok(existsSync(join(dist, f)), f);
  const h = readFileSync(join(dist, "index.html"), "utf-8");
  assert.ok(!h.includes('id="corpus"'), "plus de corpus embarqué");
  assert.ok(h.includes('import { api, synchroniser } from "./api.js"'));
});

test("glicko.js empaqueté donne l'exemple du plan", async () => {
  const G = await import(join(dist, "glicko.js"));
  const p = G.jouer({ x: 700, rd: 60 }, { x: 1000, rd: 350 }, 1);
  assert.ok(Math.abs(p.exercice.apres.x - 613) < 6);
});

test("la documentation parle de Shannon, des bits et de la règle des 85 %", () => {
  const d = readFileSync(join(dist, "algorithme.html"), "utf-8");
  for (const m of ["Shannon", "bit", "85 %", "hypothèse", "<table>"]) assert.ok(d.includes(m), m);
});
