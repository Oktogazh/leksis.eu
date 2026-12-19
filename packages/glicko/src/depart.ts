/**
 * Niveaux et difficultés de départ.
 *
 * - Niveaux : 400 (très débutant) / 800 / 1200 / 1600 / 2000. 400 points d'écart = 10 contre 1.
 * - Phrases (Belebele, corpus de la v9, fluens) : d0 ± 100, arrondi à 5, borné à 800–1200, tiré une fois à l'import.
 * - Mots seuls à une lettre manquante : 400 ± 100, arrondi à 5.
 */
import { REGLAGES } from "./glicko.js";

export const NIVEAUX = [
  { score: 400, cle: "n0" }, // très débutant : un mot seul, courant, où il manque une lettre
  { score: 800, cle: "n1" }, // débutant : lettres manquantes dans des phrases très courtes
  { score: 1200, cle: "n2" }, // élémentaire : mots entiers dans des phrases simples
  { score: 1600, cle: "n3" }, // intermédiaire
  { score: 2000, cle: "n4" }, // avancé
] as const;

export type TypeExercice = "mot-seul" | "lettres" | "mot" | "passage";

export const BORNES_PHRASES = { min: 800, max: 1200 } as const;
export const CENTRE_MOT_SEUL = 400;
export const ECART_TIRAGE = 100;

/** Arrondi au multiple de 5 le plus proche. */
export const arrondi5 = (x: number): number => Math.round(x / 5) * 5;

/** Générateur pseudo-aléatoire reproductible (mulberry32), pour que l'import soit rejouable à l'identique. */
export function rngGraine(graine: number): () => number {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Difficulté de départ d'une phrase. `base` est la difficulté indicative avant tirage (900 à 1100 selon le rang
 * de l'heuristique de la v9 dans sa langue, voir l'import) ; on tire ± 100, on arrondit à 5, on borne à 800–1200.
 */
export function departPhrase(base: number, rng: () => number = Math.random): number {
  const x = arrondi5(base + (rng() * 2 - 1) * ECART_TIRAGE);
  return Math.min(BORNES_PHRASES.max, Math.max(BORNES_PHRASES.min, x));
}

/** Difficulté de départ d'un mot seul à une lettre manquante : 400 ± 100, arrondi à 5. */
export function departMotSeul(rng: () => number = Math.random): number {
  return arrondi5(CENTRE_MOT_SEUL + (rng() * 2 - 1) * ECART_TIRAGE);
}

/** Score et RD de départ d'un apprenant, selon le niveau choisi (indice 0 à 4) ou sans choix (null). */
export function departApprenant(niveau: number | null): { x: number; rd: number } {
  if (niveau === null || niveau === undefined) return { x: REGLAGES.scoreSansNiveau, rd: REGLAGES.rdApprenantSansNiveau };
  const n = NIVEAUX[niveau];
  if (!n) throw new Error(`niveau inconnu : ${niveau}`);
  return { x: n.score, rd: REGLAGES.rdApprenantNiveauChoisi };
}

/** Échelon de 100 points (les niveaux se lisent en score brut et en échelons, jamais en CECR). */
export const echelon = (x: number): number => Math.max(1, Math.floor(x / 100));
