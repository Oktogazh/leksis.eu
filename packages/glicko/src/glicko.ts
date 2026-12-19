/**
 * Glicko pour l'exercice à trous.
 *
 * Chacun, exercice ou apprenant, porte un score x et un écart d'incertitude RD (en points).
 * Même règle des deux côtés : très mobile au début (RD grand), de plus en plus stable ensuite.
 *
 *   q = ln(10) / 400                      g(RD) = 1 / √(1 + 3 q² RD² / π²)
 *   E = 1 / (1 + 10^(−g(RD_adv) × (x − x_adv) / 400))
 *   d² = 1 / (q² g(RD_adv)² E (1 − E))
 *   x  ← x + q / (1/RD² + 1/d²) × g(RD_adv) × (s − E)
 *   RD ← √(1 / (1/RD² + 1/d²))            (avec un plancher)
 *
 * Toutes les fonctions sont pures : le serveur les applique, le front s'en sert pour le simulateur
 * et le mode détails, et un rejeu du journal des parties redonne exactement les mêmes scores.
 */

/** Version de l'algorithme, écrite dans chaque partie du journal. Toute modification des formules ou des réglages la change. */
export const VERSION_ALGORITHME = "glicko-1.0.0";

export const Q = Math.LN10 / 400;

export const REGLAGES = {
  /** RD d'un exercice nouveau. */
  rdExerciceNouveau: 350,
  /** RD d'un apprenant qui a choisi son niveau (son choix nous apprend quelque chose). */
  rdApprenantNiveauChoisi: 200,
  /** RD d'un apprenant qui n'a pas choisi de niveau. */
  rdApprenantSansNiveau: 350,
  /** Score d'un apprenant qui n'a pas choisi de niveau. */
  scoreSansNiveau: 1000,
  rdPlancherExercice: 40,
  rdPlancherApprenant: 60,
  rdMax: 350,
  /**
   * Remontée du RD des apprenants avec l'absence : RD² += c² × jours.
   * c² = (150² − 60²) / 60 = 315 : un apprenant au plancher (60) revient à 150 après deux mois d'absence.
   */
  c2ParJour: (150 * 150 - 60 * 60) / 60,
  /**
   * Remontée du RD quand les résultats s'écartent nettement de la prédiction (remplace le ×1,6 après trois erreurs de la v9).
   * On suit une moyenne glissante exponentielle de (s − E) ; au-delà du seuil, le RD remonte au moins à rdEcart.
   */
  ecartLissage: 0.3,
  ecartSeuil: 0.35,
  ecartMinParties: 5,
  rdEcart: 150,
} as const;

export type Reglages = typeof REGLAGES;

/** Un camp : score et incertitude. */
export interface Cote {
  x: number;
  rd: number;
}

export const g = (rd: number): number => 1 / Math.sqrt(1 + (3 * Q * Q * rd * rd) / (Math.PI * Math.PI));

/** Probabilité que le camp (x) l'emporte sur l'adversaire (xAdv, rdAdv), au sens de Glicko. */
export const esperance = (x: number, xAdv: number, rdAdv: number): number =>
  1 / (1 + Math.pow(10, (-g(rdAdv) * (x - xAdv)) / 400));

/** Probabilité d'Elo brute (sans incertitude), celle qu'on lit « 400 points d'écart = 10 contre 1 ». */
export const esperanceElo = (x: number, xAdv: number): number => 1 / (1 + Math.pow(10, (xAdv - x) / 400));

export interface MajCote {
  avant: Cote;
  apres: Cote;
  /** Espérance de ce camp avant la partie. */
  e: number;
  /** K effectif : l'équivalent du K d'Elo pour cette partie (écart = K × (s − E)). */
  kEffectif: number;
  /** Écart appliqué au score. */
  ecart: number;
}

