/**
 * Garde-fous contre les tricheurs.
 *
 * Un tricheur produit un bruit orienté (il réussit tout), qui ne s'annule pas en moyenne. Trois garde-fous :
 *  1. ne compter que les parties dont le serveur a émis l'exercice (voir `emissions` dans service.ts) ;
 *  2. limiter le débit par identifiant (et la création de sessions par adresse) ;
 *  3. donner moins de poids aux résultats invraisemblables (temps de réponse impossibles, aucun échec sur une longue
 *     série difficile) : le poids réduit l'effet de la partie sur l'EXERCICE, pas sur l'apprenant.
 * Toutes les parties restent dans le journal, avec leur poids : on peut rejouer sans les tricheurs.
 *
 * En mémoire, dans le processus, comme la limite de Leksis (un seul processus sur un seul VPS).
 */

export const REGLAGES_ANTITRICHE = {
  /** Écart minimal entre deux réponses d'un même apprenant. */
  intervalleMinMs: 400,
  /** Réponses par heure et par apprenant, au plus. */
  reponsesParHeure: 900,
  /** Sessions créées par heure et par adresse, au plus. */
  sessionsParHeure: 30,
  /** Temps de réponse en dessous duquel un mot entier est invraisemblable. */
  tempsMinMotMs: 900,
  tempsMinLettreMs: 350,
  /** Série examinée pour les résultats invraisemblables. */
  serieInvraisemblable: 30,
  /** Si toutes les parties de la série sont gagnées alors que la prédiction moyenne était sous ce seuil : suspect. */
  esperanceMoyenneMax: 0.6,
  poidsSuspect: 0.25,
} as const;

type Fenetre = { debut: number; n: number; dernier: number };

export class LimiteDebit {
  private m = new Map<string, Fenetre>();
  constructor(private parHeure: number, private intervalleMs = 0) {
    const t = setInterval(() => {
      const lim = Date.now() - 3600_000;
      for (const [k, v] of this.m) if (v.dernier < lim) this.m.delete(k);
    }, 600_000);
    t.unref();
  }
  /** Renvoie null si permis, sinon le nombre de ms à attendre. */
  verifier(cle: string, maintenant = Date.now()): number | null {
    const f = this.m.get(cle);
    if (!f || maintenant - f.debut > 3600_000) {
      this.m.set(cle, { debut: maintenant, n: 1, dernier: maintenant });
      return null;
    }
    if (maintenant - f.dernier < this.intervalleMs) return this.intervalleMs - (maintenant - f.dernier);
    if (f.n >= this.parHeure) return 3600_000 - (maintenant - f.debut);
    f.n++;
    f.dernier = maintenant;
    return null;
  }
}

/** Poids d'une partie pour la mise à jour de l'exercice (1 : normal ; 0 : ignorée pour l'exercice). */
export function poidsPartie(args: {
  dureeMs: number;
  type: string;
  /** Les dernières parties comptées de l'apprenant : r et E prédit. */
  historique: { r: number; e: number }[];
}): { poids: number; raisons: string[] } {
  const R = REGLAGES_ANTITRICHE;
  const raisons: string[] = [];
  let poids = 1;
  const tmin = args.type === "mot" || args.type === "passage" ? R.tempsMinMotMs : R.tempsMinLettreMs;
  if (args.dureeMs < tmin) {
    poids = 0;
    raisons.push(`réponse en ${args.dureeMs} ms`);
  }
  const h = args.historique.slice(-R.serieInvraisemblable);
  if (h.length >= R.serieInvraisemblable && h.every((x) => x.r === 1)) {
    const em = h.reduce((s, x) => s + x.e, 0) / h.length;
    if (em < R.esperanceMoyenneMax) {
      poids = Math.min(poids, R.poidsSuspect);
      raisons.push(`${h.length} réussites de suite pour une prédiction moyenne de ${Math.round(em * 100)} %`);
    }
  }
  return { poids, raisons };
}
