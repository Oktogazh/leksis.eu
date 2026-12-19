/**
 * Essais de l'API contre une vraie ArangoDB (ARANGO_URL, par défaut http://127.0.0.1:8529).
 * Chaque passage crée une base jetable `elo_essai_<pid>` et la supprime à la fin.
 * Sans ArangoDB joignable, les essais sont sautés (et le disent).
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { Database } from "arangojs";
import { initialiser, connecter } from "../src/db.js";
import { creerApp } from "../src/app.js";
import { AuthSimulee } from "../src/auth.js";

const NOM = `elo_essai_${process.pid}`;
const URL_ = process.env.ARANGO_URL ?? "http://127.0.0.1:8529";
const systeme = new Database({ url: URL_, auth: { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" } });
let joignable = false;
try {
  await systeme.version();
  joignable = true;
} catch {
  console.log(`ArangoDB injoignable sur ${URL_} : essais d'API sautés`);
}
let db: Database;
let app: ReturnType<typeof creerApp>;
const DID_ADMIN = "did:plc:abcdefghijklmnopqrstuvwx";
const DID_LOC = "did:plc:bcdefghijklmnopqrstuvwxy";

before(async () => {
  if (!joignable) return;
  process.env.ELO_DIDS_VALIDES = `${DID_ADMIN}=admin=*,${DID_LOC}=locuteur=aa`;
  await initialiser(NOM, () => undefined);
  await initialiser(NOM, () => undefined); // idempotent
  db = connecter(NOM);
  await db.collection("sources").save({ _key: "essai", nom: "Essai", licence: "—", lien: "" });
  const ex = (k: string, langue: string, o: Record<string, unknown>) => ({
    _key: k, type: "mot", langue, phrase: null, avant: "Я ", apres: " додому.", mot: "ходив", reponses: ["ходив"], indice: "х",
    score: 1000, rd: 350, n: 0, pertinence: 0, version: 1, source: "essai", statut: "actif", ...o,
  });
  await db.collection("phrases").save({ _key: "p-aa", langue: "aa", texte: "Я ходив додому.", alignement: null });
  await db.collection("exercices").saveAll([
    ex("x-aa", "aa", { phrase: "p-aa" }), // avec traduction
    ex("x-bb", "bb", {}), // sans traduction
    ex("x-cc", "cc", { type: "mot-seul", avant: "хо", apres: "ив", mot: "ходив", reponses: ["д"], indice: "", score: 400 }),
    ex("x-dd1", "dd", { score: 500 }),
    ex("x-dd2", "dd", { score: 1500, _key: "x-dd2" }),
  ]);
  await db.collection("traductions").save({ phrase: "p-aa", langue: "fr", texte: "Je suis rentré à la maison.", statut: "source", par: "essai" });
  app = creerApp({ db, auth: new AuthSimulee(), sansLimite: true });
});

after(async () => {
  if (joignable) await systeme.dropDatabase(NOM).catch(() => undefined);
});

type Rep = { statut: number; corps: any };
async function req(methode: string, chemin: string, o: { secret?: string; did?: string; corps?: unknown; a?: ReturnType<typeof creerApp> } = {}): Promise<Rep> {
  const h: Record<string, string> = { "content-type": "application/json" };
  if (o.secret) h["x-elo-session"] = o.secret;
  if (o.did) h["x-elo-did"] = o.did;
  const r = await (o.a ?? app).request(chemin, { method: methode, headers: h, body: o.corps === undefined ? undefined : JSON.stringify(o.corps) });
  return { statut: r.status, corps: await r.json().catch(() => null) };
}
const session = async () => (await req("POST", "/sessions")).corps.secret as string;
const vieillir = (emission: string) => db.collection("emissions").update(emission, { date: new Date(Date.now() - 10_000).toISOString() });
const parties = async (filtre: string) => (await (await db.query(`FOR p IN parties FILTER ${filtre} SORT p.date RETURN p`)).all()) as any[];

test("santé, langues et algorithme", { skip: !joignable && "ArangoDB injoignable" }, async () => {
  const s = await req("GET", "/sante");
  assert.equal(s.corps.base, "connectée");
  assert.equal(s.corps.algorithme, "glicko-1.0.0");
  const l = await req("GET", "/langues");
  assert.ok(l.corps.apprises.some((x: any) => x.code === "aa"));
});

test("session anonyme gardée côté serveur ; sans session : 401", { skip: !joignable }, async () => {
  assert.equal((await req("GET", "/moi")).statut, 401);
  const s = await req("POST", "/sessions");
  assert.equal(s.statut, 201);
  const moi = await req("GET", "/moi", { secret: s.corps.secret });
  assert.equal(moi.corps.apprenant, s.corps.apprenant);
  assert.equal((await db.collection("apprenants").document(s.corps.apprenant)).secretHash.length, 64); // empreinte seulement
});

test("niveau choisi : 400 avec RD 200 ; sans choix : 1000 avec RD 350", { skip: !joignable }, async () => {
  const sec = await session();
  const n = await req("POST", "/niveau/bb/choix", { secret: sec, corps: { niveau: 0 } });
  assert.equal(n.corps.x, 400);
  assert.equal(n.corps.rd, 200);
  const sec2 = await session();
  await req("GET", "/exercice-suivant?langue=bb&connue=fr", { secret: sec2 });
  const n2 = await req("GET", "/niveau/bb", { secret: sec2 });
  assert.equal(n2.corps.x, 1000);
  assert.equal(n2.corps.rd, 350);
});

test("partie gagnée : journal complet ; réponse rejouée : 409 ; exercice d'un autre : 403 ; non émis : 404", { skip: !joignable }, async () => {
  const sec = await session();
  await req("POST", "/niveau/bb/choix", { secret: sec, corps: { niveau: 2 } });
  const ex = (await req("GET", "/exercice-suivant?langue=bb&connue=fr", { secret: sec })).corps;
  assert.equal(ex.id, "x-bb");
  assert.equal(ex.indice, "х");
  assert.equal(ex.reste, 4);
  await vieillir(ex.emission);
  const r = await req("POST", "/reponse", { secret: sec, corps: { emission: ex.emission, saisie: "одив" } });
  assert.equal(r.corps.juste, true);
  assert.equal(r.corps.r, 1);
  assert.ok(r.corps.delta > 0);
  const d = r.corps.details;
  for (const k of ["ePredit", "eElo", "surprise", "baisseRd", "poids", "version"]) assert.ok(k in d, k);
  assert.ok(d.exercice.apres.x < 1000, "l'exercice réussi devient plus facile");
  const [p] = await parties(`p.emission == "${ex.emission}"`);
  for (const k of ["ePredit", "apprenantAvant", "apprenantApres", "exerciceAvant", "exerciceApres", "ecartApprenant", "ecartExercice", "surprise", "versionAlgorithme", "kApprenant"])
    assert.ok(p[k] !== undefined, k);
  assert.equal((await req("POST", "/reponse", { secret: sec, corps: { emission: ex.emission, saisie: "одив" } })).statut, 409);
  const autre = await session();
  const ex2 = (await req("GET", "/exercice-suivant?langue=bb&connue=fr", { secret: sec })).corps;
  assert.equal((await req("POST", "/reponse", { secret: autre, corps: { emission: ex2?.emission ?? "x", saisie: "a" } })).statut, ex2 ? 403 : 404);
  assert.equal((await req("POST", "/reponse", { secret: sec, corps: { emission: "inexistante", saisie: "a" } })).statut, 404);
});

test("barème : presque puis juste = demi-point", { skip: !joignable }, async () => {
  const sec = await session();
  const ex = (await req("GET", "/exercice-suivant?langue=bb&connue=fr", { secret: sec })).corps;
  await vieillir(ex.emission);
  const r1 = await req("POST", "/reponse", { secret: sec, corps: { emission: ex.emission, saisie: "одів" } });
  assert.equal(r1.corps.presque, true);
  const r2 = await req("POST", "/reponse", { secret: sec, corps: { emission: ex.emission, saisie: "одив", essai: 2 } });
  assert.equal(r2.corps.r, 0.5);
});

test("barème : faux avec traduction → attente ; trouvé avec la traduction → partie nulle, pertinence −1", { skip: !joignable }, async () => {
  const sec = await session();
  const ex = (await req("GET", "/exercice-suivant?langue=aa&connue=fr", { secret: sec })).corps;
  assert.equal(ex.aTraduction, true);
  const avant = await db.collection("exercices").document("x-aa");
  const r = await req("POST", "/reponse", { secret: sec, corps: { emission: ex.emission, saisie: "zzz" } });
  assert.equal(r.corps.enAttente, true);
  assert.equal((await req("GET", `/traduction?emission=${ex.emission}`, { secret: sec })).corps.texte, "Je suis rentré à la maison.");
  const s = await req("POST", "/second-essai", { secret: sec, corps: { emission: ex.emission, saisie: "ходив" } });
  assert.equal(s.corps.sansPerte, true);
  assert.equal(s.corps.delta, 0);
  const apres = await db.collection("exercices").document("x-aa");
  assert.equal(apres.score, avant.score);
  assert.equal(apres.pertinence, avant.pertinence - 1);
  const [p] = await parties(`p.emission == "${ex.emission}"`);
  assert.equal(p.evenement, "nulle");
});

test("barème : « voir la traduction » puis abandon (exercice suivant) → perdu, pertinence +1", { skip: !joignable }, async () => {
  const sec = await session();
  const ex = (await req("GET", "/exercice-suivant?langue=aa&connue=fr", { secret: sec })).corps;
  const avant = await db.collection("exercices").document("x-aa");
  const r = await req("POST", "/reponse", { secret: sec, corps: { emission: ex.emission, saisie: "", aide: "traduction" } });
  assert.equal(r.corps.enAttente, true);
  await req("GET", "/exercice-suivant?langue=aa&connue=fr", { secret: sec });
  const [p] = await parties(`p.emission == "${ex.emission}"`);
  assert.equal(p.evenement, "perdu-attente");
  assert.equal((await db.collection("exercices").document("x-aa")).pertinence, avant.pertinence + 1);
});

test("barème : perdu sans traduction, puis traduction proposée → points rendus", { skip: !joignable }, async () => {
  const sec = await session();
  await req("POST", "/niveau/bb/choix", { secret: sec, corps: { niveau: 2 } });
  const ex = (await req("GET", "/exercice-suivant?langue=bb&connue=fr", { secret: sec })).corps;
  await vieillir(ex.emission);
  const r = await req("POST", "/reponse", { secret: sec, corps: { emission: ex.emission, saisie: "zzz" } });
  assert.equal(r.corps.r, 0);
  assert.equal(r.corps.rendable, true);
  const t = await req("POST", "/traduction", { secret: sec, corps: { exercice: "x-bb", langue: "fr", texte: "Je suis rentré.", apresEchec: true } });
  assert.ok(t.corps.rendu > 0);
  const n = (await req("GET", "/niveau/bb", { secret: sec })).corps;
  assert.ok(Math.abs(n.x - 1200) < 1e-6, `score rendu : ${n.x}`);
  assert.equal(n.n, 0);
  const evs = (await parties(`p.exercice == "x-bb" AND p.evenement == "rendue"`)).length;
  assert.ok(evs >= 1);
});

test("anti-triche : réponse impossible (trop rapide) → poids 0 pour l'exercice", { skip: !joignable }, async () => {
  const sec = await session();
  const ex = (await req("GET", "/exercice-suivant?langue=bb&connue=fr", { secret: sec })).corps;
  const avant = (await db.collection("exercices").document("x-bb")).score;
  const r = await req("POST", "/reponse", { secret: sec, corps: { emission: ex.emission, saisie: "одив" } });
  assert.equal(r.corps.details.poids, 0);
  assert.equal((await db.collection("exercices").document("x-bb")).score, avant);
});

test("anti-triche : limite de débit par apprenant", { skip: !joignable }, async () => {
  const a2 = creerApp({ db, auth: new AuthSimulee() });
  const sec = (await req("POST", "/sessions", { a: a2 })).corps.secret;
  const e1 = (await req("GET", "/exercice-suivant?langue=cc&connue=fr", { secret: sec, a: a2 })).corps;
  await req("POST", "/reponse", { secret: sec, a: a2, corps: { emission: e1.emission, saisie: "д" } });
  const e2 = (await req("GET", "/exercice-suivant?langue=dd&connue=fr", { secret: sec, a: a2 })).corps;
  const r = await req("POST", "/reponse", { secret: sec, a: a2, corps: { emission: e2.emission, saisie: "x" } });
  assert.equal(r.statut, 429);
});

test("mot seul : on tape la lettre qui manque", { skip: !joignable }, async () => {
  const sec = await session();
  await req("POST", "/niveau/cc/choix", { secret: sec, corps: { niveau: 0 } });
  const ex = (await req("GET", "/exercice-suivant?langue=cc&connue=fr", { secret: sec })).corps;
  assert.equal(ex.type, "mot-seul");
  assert.equal(ex.indice, "");
  assert.equal(ex.reste, 1);
  await vieillir(ex.emission);
  assert.equal((await req("POST", "/reponse", { secret: sec, corps: { emission: ex.emission, saisie: "д" } })).corps.r, 1);
});

test("traductions : DID validé écrit directement ; apprenants : consensus à trois", { skip: !joignable }, async () => {
  const v = await req("POST", "/traduction", { did: DID_LOC, corps: { exercice: "x-aa", langue: "aa", texte: "Texte" } });
  assert.equal(v.corps.statut, "validee");
  assert.equal((await req("POST", "/traduction", { corps: { exercice: "x-bb", langue: "en", texte: "x" } })).statut, 401);
  for (let i = 0; i < 3; i++) {
    const s = await session();
    const r = await req("POST", "/traduction", { secret: s, corps: { exercice: "x-bb", langue: "en", texte: i ? "I went home." : "I went  home" } });
    assert.equal(r.corps.statut, "proposee");
  }
  const sec = await session();
  const ex = (await req("GET", "/exercice-suivant?langue=bb&connue=en", { secret: sec })).corps;
  assert.equal(ex.aTraduction, true);
});

test("atelier : accès refusé sans DID ni niveau ; DID validé : liste, correction mineure, nouvelle version, création", { skip: !joignable }, async () => {
  assert.equal((await req("GET", "/atelier/dd")).statut, 403);
  const L = await req("GET", "/atelier/dd?tri=score&connue=fr", { did: DID_ADMIN });
  assert.equal(L.statut, 200);
  assert.equal(L.corps.exercices.length, 2);
  assert.equal(L.corps.acces.mode, "admin");
  const avant = await db.collection("exercices").document("x-dd1");
  const c1 = await req("POST", "/atelier/correction", { did: DID_ADMIN, corps: { langue: "dd", exercice: "x-dd1", changement: { apres: " додому!", reponsesAjoutees: ["ходила"] } } });
  assert.equal(c1.corps.statut, "appliquee");
  const mineure = await db.collection("exercices").document("x-dd1");
  assert.equal(mineure.score, avant.score);
  assert.equal(mineure.rd, avant.rd);
  assert.deepEqual(mineure.reponses, ["ходив", "ходила"]);
  const c2 = await req("POST", "/atelier/correction", { did: DID_ADMIN, corps: { langue: "dd", exercice: "x-dd1", changement: { trou: { avant: "", mot: "Я", apres: " ходив додому!" } } } });
  assert.ok(c2.corps.nouvelExercice);
  assert.equal((await db.collection("exercices").document("x-dd1")).statut, "archive");
  const nv = await db.collection("exercices").document(c2.corps.nouvelExercice);
  assert.equal(nv.score, avant.score);
  assert.equal(nv.version, mineure.version + 1);
  const h = await req("GET", `/atelier/historique/${c2.corps.nouvelExercice}`);
  assert.equal(h.corps.versions[0].id, "x-dd1");
  const cr = await req("POST", "/atelier/exercice", { did: DID_LOC, corps: { langue: "aa", texte: "Ми [живемо] тут.", traduction: { langue: "fr", texte: "Nous vivons ici." } } });
  assert.equal(cr.statut, 201);
  const ne = await db.collection("exercices").document(cr.corps.exercice);
  assert.ok(ne.score >= 800 && ne.score <= 1200 && ne.score % 5 === 0);
  assert.equal(ne.rd, 350);
  const ms = await req("POST", "/atelier/exercice", { did: DID_LOC, corps: { langue: "aa", texte: "ха[т]а" } });
  const nm = await db.collection("exercices").document(ms.corps.exercice);
  assert.equal(nm.type, "mot-seul");
  assert.ok(nm.score >= 300 && nm.score <= 500);
  assert.equal((await req("POST", "/atelier/exercice", { did: DID_LOC, corps: { langue: "dd", texte: "x [y] z" } })).statut, 403);
});

test("atelier : accès automatique (score ≥ exercice + 400), correction proposée puis validée par un second relecteur", { skip: !joignable }, async () => {
  const sec = await session();
  await req("POST", "/niveau/dd/choix", { secret: sec, corps: { niveau: 4 } }); // 2000
  const ex = (await req("GET", "/exercice-suivant?langue=dd&connue=fr", { secret: sec })).corps;
  await vieillir(ex.emission);
  await req("POST", "/reponse", { secret: sec, corps: { emission: ex.emission, saisie: "ходив" } });
  const L = await req("GET", "/atelier/dd", { secret: sec });
  assert.equal(L.corps.acces.mode, "auto");
  assert.ok(L.corps.exercices.every((e: any) => e.score <= L.corps.acces.plafond));
  const cible = L.corps.exercices[0];
  const p = await req("POST", "/atelier/correction", { secret: sec, corps: { langue: "dd", exercice: cible.id, changement: { reponsesAjoutees: ["ходили"] } } });
  assert.equal(p.corps.statut, "proposee");
  assert.equal((await req("POST", `/atelier/valider/${p.corps.correction}`, { secret: sec, corps: { langue: "dd" } })).statut, 403);
  const v = await req("POST", `/atelier/valider/${p.corps.correction}`, { did: DID_ADMIN, corps: { langue: "dd" } });
  assert.equal(v.statut, 200);
  assert.ok((await db.collection("exercices").document(cible.id)).reponses.includes("ходили"));
  // réglages : seuls les administrateurs
  assert.equal((await req("POST", "/atelier/reglages", { did: DID_LOC, corps: { ecartAccesAuto: 300 } })).statut, 403);
  assert.equal((await req("POST", "/atelier/reglages", { did: DID_ADMIN, corps: { ecartAccesAuto: 300 } })).corps.ecartAccesAuto, 300);
});

test("export du palier 2 : sans empreinte du secret, avec les parties", { skip: !joignable }, async () => {
  const sec = await session();
  const ex = (await req("GET", "/exercice-suivant?langue=cc&connue=fr", { secret: sec })).corps;
  await vieillir(ex.emission);
  await req("POST", "/reponse", { secret: sec, corps: { emission: ex.emission, saisie: "д" } });
  const e = (await req("GET", "/export", { secret: sec })).corps;
  assert.equal(e.apprenant.secretHash, undefined);
  assert.equal(e.parties.length, 1);
  assert.equal(e.niveaux.length, 1);
});

test("rattachement à un DID (authentification simulée)", { skip: !joignable }, async () => {
  const sec = await session();
  assert.equal((await req("POST", "/rattacher", { secret: sec })).statut, 401);
  assert.equal((await req("POST", "/rattacher", { secret: sec, did: DID_LOC })).corps.did, DID_LOC);
});
