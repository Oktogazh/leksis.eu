# La pertinence

On peut connaître la difficulté d’un trou sans qu’il apprenne quoi que ce soit. Si tout le monde le trouve dès que la traduction s’affiche, il
teste si l’on devine un mot d’après son sens dans une autre langue, pas si l’on connaît la langue étudiée.
La **pertinence** est le nombre qui le dit. Elle ne parle que du trou, jamais de vous.

## Ce que dit chaque exercice

| Ce qui s’est passé | Pertinence du trou | Votre niveau et la difficulté du trou |
|---|---|---|
| Juste au premier essai, avec la phrase seule | **+1** | une réussite entière |
| Faux, puis juste avec la traduction | **0** | **une demi-réussite** : la moitié des points d’une réussite entière |
| Passé, puis juste avec la traduction | **−1** | inchangés |
| Manqué ou passé encore, même avec la traduction | **+1** | une erreur entière |
| Manqué ou passé, et la phrase n’a pas de traduction | rien | une erreur entière |

Pourquoi ces valeurs :

- **Juste avec la phrase seule** : quelqu’un le savait, donc ce trou peut se savoir.
- **Manqué même avec la traduction** : le sens n’a pas suffi. Le trou demande une vraie connaissance de la langue.
- **Passé, puis juste avec la traduction** : il ne manquait que le sens. Le trou a été deviné grâce à lui.
- **Faux, puis juste avec la traduction** : vous avez essayé, et la traduction vous a remis sur la voie. Cela dit une chose pour le trou et une
  contre : il ne compte donc pas, et votre effort vaut la moitié des points.

La pertinence est la somme de ces valeurs, divisée par le nombre d’exercices : elle est toujours entre −1 et +1.

## Deux trous, dix exercices chacun

| | Juste tout de suite | Faux, puis juste | Passé, puis juste | Manqué deux fois | Pertinence |
|---|---|---|---|---|---|
| **Une terminaison de verbe** | 6 | 1 | 1 | 2 | $(6 + 0 - 1 + 2) / 10 = +0{,}7$ |
| **Un nom de ville** | 2 | 2 | 5 | 1 | $(2 + 0 - 5 + 1) / 10 = -0{,}2$ |

Le premier reste : on le sait ou on ne le sait pas. Le second s’en va : la traduction le donne.

## Quand un trou s’en va

Un trou est retiré pour de bon, pour tout le monde, quand il a eu au moins {{LEARNING_SETTINGS.failMinRounds}} exercices et que sa pertinence est de
**{{LEARNING_SETTINGS.failRelevance}} ou moins**. Il n’est alors plus joué ni refait. Dans des simulations où l’on passe la moitié de ce que l’on ne trouve pas, environ 1 trou ordinaire
sur 100 est perdu ainsi, et 7 à 9 sur 10 de ceux que la traduction donne et que peu de gens trouvent sans elle.

Un trou s’en va aussi dès que quelqu’un [le signale](/docs/exercise-settings#saying-what-is-wrong), quelle que soit sa pertinence.

## La pertinence n’est pas la difficulté

| | Difficulté | Pertinence |
|---|---|---|
| La question | Quel niveau faut-il pour le trouver ? | Vaut-il la peine d’être posé ? |
| Elle sert à | choisir des trous à votre niveau et compter vos points | retirer des trous |
| Un trou difficile | élevée | peut aller de −1 à +1 |

Un trou facile que tout le monde trouve tout de suite a une pertinence de +1 : c’est un bon trou, pour débuter. Un trou que personne ne trouve seul et que tout
le monde trouve avec la traduction passe pour difficile, et ne vaut rien. Le calcul de la difficulté est expliqué dans [Le calcul du niveau](/docs/rating).

## Avant le 25 décembre 2026

Un trou juste tout de suite comptait 0, un trou trouvé avec la traduction −1, que l’on ait essayé ou passé, et cet exercice ne rapportait pas de points. Un
trou s’en allait à −0,4 par exercice. Les trous déjà joués gardent leur compte : le serveur ne savait pas quels premiers essais avaient été passés. Les
niveaux ne sont pas recalculés non plus : la nouvelle règle compte à partir de ce jour.
