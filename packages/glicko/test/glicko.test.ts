import { test } from "node:test";
import assert from "node:assert/strict";
import {
  jouer, majCote, esperance, esperanceElo, surpriseBits, entropieBits, rdApresAbsence, suivreEcart, difficulteIdeale,
  REGLAGES, VERSION_ALGORITHME,
  departPhrase, departMotSeul, departApprenant, arrondi5, rngGraine, NIVEAUX,
  comparer, graphemes, norm,
  decidePremierEssai, decideSecondEssai, decideAbandon,
  choisir,
} from "../src/index.js";

const proche = (a: number, b: number, tol: number, msg?: string) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} attendu ${b} ± ${tol}, obtenu ${a}`);

test("400 points d'écart = 10 contre 1 (Elo brut)", () => {
  proche(esperanceElo(1400, 1000), 10 / 11, 1e-9);
});

test("exemple d'Alan (plan §1.3) : apprenant 700 (RD 60), exercice nouveau 1000 (RD 350), réussite", () => {
  const p = jouer({ x: 700, rd: 60 }, { x: 1000, rd: 350 }, 1);
  // l'exercice descend d'environ 387 points, l'apprenant gagne environ 10 points
  proche(p.exercice.apres.x, 613, 6, "exercice");
  proche(p.apprenant.apres.x - 700, 10, 3, "apprenant");
  assert.equal(p.version, VERSION_ALGORITHME);
});

test("RD et K effectif décroissent comme le tableau du plan (départ 350, adversaire connu, partie équilibrée)", () => {
  // Le tableau du plan suppose un adversaire bien connu (RD 40) placé à la cible de réussite (E = 0,75).
  let moi = { x: 1000, rd: 350 };
  const rds: number[] = [];
  for (let n = 0; n < 40; n++) {
    rds.push(moi.rd);
    const m = majCote(moi, { x: difficulteIdeale(moi.x), rd: 40 }, 0.75, REGLAGES.rdPlancherExercice);
    if (n === 0) proche(m.kEffectif, 395, 15, "K effectif de départ");
    moi = m.apres;
  }
  proche(rds[1]!, 266, 10, "RD après 1 partie");
  proche(rds[5]!, 162, 10, "RD après 5 parties");
  proche(rds[20]!, 89, 8, "RD après 20 parties");
});

test("planchers : 40 pour les exercices, 60 pour les apprenants", () => {
  let a = { x: 1000, rd: 200 };
  let e = { x: 1000, rd: 350 };
  for (let i = 0; i < 500; i++) {
    const p = jouer(a, e, i % 2 ? 1 : 0);
    a = p.apprenant.apres;
    e = p.exercice.apres;
  }
  assert.equal(a.rd, REGLAGES.rdPlancherApprenant);
  assert.equal(e.rd, REGLAGES.rdPlancherExercice);
});

test("symétrie : gagner contre un adversaire équivalent fait monter de K/2", () => {
  const p = jouer({ x: 1000, rd: 100 }, { x: 1000, rd: 100 }, 1);
  proche(p.apprenant.ecart, p.apprenant.kEffectif / 2, 1e-9);
  proche(p.exercice.ecart, -p.exercice.kEffectif / 2, 1e-9);
  proche(p.ePredit, 0.5, 1e-9);
});

test("demi-point accepté, résultat invalide refusé", () => {
  assert.doesNotThrow(() => jouer({ x: 1000, rd: 100 }, { x: 1000, rd: 100 }, 0.5));
  assert.throws(() => jouer({ x: 1000, rd: 100 }, { x: 1000, rd: 100 }, 0.7));
});

test("surprise en bits (plan §2.1)", () => {
  proche(surpriseBits(0.75, 1), 0.415, 0.001);
  proche(surpriseBits(0.75, 0), 2, 1e-9);
  proche(entropieBits(0.5), 1, 1e-9);
  proche(entropieBits(0.85), 0.61, 0.01);
});

test("le RD d'un apprenant remonte avec l'absence : 60 → 150 en deux mois, plafonné à 350", () => {
  proche(rdApresAbsence(60, 60), 150, 1e-9);
  assert.equal(rdApresAbsence(60, 0), 60);
  assert.equal(rdApresAbsence(300, 10000), 350);
});

test("le RD remonte quand les résultats s'écartent nettement de la prédiction", () => {
  let st = { ecartLisse: 0, rd: 70, remonte: false };
  let remonte = false;
  for (let i = 0; i < 8; i++) {
    st = suivreEcart(st.ecartLisse, 0, 0.85, st.rd, 10 + i);
    if (st.remonte) remonte = true;
  }
  assert.ok(remonte);
  assert.equal(st.rd >= 70, true);
});

test("difficulté idéale = a − 191", () => {
  proche(difficulteIdeale(1000), 809.2, 0.1);
});

test("niveaux 400 à 2000 ; RD 200 si niveau choisi, 350 sinon", () => {
  assert.deepEqual(NIVEAUX.map((n) => n.score), [400, 800, 1200, 1600, 2000]);
  assert.deepEqual(departApprenant(0), { x: 400, rd: 200 });
  assert.deepEqual(departApprenant(null), { x: 1000, rd: 350 });
});

test("difficultés de départ : phrases bornées à 800–1200, mots seuls 400 ± 100, multiples de 5", () => {
  const rng = rngGraine(42);
  for (let i = 0; i < 2000; i++) {
    const p = departPhrase(800 + rng() * 400, rng);
    assert.ok(p >= 800 && p <= 1200 && p % 5 === 0, String(p));
    const m = departMotSeul(rng);
    assert.ok(m >= 300 && m <= 500 && m % 5 === 0, String(m));
  }
  assert.equal(arrondi5(1002.4), 1000);
  assert.equal(arrondi5(1002.6), 1005);
});

test("comparaison : homoglyphes, apostrophes, première lettre, presque", () => {
  assert.equal(comparer("одив", ["ходив"], "uk").juste, true); // suite après la lettre donnée
  assert.equal(comparer("ходив", ["ходив"], "uk").juste, true);
  assert.equal(comparer("xодив", ["ходив"], "uk").juste, true); // x latin
  assert.equal(comparer("пам’ять", ["пам'ять"], "uk").juste, true);
  assert.equal(comparer("ходів", ["ходив"], "uk").presque, true);
  assert.equal(comparer("a", ["a"], "fr", true).juste, true);
  assert.equal(comparer("b", ["a"], "fr", true).presque, false); // pas de « presque » en mode lettres
  assert.equal(graphemes("மி").length, 1);
  assert.equal(norm("  Ґанок! ", "uk"), "ганок");
});

test("barème : comprendre, pas deviner", () => {
  assert.deepEqual(decidePremierEssai({ juste: true, presque: false, essai: 1, aide: false, traductionExiste: true }), { action: "compter", r: 1, rendable: false, pertinence: 0 });
  assert.deepEqual(decidePremierEssai({ juste: false, presque: true, essai: 1, aide: false, traductionExiste: true }), { action: "presque" });
  assert.deepEqual(decidePremierEssai({ juste: true, presque: false, essai: 2, aide: false, traductionExiste: false }).action, "compter");
  assert.equal((decidePremierEssai({ juste: true, presque: false, essai: 2, aide: false, traductionExiste: false }) as { r: number }).r, 0.5);
  assert.deepEqual(decidePremierEssai({ juste: false, presque: false, essai: 1, aide: true, traductionExiste: true }), { action: "attente" });
  assert.deepEqual(decidePremierEssai({ juste: false, presque: false, essai: 1, aide: false, traductionExiste: false }), { action: "compter", r: 0, rendable: true, pertinence: 0 });
  assert.deepEqual(decideSecondEssai(true), { action: "nulle", pertinence: -1 });
  assert.deepEqual(decideSecondEssai(false), { action: "perdu-attente", r: 0, pertinence: 1 });
  assert.deepEqual(decideAbandon(), { action: "perdu-attente", r: 0, pertinence: 1 });
});

test("tirage : vise a − 191, exclut les récents, impose des lettres sous 1000", () => {
  const rng = rngGraine(7);
  const cands = Array.from({ length: 200 }, (_, i) => ({ id: "e" + i, type: i < 20 ? "mot-seul" : "mot", score: 300 + i * 10, rd: 100 }));
  const type = (id: string) => cands.find((c) => c.id === id)?.type;
  let somme = 0;
  for (let i = 0; i < 300; i++) somme += choisir({ x: 1500, rd: 80, vues: [] }, cands, type, rng)!.score;
  proche(somme / 300, 1309, 40, "moyenne des difficultés tirées");
  const vues = ["e100", "e101"];
  const c = choisir({ x: 600, rd: 80, vues }, cands, type, rng)!;
  assert.equal(c.type, "mot-seul");
  assert.equal(choisir({ x: 1500, rd: 80, vues: cands.slice(20, 25).map((c) => c.id) }, cands.slice(20, 25), type, rng), null);
});

test("esperance tient compte de l'incertitude de l'adversaire", () => {
  // Plus l'adversaire est incertain, plus la prédiction se rapproche de 50 %.
  assert.ok(esperance(1400, 1000, 350) < esperance(1400, 1000, 40));
});
