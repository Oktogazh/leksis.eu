/**
 * Barème « comprendre, pas deviner » (Alan, 2026-12-15 ; v8, inchangé en v9 et en v10).
 *
 * La maîtrise d'une langue mesure la capacité à comprendre ou connaître un mot, pas à le deviner.
 *
 * | Ce qui se passe                                                  | Score                         | Pertinence |
 * |------------------------------------------------------------------|-------------------------------|-----------|
 * | Juste au premier essai                                           | gagné (r = 1)                 | —         |
 * | Juste au second essai après « presque » (une lettre d'écart)     | demi-point (r = 0,5)          | —         |
 * | « Voir la traduction », puis trouvé                              | partie nulle : rien ne bouge  | −1        |
 * | Faux, la traduction s'affiche, puis trouvé                       | partie nulle                  | −1        |
 * | Faux, puis toujours pas trouvé avec la traduction (ou abandon)   | perdu (r = 0)                 | +1        |
 * | Faux, pas de traduction : la correction s'affiche                | perdu (r = 0)…                | —         |
 * | … puis l'apprenant propose une traduction de la phrase           | points rendus : partie nulle  | −1        |
 *
 * Une partie nulle n'entre ni dans le taux de réussite ni dans le nombre de parties.
 */

export type Decision =
  | { action: "presque" }
  | { action: "compter"; r: 1 | 0.5 | 0; rendable: boolean; pertinence: 0 }
  | { action: "attente" }
  | { action: "nulle"; pertinence: -1 }
  | { action: "perdu-attente"; r: 0; pertinence: 1 };

export interface PremierEssai {
  juste: boolean;
  presque: boolean;
  /** 1 : premier essai ; 2 : second essai après « presque ». */
  essai: 1 | 2;
  /** L'apprenant a demandé la traduction avant de répondre. */
  aide: boolean;
  /** Une traduction utilisable existe dans la langue connue. */
  traductionExiste: boolean;
}

export function decidePremierEssai(p: PremierEssai): Decision {
  if (p.essai === 1 && p.presque && !p.aide) return { action: "presque" };
  if (p.juste && !p.aide) return { action: "compter", r: p.essai === 2 ? 0.5 : 1, rendable: false, pertinence: 0 };
  if (p.traductionExiste) return { action: "attente" };
  return { action: "compter", r: 0, rendable: true, pertinence: 0 };
}

/** Second essai avec la traduction sous les yeux : trouvé → partie nulle ; pas trouvé → la partie en attente est perdue. */
export function decideSecondEssai(trouve: boolean): Decision {
  return trouve ? { action: "nulle", pertinence: -1 } : { action: "perdu-attente", r: 0, pertinence: 1 };
}

/** Partie en attente abandonnée (on passe à la suite sans second essai) : perdue. */
export function decideAbandon(): Decision {
  return { action: "perdu-attente", r: 0, pertinence: 1 };
}
