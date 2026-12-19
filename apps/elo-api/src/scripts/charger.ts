// Charge les fichiers JSONL produits par apps/elo-api/import/construire.py dans la base `elo`.
//   npm run db:charger -- <dossier>      (par défaut : data/elo/import, depuis la racine du dépôt)
//
// Idempotent : les documents qui existent déjà sont IGNORÉS (onDuplicate "ignore"), pour ne jamais remettre à zéro
// le score d'un exercice déjà joué. Les documents sans _key (arêtes, traductions) reçoivent une clé tirée de leur contenu.
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { join, resolve } from "node:path";
import { connecter, initialiser, nomBaseElo } from "../db.js";

const dossier = resolve(process.argv[2] ?? "../../data/elo/import");
const ORDRE = ["sources", "phrases", "exercices", "traductions", "lemmes", "notes", "alignee", "explique", "contient"];
const nomBase = nomBaseElo();
await initialiser(nomBase, () => undefined);
const db = connecter(nomBase);

const cleDe = (d: Record<string, unknown>) =>
  createHash("sha1").update(JSON.stringify([d._from, d._to, d.phrase, d.exercice, d.langue, d.texte, d.niveau])).digest("hex").slice(0, 20);

for (const coll of ORDRE) {
  const f = join(dossier, coll + ".jsonl");
  if (!existsSync(f)) continue;
  let lot: Record<string, unknown>[] = [];
  let crees = 0, ignores = 0, erreurs = 0;
  const vider = async () => {
    if (!lot.length) return;
    const r = await db.collection(coll).import(lot, { onDuplicate: "ignore", details: true });
    crees += r.created;
    ignores += r.ignored;
    erreurs += r.errors;
    if (r.errors && r.details?.length) console.error(coll, r.details.slice(0, 3));
    lot = [];
  };
  for await (const ligne of createInterface({ input: createReadStream(f, "utf-8"), crlfDelay: Infinity })) {
    if (!ligne.trim()) continue;
    const d = JSON.parse(ligne) as Record<string, unknown>;
    if (!d._key) d._key = cleDe(d);
    lot.push(d);
    if (lot.length >= 5000) await vider();
  }
  await vider();
  console.log(`${coll} : ${crees} créés, ${ignores} déjà là, ${erreurs} erreurs`);
}
