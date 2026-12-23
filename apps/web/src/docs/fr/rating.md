# Le calcul du niveau

Leksis mesure les personnes et les exercices avec **Glicko-2** (Mark Glickman, *Example of the Glicko-2
system*, 2013), avec deux changements décrits plus bas. Chaque nombre de cette page est lu dans le code qui
tourne (`packages/glicko/src/glicko2.ts` et `packages/types/src/learning.ts`) : la page ne peut donc pas
s’en écarter. La version actuelle de l’algorithme, inscrite dans chaque réponse enregistrée, est
`{{GLICKO2_VERSION}}`.

## Joueurs et parties

Chaque **personne** a, pour chaque langue qu’elle étudie, trois nombres :

- une valeur *r* : son niveau (plus il est haut, mieux c’est) ;
- un écart *RD* (*rating deviation*) : à quel point ce niveau est encore incertain (élevé veut dire « on ne
  sait pas encore ») ;
- une volatilité *σ* : à quel point ses résultats sont irréguliers.

Chaque **trou** (un seul trou dans une seule phrase, voir [les réglages](/docs/exercise-settings)) a les
trois mêmes nombres : son *r* est sa difficulté.

Un **exercice** est une partie entre la personne et le trou. Le résultat *s* de la personne vaut 1 (gagné),
½ (un demi-point) ou 0 (perdu) ; celui du trou est 1 − *s*. Les deux côtés sont mis à jour à partir de leurs
valeurs d’avant l’exercice, l’ordre des calculs n’a donc pas d’importance.

| Valeurs de départ | *r* | *RD* | *σ* |
|---|---|---|---|
| Une nouvelle personne, dans chaque langue étudiée | {{GLICKO2.learnerRating}} | {{GLICKO2.rdNew}} | {{GLICKO2.volNew}} |
| Un nouveau trou | sa difficulté de départ | {{GLICKO2.rdNew}} | {{GLICKO2.volNew}} |

On a un niveau par langue **étudiée**, quelle que soit la langue de l’aide.
On commençait à 1000 jusqu’au 22 décembre 2026, puis à 200 jusqu’au 23 décembre 2026 ; les niveaux qui
existaient déjà ont été conservés.

## Comment un exercice est noté

Votre réponse est comparée au texte caché une fois les deux normalisés : Unicode NFC, caractères invisibles
enlevés, espaces réduits, toutes les apostrophes ramenées à une seule, majuscules ignorées, ponctuation des
bords retirée ; pour les langues en cyrillique, les accents toniques sont ignorés, ґ compte comme г, et une
lettre latine qui ressemble à une lettre cyrillique (tapée par erreur sur le mauvais clavier) compte comme
elle (et l’inverse pour le français, le breton et l’anglais).

| Ce qui s’est passé | Résultat *s* | Niveaux |
|---|---|---|
| Juste du premier coup, sans afficher la traduction | 1 | mis à jour |
| À une lettre près au premier essai (« presque ») : vous avez un deuxième essai | — | rien n’est encore compté |
| Juste au deuxième essai, après « presque » | ½ | mis à jour |
| Juste, mais seulement après avoir affiché la traduction | ne compte pas | **inchangés** |
| Faux | 0 | mis à jour |

« À une lettre près » veut dire une distance de Levenshtein de 1, comptée en groupes de graphèmes (ce que
l’on voit comme un seul caractère), seulement sur un mot caché d’au moins trois graphèmes, et seulement pour
le trou « mot sauf sa première lettre » : quand on vous demande une lettre ou un morceau de mot, il n’y a pas
de « presque ».