/** Met à jour un seul camp face à un adversaire, avec le résultat s (1, 0,5 ou 0) vu de ce camp. */
export function majCote(moi: Cote, adv: Cote, s: number, plancher: number): MajCote {
  const gA = g(adv.rd);
  const e = esperance(moi.x, adv.x, adv.rd);
  const d2 = 1 / (Q * Q * gA * gA * e * (1 - e));
  const den = 1 / (moi.rd * moi.rd) + 1 / d2;
  const kEffectif = (Q / den) * gA;
  const ecart = kEffectif * (s - e);
  const rd = Math.max(Math.sqrt(1 / den), plancher);
  return { avant: { ...moi }, apres: { x: moi.x + ecart, rd }, e, kEffectif, ecart };
}

/** Surprise, en bits, d'une issue s (1, 0,5 ou 0) prédite avec la probabilité e de réussite. */
export function surpriseBits(e: number, s: number): number {
  const p = Math.min(Math.max(e, 1e-12), 1 - 1e-12);
  return -(s * Math.log2(p) + (1 - s) * Math.log2(1 - p));
}

/** Entropie de l'issue (surprise moyenne attendue), en bits : 1 bit au plus, à 50 %. */
export function entropieBits(e: number): number {
  return surpriseBits(e, e);
}

export interface Partie {
  apprenant: MajCote;
  exercice: MajCote;
  /** Probabilité de réussite prédite pour l'apprenant (Glicko, en tenant compte du RD de l'exercice). */
  ePredit: number;
  /** Probabilité d'Elo brute, pour comparaison. */
  eElo: number;
  /** Surprise de l'issue, en bits. */
  surprise: number;
  /** Ce que le système a appris sur l'apprenant : baisse de son RD. */
  baisseRdApprenant: number;
  version: string;
}

/**
 * Une partie comptée. r est le résultat de l'apprenant : 1 gagné, 0,5 demi-point, 0 perdu.
 * Les deux mises à jour partent des valeurs d'avant la partie (mise à jour simultanée).
 */
export function jouer(apprenant: Cote, exercice: Cote, r: number, reglages: Reglages = REGLAGES): Partie {
  if (!(r === 0 || r === 0.5 || r === 1)) throw new Error(`résultat invalide : ${r}`);
  const a = majCote(apprenant, exercice, r, reglages.rdPlancherApprenant);
  const x = majCote(exercice, apprenant, 1 - r, reglages.rdPlancherExercice);
  return {
    apprenant: a,
    exercice: x,
    ePredit: a.e,
    eElo: esperanceElo(apprenant.x, exercice.x),
    surprise: surpriseBits(a.e, r),
    baisseRdApprenant: a.avant.rd - a.apres.rd,
    version: VERSION_ALGORITHME,
  };
}

/** RD d'un apprenant après une absence (jours, fractionnaires permis). */
export function rdApresAbsence(rd: number, jours: number, reglages: Reglages = REGLAGES): number {
  if (!(jours > 0)) return rd;
  return Math.min(reglages.rdMax, Math.sqrt(rd * rd + reglages.c2ParJour * jours));
}

/**
 * Suivi de l'écart entre résultats et prédictions (moyenne glissante de s − E).
 * Renvoie le nouvel écart lissé et le RD éventuellement remonté.
 */
export function suivreEcart(
  ecartLisse: number,
  s: number,
  e: number,
  rd: number,
  partiesComptees: number,
  reglages: Reglages = REGLAGES,
): { ecartLisse: number; rd: number; remonte: boolean } {
  const lisse = (1 - reglages.ecartLissage) * ecartLisse + reglages.ecartLissage * (s - e);
  if (partiesComptees >= reglages.ecartMinParties && Math.abs(lisse) > reglages.ecartSeuil && rd < reglages.rdEcart) {
    return { ecartLisse: 0, rd: reglages.rdEcart, remonte: true };
  }
  return { ecartLisse: lisse, rd, remonte: false };
}

/** Cible de réussite (75 %) et difficulté idéale : a − 400 × log10(0,75 / 0,25) = a − 191. */
export const CIBLE_REUSSITE = 0.75;
export const difficulteIdeale = (a: number, cible: number = CIBLE_REUSSITE): number =>
  a - 400 * Math.log10(cible / (1 - cible));
