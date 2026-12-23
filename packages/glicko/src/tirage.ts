/**
 * Choix de l'exercice suivant (v7–v9, adapté à Glicko, plan §1.1 et §1.3).
 *
 * - On vise la difficulté où l'apprenant réussit à 75 % : a − 191, sauf si l'appelant en donne une autre.
 * - Tirage pondéré par une cloche de 90 points autour de cette cible ; les exercices jamais vus pèsent 1,6 fois plus ;
 *   les 80 derniers vus sont exclus (les exercices de lettres ont leur propre fenêtre).
 * - Glicko : on évite de donner un exercice très incertain (RD > 150) à un apprenant lui-même incertain.
 * - Sous 1000 points, jamais plus de deux mots entiers d'affilée sans exercice de lettres ou mot seul.
 */
import { difficulteIdeale } from "./glicko.js";

export interface Candidat {
  id: string;
  type: string;
  score: number;
  rd: number;
}

export interface EtatTirage {
  x: number;
  rd: number;
  /** Identifiants des derniers exercices vus, du plus ancien au plus récent. */
  vues: string[];
}

export const REGLAGES_TIRAGE = {
  largeurCloche: 90,
  bonusJamaisVu: 1.6,
  exclusionRecents: 80,
  exclusionLettres: 40,
  seuilDebutant: 1000,
  rdIncertainExercice: 150,
} as const;

const estLettres = (type: string): boolean => type === "lettres" || type === "mot-seul";

export function choisir<C extends Candidat>(
  etat: EtatTirage,
  candidats: C[],
  typeDe: (id: string) => string | undefined,
  rng: () => number = Math.random,
  /** La difficulté visée. */
  visee: number = difficulteIdeale(etat.x),
): C | null {
  const R = REGLAGES_TIRAGE;
  const vuesLettres = etat.vues.filter((id) => estLettres(typeDe(id) ?? ""));
  const vuesMots = etat.vues.filter((id) => !estLettres(typeDe(id) ?? ""));
  const nbLettres = candidats.filter((c) => estLettres(c.type)).length;
  const recents = new Set([...vuesMots.slice(-R.exclusionRecents), ...vuesLettres.slice(-Math.min(R.exclusionLettres, nbLettres >> 1))]);
  const deja = new Set(etat.vues);
  let cand = candidats.filter((c) => !recents.has(c.id));
  if (!cand.length) return null;
  const derniers = etat.vues.slice(-2);
  const dues =
    etat.x < R.seuilDebutant && derniers.length === 2 && !derniers.some((id) => estLettres(typeDe(id) ?? ""))
      ? cand.filter((c) => estLettres(c.type))
      : [];
  if (dues.length) cand = dues;
  const scores = cand.map((c) => c.score);
  const ideal = Math.min(Math.max(...scores), Math.max(Math.min(...scores), visee));
  const incertain = etat.rd > R.rdIncertainExercice;
  const poids = cand.map((c) => {
    const d = (c.score - ideal) / R.largeurCloche;
    let w = Math.exp((-d * d) / 2) * (deja.has(c.id) ? 1 : R.bonusJamaisVu);
    if (incertain && c.rd > R.rdIncertainExercice) w *= Math.min(1, Math.max(0.05, (200 - etat.rd) / 100));
    return w + 1e-9;
  });
  let t = rng() * poids.reduce((u, v) => u + v, 0);
  let k = 0;
  while (k < cand.length - 1 && (t -= poids[k]!) > 0) k++;
  return cand[k] ?? null;
}