La traduction sert aussi à calculer la **pertinence** d’un trou, qui décide s’il teste vraiment quelque
chose : un trou trouvé seulement avec la traduction compte −1 (il a été deviné d’après le sens, pas connu), un
trou manqué même avec la traduction compte +1 (il testait une vraie connaissance). Voir
[la vie d’un trou](/docs/exercise-settings#the-life-of-a-mask).

## Glicko-2, étape par étape

Ces valeurs sont d’abord ramenées à l’échelle interne de Glicko-2 :

```
μ = (r − {{GLICKO2.centre}}) / {{GLICKO2.scale}}
φ = RD / {{GLICKO2.scale}}
```

Pour un joueur (μ, φ, σ) contre un seul adversaire (μⱼ, φⱼ), avec le résultat *s*, sur une période :

```
g(φⱼ) = 1 / √(1 + 3·φⱼ² / π²)
E     = 1 / (1 + exp(−g(φⱼ) · (μ − μⱼ)))       résultat attendu
v     = 1 / (g(φⱼ)² · E · (1 − E))             variance estimée
Δ     = v · g(φⱼ) · (s − E)                    progrès estimé
```

**Nouvelle volatilité.** Avec a = ln(σ²) et la constante du système τ = {{GLICKO2.tau}}, on cherche la racine
de

```
f(x) = eˣ·(Δ² − φ² − v − eˣ) / (2·(φ² + v + eˣ)²) − (x − a) / τ²
```

par la méthode Illinois (fausse position), en partant de A = a et de B = ln(Δ² − φ² − v) quand
Δ² > φ² + v, sinon de B = a − k·τ pour le plus petit k ≥ 1 tel que f(a − k·τ) ≥ 0 ; on s’arrête quand
|B − A| ≤ ε = {{GLICKO2.epsilon}} (au plus 100 itérations). Alors σ′ = e^(A/2).

**Nouvel écart et nouveau niveau.**

```
φ*  = √(φ² + σ′²)
φ′  = 1 / √(1/φ*² + 1/v)
μ′  = μ + φ′² · g(φⱼ) · (s − E)
r′  = {{GLICKO2.scale}} · μ′ + {{GLICKO2.centre}}
RD′ = {{GLICKO2.scale}} · φ′
```

Jusqu’ici, c’est du Glicko-2 ordinaire, avec un exercice par période.

## Premier changement : le poids de l’exercice

La difficulté d’un tout nouveau trou est une supposition : un seul exercice contre lui en dit peu sur vous.
La mise à jour de la **personne** est donc multipliée par un poids *w* :

```
x ← x + w · (x′ − x)        pour x dans { r, RD, σ }
```

**La certitude du trou.** *w* est d’abord la certitude du trou, qui ne dépend que de son RD :

```
c = clamp( {{GLICKO2.certaintyMin}} + (1 − {{GLICKO2.certaintyMin}}) · ({{GLICKO2.rdMax}} − RD_trou) / ({{GLICKO2.rdMax}} − {{GLICKO2.rdCertain}}),  {{GLICKO2.certaintyMin}},  1 )
```

soit {{GLICKO2.certaintyMin}} pour un trou dont le RD est de {{GLICKO2.rdMax}} (jamais joué), puis une montée
en ligne droite jusqu’à 1 quand son RD descend à {{GLICKO2.rdCertain}} ou moins. `clamp(x, a, b)` ramène x entre
a et b.

**Une fois votre niveau connu, un nouveau trou compte beaucoup plus.** Sa difficulté de départ découle de ce
qu’il cache : c’est une meilleure supposition que ne le dit un RD de {{GLICKO2.rdMax}}. Dans votre mise à jour
(E, v et *c*), le RD du trou est donc lu comme valant au plus

```
{{GLICKO2.rdMaskSeen}} + ({{GLICKO2.rdMax}} − {{GLICKO2.rdMaskSeen}}) · u        u = clamp( (RD − {{GLICKO2.runRd.0}}) / ({{GLICKO2.runRd.1}} − {{GLICKO2.runRd.0}}), 0, 1 )      où RD est le vôtre
```

Avec un RD de {{GLICKO2.runRd.0}} ou moins, un trou que personne n’a joué pèse 0,8. La mise à jour du trou
lui-même garde son vrai RD : un trou qui part beaucoup trop bas sort donc de votre zone dès la première erreur,
et ne peut pas vous coûter deux fois.

**Plusieurs réponses qui vont dans le même sens.** Une réponse sur un trou inconnu prouve peu, mais plusieurs
de suite prouvent quelque chose. Tant que votre propre niveau est incertain, vos {{GLICKO2.runLength}} dernières
réponses peuvent donc augmenter le poids :

```
série = u · e        u comme ci-dessus

pour une réussite : e = bonnes réponses de suite, celle-ci comprise, au plus {{GLICKO2.runLength}},  / {{GLICKO2.runLength}}
pour une erreur :   e = clamp( (erreurs parmi les {{GLICKO2.runLength}} dernières réponses, celle-ci comprise, − 1) / 2, 0, 1 )

w = max(c, série)
```

Une première réussite, peut-être due à la chance, fait ainsi monter une nouvelle personne d’environ 35 points,
et sept d’affilée la portent à plus de 500 ; une erreur sur un trou inconnu coûte peu, une deuxième peu après
coûte davantage. Quand votre RD est de {{GLICKO2.runRd.0}} ou moins, *u* = 0 : vos exercices ne pèsent que la
certitude du trou.

Tant que les bonnes réponses se suivent, la part *série* de la baisse de RD est annulée : chaque réponse dit que votre niveau est plus haut, aucune ne dit où il s’arrête.

**Les réussites qui ne prouvent rien.** Trouver un trou bien plus facile que votre niveau ne dit rien de
celui-ci. Pour une réussite, *c* et *série* sont tous deux multipliés par

```
clamp( ({{GLICKO2.farBelow.1}} − (r − r_trou)) / ({{GLICKO2.farBelow.1}} − {{GLICKO2.farBelow.0}}), 0, 1 )
```

Les réussites comptent donc entièrement jusqu’à {{GLICKO2.farBelow.0}} points au-dessus du trou, et plus du tout
à partir de {{GLICKO2.farBelow.1}}. Dans une langue dont tous les trous sont faciles, le niveau d’une personne qui
la parle couramment finit donc par s’arrêter.

La mise à jour du **trou** lui-même n’est jamais pondérée.

## Deuxième changement : un niveau ne descend jamais sous 0

Après la mise à jour, `r ← max({{GLICKO2.learnerFloor}}, r)` pour la personne. Les trous n’ont pas de plancher.

## Les limites de RD

Une fois le poids appliqué, RD est maintenu entre un plancher et {{GLICKO2.rdMax}} : le plancher est de
{{GLICKO2.rdMinLearner}} pour une personne et de {{GLICKO2.rdMinMask}} pour un trou. Grâce à lui, un niveau peut
toujours bouger : un écart réduit à rien le figerait. Celui des personnes est assez élevé pour que, une fois votre niveau
établi, une réussite ordinaire sur un trou connu vaille 8 points ou plus : environ 9, pour 26 perdus en cas
d’erreur. Sur un nouveau trou, c’est environ 7, pour 20 perdus. Avec un plancher plus haut, chaque exercice
vaudrait plus, mais les niveaux oscilleraient davantage : dans les simulations, le vôtre est d’ordinaire à
environ ±57 du vrai.

## Le temps sans jouer

Le RD d’une personne augmente tant qu’elle ne joue pas : c’est l’étape 6 de Glicko-2, appliquée une fois par
jour d’absence (les fractions de jour comptent) :

```
RD = min({{GLICKO2.rdMax}}, {{GLICKO2.scale}} · √(φ² + jours · σ²))
```

Ce calcul est fait à chaque lecture et n’est jamais enregistré. Quand vous revenez après une longue pause, votre
niveau bouge donc à nouveau plus vite, jusqu’à se stabiliser.

## Changer d’appareil

Si vous [enregistrez vos progrès sur votre compte](/docs/courses#saving-your-progress-on-your-account), un autre
appareil peut reprendre votre niveau. Les exercices sont comptés appareil par appareil, pour qu’aucun ne le soit
deux fois :

- si un côté connaît tous les exercices de l’autre, c’est son niveau qui vaut ;
- si chacun connaît des exercices que l’autre n’a pas, le niveau est la moyenne des deux, pondérée par ces
  exercices.

La fiche est sur votre compte, vous pouvez donc la modifier. Un niveau repris de là est par conséquent une
déclaration, à confirmer en jouant. Soit *m* l’écart entre ce niveau et celui que cet appareil avait
({{GLICKO2.learnerRating}} si vous n’y avez jamais joué) :

```
RD        = max( RD de ce niveau,  min({{LEARNING_SETTINGS.takenUpRd}}, m) )
exercices = min( {{LEARNING_SETTINGS.confirmRounds}},  ⌈m / {{LEARNING_SETTINGS.confirmPoints}}⌉ )
```

Plus le niveau bouge, moins il est tenu pour certain : un niveau faux est ainsi vite corrigé. Pendant ce nombre
d’*exercices* comptés, votre propre niveau bouge comme d’habitude, mais pas la difficulté des trous : tout le monde
les partage, et un niveau déclaré ne doit pas servir à les mesurer. Vos dernières réponses repartent aussi de rien.

## Exemples chiffrés

Une nouvelle personne (r 300, RD 350, σ 0,06) joue un trou dont la difficulté est aussi de 300. Le résultat attendu
est de 0,5 des deux côtés.

| Trou | Résultat | Réponses d’avant | *w* | La personne après | Le trou après |
|---|---|---|---|---|---|
| nouveau (RD 350) | gagné | aucune | 0,2 | r 332,5, RD 340,5 | r 137,7, RD 290,3 |
| nouveau (RD 350) | gagné | quatre justes de suite | 1 | r 462,3, RD 350 | r 137,7, RD 290,3 |
| nouveau (RD 350) | perdu | aucune | 0,1 | r 283,8, RD 344,0 | r 462,3, RD 290,3 |
| nouveau (RD 350) | perdu | une fausse, une juste | 0,5 | r 218,8, RD 320,2 | r 462,3, RD 290,3 |
| éprouvé (RD 80) | gagné | aucune | 1 | r 475,0, RD 270,4 | r 287,8, RD 79,7 |
| éprouvé (RD 80) | perdu | aucune | 1 | r 125,0, RD 250,5 | r 312,2, RD 79,7 |

Une personne au niveau établi (r 700, RD {{GLICKO2.rdMinLearner}}) joue un trou de difficulté 500, comme ceux qu’on
lui propose :

| Trou | Résultat | *w* | La personne après | Le trou après |
|---|---|---|---|---|
| nouveau (RD 350) | gagné | 0,8 | r 706,9 | r 401,2, RD 267,8 |
| nouveau (RD 350) | perdu | 0,8 | r 680,4 | r 801,4, RD 267,8 |
| éprouvé (RD 80) | gagné | 1 | r 708,6 | r 491,4, RD 79,2 |
| éprouvé (RD 80) | perdu | 1 | r 673,6 | r 526,4, RD 79,2 |

Pendant ce temps, le nouveau trou bouge beaucoup : c’est lui que l’on est encore en train de mesurer.

## Tout rejouer

Chaque fonction est pure, et chaque réponse est gardée dans un journal où l’on ne fait qu’ajouter, avec les valeurs
d’avant et d’après et la version de l’algorithme. Rejouer le journal depuis le début redonne les mêmes valeurs (les
dernières réponses dont dépend un poids s’y trouvent) ; tout changement d’une formule ou d’une constante de cette
page change le nom de la version.
