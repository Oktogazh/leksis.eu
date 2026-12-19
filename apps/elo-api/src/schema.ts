/**
 * Modèle de données de la base `elo`.
 *
 * Tout est recalculable : les scores dérivent du journal des parties (`parties`, ajout seul).
 */

export const COLLECTIONS_DOCUMENTS = [
  "sources", // Belebele, fluens, synthétique Claude, locuteur (nom, licence, lien)
  "phrases", // langue, texte, source, passage, alignement FLORES, version, statut
  "exercices", // type (mot-seul, lettres, mot, passage), phrase, trou, réponses, score, RD, n, pertinence, version, auteur…
  "apprenants", // identifiant anonyme et/ou DID, réglages
  "niveaux", // apprenant × langue apprise → score, RD, n, dernière activité, partie en attente
  "parties", // journal en ajout seul
  "emissions", // exercices émis par le serveur (seules les réponses à un exercice émis comptent, §4.2)
  "traductions",
  "enregistrements", // voix (plus tard)
  "notes", // notes après un exercice (§5)
  "lemmes",
  "corrections", // atelier des locuteurs (§6) : propositions, corrections appliquées, versions
  "signalements",
  "bilans", // bilans de progression (palier 3, plus tard)
  "contributeurs", // DID validés par Alan (§11) : écriture directe des données linguistiques
  "reglages", // réglages modifiables sans redéploiement (seuils de l'atelier…)
  "etatFirehose",
] as const;

export const COLLECTIONS_ARETES = [
  "alignee", // phrase ↔ phrase (même phrase FLORES), en étoile vers la phrase anglaise
  "traduit", // traduction → phrase
  "explique", // note → exercice ou lemme
  "contient", // phrase → lemme
  "remplace", // version d'exercice → version précédente
] as const;

export interface IndexDef {
  collection: string;
  name: string;
  fields: string[];
  unique?: boolean;
  sparse?: boolean;
}

export const INDEX: IndexDef[] = [
  { collection: "exercices", name: "idx_langue_statut_score", fields: ["langue", "statut", "score"] },
  { collection: "exercices", name: "idx_langue_type_statut_score", fields: ["langue", "type", "statut", "score"] },
  { collection: "exercices", name: "idx_phrase", fields: ["phrase"], sparse: true },
  { collection: "exercices", name: "idx_mot", fields: ["langue", "mot"] },
  { collection: "phrases", name: "idx_alignement_langue", fields: ["alignement", "langue"], sparse: true },
  { collection: "phrases", name: "idx_langue", fields: ["langue"] },
  { collection: "traductions", name: "idx_phrase_langue", fields: ["phrase", "langue"], sparse: true },
  { collection: "traductions", name: "idx_exercice_langue", fields: ["exercice", "langue"], sparse: true },
  { collection: "niveaux", name: "idx_langue_x", fields: ["langue", "x"] },
  { collection: "niveaux", name: "idx_apprenant", fields: ["apprenant"] },
  { collection: "parties", name: "idx_apprenant_date", fields: ["apprenant", "date"] },
  { collection: "parties", name: "idx_exercice", fields: ["exercice"] },
  { collection: "emissions", name: "idx_apprenant_date", fields: ["apprenant", "date"] },
  { collection: "apprenants", name: "idx_secret", fields: ["secretHash"], unique: true, sparse: true },
  { collection: "apprenants", name: "idx_did", fields: ["did"], sparse: true },
  { collection: "signalements", name: "idx_exercice", fields: ["exercice"] },
  { collection: "corrections", name: "idx_exercice_statut", fields: ["exercice", "statut"] },
  { collection: "corrections", name: "idx_langue_statut", fields: ["langue", "statut"] },
  { collection: "notes", name: "idx_langue_formes", fields: ["langue", "formes[*]"] },
  { collection: "contributeurs", name: "idx_did", fields: ["did"], unique: true },
];

/** Réglages par défaut de l'atelier (§6, §11 : rien de définitif, tout est réglable dans la collection `reglages`). */
export const REGLAGES_ATELIER_DEFAUT = {
  _key: "atelier",
  /** Accès automatique : score de l'apprenant ≥ score de l'exercice + cet écart (400 = 10 contre 1). */
  ecartAccesAuto: 400,
  /** Les corrections venues d'un accès automatique attendent l'accord d'un second relecteur. */
  secondRelecteur: true,
  /** RD donné au nouvel exercice quand on change le trou ou la réponse. */
  rdNouvelleVersion: 200,
  /** Montrer la traduction d'un mot seul quand elle existe (question 1 du §10, provisoire). */
  traductionMotSeul: true,
};
