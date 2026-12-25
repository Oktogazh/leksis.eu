# La difficulté d’un trou

Votre niveau dit ce que vous savez ; la difficulté d’un trou dit combien il est dur à trouver. Les deux sont sur la même échelle, et chaque exercice fait bouger les deux.

## La difficulté de départ

Un nouveau trou part avec un $\mathrm{RD}$ (à quel point sa difficulté est incertaine) de {{GLICKO2.rdNew}} et une difficulté qui dépend de **la part du mot qu’il cache** :

```math
r_\text{départ} = D + {{LEARNING_SETTINGS.gapSpan}} \cdot \left(\frac{h - 1}{L - 1} - \frac{1}{2}\right)
```

arrondie à l’entier, où $h$ est le nombre de lettres cachées, $L$ le nombre de lettres du mot, et $D$ la difficulté propre de la phrase. Elle
vient des personnes qui ont [voté](/docs/votes) sur le texte affiché, une fois que les exercices ont
établi le niveau de certaines d’entre elles (le niveau moyen du quart le plus bas) ; sinon de son corpus (`difficulty`, voir
[le format des corpus](/docs/corpus-format)) ; sinon elle est de {{LEARNING_SETTINGS.ungraded}}. Une seule lettre cachée part {{LEARNING_SETTINGS.gapSpan}} / 2 points
sous la phrase, et le départ monte à mesure qu’il reste moins de lettres pour aider. Dans une phrase dont rien ne dit la difficulté :

| Lettres cachées | Départ |
|---|---|
| une | 0 |
| deux sur huit | 57 |
| deux sur quatre | 133 |
| quatre sur cinq | 300 |
| sept sur huit | 343 |

Dans une écriture sans espaces, où un trou fait un caractère, il part comme une lettre seule. Ensuite, ce sont les
exercices qui décident : voir [Le calcul du niveau](/docs/rating).

Jusqu’au 23 décembre 2026, le départ ne dépendait que du type du trou (0, 200 ou 300 ; avant le 22 décembre 2026, 800,
1000 ou 1100). Les trous déjà joués ont gardé leur difficulté.

## La vie d’un trou

Chaque trou est dans l’un de ces trois états :

- **à l’essai** : nouveau, encore en train d’être mesuré.
- **éprouvé** : jouable et digne de confiance. Un trou à l’essai devient éprouvé après
  {{LEARNING_SETTINGS.provenPlays}} exercices comptés, une fois son RD à {{LEARNING_SETTINGS.provenRd}} ou moins.
- **écarté** : gardé seulement pour ne pas être essayé à nouveau. Un trou est écarté, à n’importe quel moment, quand il a
  eu au moins {{LEARNING_SETTINGS.failMinRounds}} exercices et que sa [pertinence](/docs/relevance) est de {{LEARNING_SETTINGS.failRelevance}} ou moins : la traduction le donne. Ou dès qu’une personne [le signale](/docs/reporting). Un trou écarté
  n’est plus jamais joué ni recréé.

Les trous à l’essai et les trous éprouvés sont joués de la même façon : ce qui compte, c’est le nombre de fois où un trou
a été joué.

La façon dont la pertinence est comptée, et pourquoi, a [sa propre page](/docs/relevance).

Un document d’exercice contient au plus {{LEARNING_SETTINGS.maxMasks}} trous. Sa propre difficulté, qui ne sert que de
repère, est la moyenne des difficultés (et des RD) de ses trous non écartés. Il est créé par le premier exercice compté
sur sa phrase.
