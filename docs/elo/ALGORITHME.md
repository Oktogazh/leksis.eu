# Comment ça marche

Cette page explique comment l'application mesure ton niveau et la difficulté de chaque exercice, et ce qu'elle cherche à apprendre sur l'apprentissage lui-même. Le même texte est dans `docs/elo/ALGORITHME.md` du dépôt Leksis. Degré de certitude : **sûr** (vérifié), **probable**, **hypothèse** (à tester).

## 1. Le modèle : un score pour toi, une difficulté pour chaque exercice

Tu as un **score par langue apprise**, quelle que soit la langue que tu parles. Chaque exercice (un mot seul où il manque une lettre, quelques lettres dans une phrase courte, un mot dans une phrase, un passage) a une **difficulté** sur la même échelle.

La probabilité que tu réussisses un exercice se lit sur l'écart entre les deux :

```
E = 1 / (1 + 10^((difficulté − score) / 400))
```

**400 points d'écart = 10 contre 1** : avec 400 points de plus que l'exercice, tu le réussis environ 10 fois sur 11 ; à égalité, une fois sur deux. C'est l'échelle des échecs (Elo).

## 2. Rasch et la régression logistique

Cette formule est celle du **modèle de Rasch** (1960), une régression logistique à deux paramètres : ton niveau et la difficulté de l'exercice. Chaque partie fait un petit pas de descente de gradient sur cette régression : on rapproche la prédiction du résultat observé. La taille de ce pas s'appelle **K**.

## 3. Glicko : un score et une incertitude

Un pas fixe pose un problème : au début, on ne sait rien, il faudrait de grands pas ; plus tard, on sait beaucoup, il en faudrait de petits. **Glicko** (Glickman, 1999) règle cela en donnant à chacun, toi comme chaque exercice, un **écart d'incertitude** (RD, en points) en plus du score.

- Le pas d'une mise à jour est proportionnel à **ton** incertitude : très mobile au début, de plus en plus stable ensuite.
- La confiance accordée à l'adversaire dépend de **son** incertitude : une partie contre un exercice encore inconnu ne t'apprend presque rien, et fait beaucoup bouger l'exercice.
- La **même règle** vaut pour les apprenants et pour les exercices.

```
q = ln(10) / 400                    g(RD) = 1 / √(1 + 3 q² RD² / π²)
E = 1 / (1 + 10^(−g(RD_adv) × (x − x_adv) / 400))
d² = 1 / (q² g(RD_adv)² E (1 − E))
x  ← x + q / (1/RD² + 1/d²) × g(RD_adv) × (s − E)
RD ← √(1 / (1/RD² + 1/d²))
```

| | exercice nouveau | apprenant qui choisit un niveau | apprenant qui ne choisit pas |
|---|---|---|---|
| score de départ | voir §9 | 400 / 800 / 1200 / 1600 / 2000 | 1000 |
| incertitude de départ (RD) | 350 | 200 | 350 |
| incertitude minimale | 40 | 60 | 60 |
| incertitude qui remonte avec l'absence | non | oui : de 60 à 150 en deux mois | oui |

Le **K effectif** est l'équivalent du K d'Elo pour une partie (écart = K × (résultat − prédiction)). Pour une partie à la cible de réussite contre un adversaire bien connu :

| parties jouées | 0 | 1 | 2 | 5 | 10 | 20 | 40 |
|---|---|---|---|---|---|---|---|
| RD (départ 350) | 350 | 266 | 223 | 162 | 122 | 89 | 64 |
| K effectif (départ 350) | 395 | 278 | 215 | 127 | 76 | 42 | 22 |
| RD (départ 200) | 200 | 180 | 165 | 136 | 110 | 84 | 62 |
| K effectif (départ 200) | 178 | 150 | 129 | 92 | 62 | 37 | 21 |

**Exemple** : apprenant à 700 (RD 60), exercice nouveau à 1000 (RD 350), réussite. L'exercice descend d'environ **387 points** (à 613) ; l'apprenant ne gagne qu'environ **10 points**. Le simulateur, en haut de cette page, refait ce calcul avec le code du serveur.

Si tes résultats s'écartent nettement de la prédiction pendant plusieurs parties (une série d'échecs inattendus, par exemple), ton incertitude remonte : le système réapprend vite où tu en es.

## 4. La cible de réussite

Le serveur choisit un exercice dont la difficulté est proche de celle que tu réussirais à **75 %** : `score − 400 × log10(0,75 / 0,25) = score − 191`. Le tirage est pondéré par une cloche de 90 points autour de cette cible ; les exercices jamais vus sont un peu favorisés, les 80 derniers sont écartés. Il évite de donner un exercice très incertain à un apprenant lui-même incertain : deux inconnues ne s'apprennent rien. Sous 1000 points, tu ne fais jamais plus de deux mots entiers d'affilée sans un exercice de lettres.

Le taux de réussite réel s'écarte de 75 % tant que les difficultés des exercices sont encore incertaines (simulation : environ 68 %).

## 5. La surprise et l'information

### Ce qui est sûr

- La **surprise** d'un événement de probabilité *p* vaut `−log2 p` **bits** (Shannon, 1948). Une réussite prédite à 75 % surprend de 0,415 bit ; un échec, de 2 bits.
- La **surprise moyenne** d'une partie, l'entropie de son issue, vaut `H(p) = −p log2 p − (1−p) log2 (1−p)`. Elle vaut **1 bit au plus, quand p = 50 %**.
- L'exercice reprend directement **l'expérience de Shannon (1951)**, « Prediction and Entropy of Printed English » : faire deviner un texte lettre après lettre pour mesurer son entropie. Il trouvait de l'ordre d'**un bit par lettre** pour l'anglais. Un exercice à trous est une mesure de surprise : il compte ce que le texte t'apprend encore.

| réussite visée | surprise si réussi | surprise si échoué | surprise moyenne | ce que le système apprend sur toi, p(1−p) |
|---|---|---|---|---|
| 50 % | 1 bit | 1 bit | **1 bit** | 0,25 (le maximum) |
| 75 % (cible actuelle) | 0,42 | 2 | 0,81 | 0,19 |
| 85 % | 0,23 | 2,74 | 0,61 | 0,13 |

### Ce qui reste une hypothèse

L'idée qui guide le projet : **on apprend en optimisant la surprise**. Trop de surprise, on ne retient rien ; pas assez, on n'apprend rien ; une surprise **d'environ un bit** serait la bonne vitesse de découverte. **C'est une hypothèse, pas un résultat établi.** Deux résultats tirent en sens contraire :

- 50 % de réussite maximise la surprise, et ce que le système apprend sur toi ;
- la **règle des 85 %** (Wilson, Shenhav, Straccia et Cohen, 2019, « The Eighty Five Percent Rule for optimal learning », *Nature Communications*) montre qu'un apprentissage par descente de gradient progresse le plus vite autour de **85 % de réussite**, soit environ **0,6 bit** de surprise moyenne ;
- enfin, tomber à 40 % de réussite décourage : la motivation compte aussi.

Attention à un biais : l'entropie d'un texte (un bit par lettre) et la surprise qui fait le mieux apprendre sont deux choses distinctes ; que les deux tombent sur « un bit » est élégant, mais ne prouve rien.

### Ce qu'on mesure pour trancher

Chaque partie garde dans le journal du serveur : la prédiction *E*, la **surprise de l'issue** en bits, la baisse de ton incertitude (ce que le système a appris), et plus tard la surprise du mot masqué dans son contexte, mesurée par un modèle de langue. On pourra alors compter, pour chaque mot, **la surprise reçue jusqu'à son acquisition** (réussi dans trois contextes différents, à au moins deux jours d'intervalle), avec ou sans exercices intermédiaires (le mot revu dans une autre phrase, une note, un mot seul), et comparer des séances qui visent 50 %, 75 % ou 85 %. C'est une façon de **quantifier l'assimilation humaine d'information** dans l'apprentissage d'une langue.

## 6. Le barème : comprendre, pas deviner

La maîtrise d'une langue mesure la capacité à **comprendre ou connaître** un mot, pas à le deviner.

| Ce qui se passe | Score | Pertinence de l'exercice |
|---|---|---|
| Juste au premier essai | gagné (1) | — |
| Juste au second essai après « presque » (une lettre d'écart) | demi-point (0,5) | — |
| « Voir la traduction », puis trouvé | partie nulle : rien ne bouge | −1 |
| Faux, la traduction s'affiche, puis trouvé | partie nulle | −1 |
| Faux, toujours pas trouvé avec la traduction (ou abandon) | perdu (0) | +1 |
| Faux, pas de traduction : la correction s'affiche | perdu (0)… | — |
| … puis tu proposes une traduction de la phrase | points rendus : partie nulle | −1 |

Une partie nulle ne compte ni dans le taux de réussite ni dans le nombre de parties.

## 7. Les niveaux

| Niveau | Score de départ | Ce qu'on y voit d'abord |
|---|---|---|
| Très débutant | 400 | un mot seul, courant, où il manque une seule lettre |
| Débutant | 800 | lettres manquantes dans des phrases très courtes |
| Élémentaire | 1200 | mots entiers dans des phrases simples |
| Intermédiaire | 1600 | mots entiers, phrases plus longues |
| Avancé | 2000 | phrases de presse, passages entiers |

Les niveaux se lisent en score brut et en **échelons** de 100 points, jamais en CECR.

## 8. La pertinence ±1

Un trou qu'on trouve dès qu'on voit la traduction est un trou mal choisi (−1) : il testait la devinette, pas la langue. Un trou qu'on ne trouve pas même avec la traduction teste un vrai mot à apprendre (+1). Ce score n'est jamais montré à l'apprenant et ne change pas les difficultés ; il sert à écarter les mauvais trous, avec l'atelier des locuteurs.

## 9. D'où partent les difficultés

**Avant (v9)**, la difficulté de départ était fixée à la main par Claude au moment de construire le corpus, à partir de quelques traits : la classe d'écriture (A1 950 … B2 1750) pour les phrases écrites par Claude ; `1350 + 11 × nombre de mots` (avec de petits bonus selon la fréquence du mot) pour les phrases Belebele, étirées vers 1500–2000 ; le rang de la phrase pour le breton ; environ 520 à 885 pour les lettres manquantes. Puis chaque appareil ajoutait un écart au hasard de ±100. Cette heuristique rangeait bien les grandes masses (un mot seul est plus facile qu'un passage de presse), mais restait arbitraire dans chaque masse.

**Maintenant** (décision du 18/12/2026) :

- **toutes les phrases** partent entre **800 et 1200** : une base de 900 à 1100 selon le rang de l'ancienne heuristique dans leur langue, plus un tirage de ±100, arrondi à 5, borné à 800–1200, **tiré une fois pour toutes** sur le serveur ;
- les **mots seuls** à une lettre manquante partent à **400 ± 100**, arrondi à 5 ;
- l'incertitude de départ (350) est grande devant ces écarts : **Glicko laisse ensuite les difficultés sortir de la plage** selon les parties. Les phrases écrites exprès pour la plage 1500 partent à 1500 ± 100.

Pourquoi borner ? Un bon locuteur passait vite de 1400 à 2000 puis restait bloqué au-dessus : le corpus ne couvre pas ces plages, et prétendre le contraire au départ trompait l'algorithme. En simulation, cette règle réduit d'environ 20 % l'erreur sur les difficultés par rapport à un départ unique à 1000.

## 10. Les tricheurs et le journal

Le serveur ne compte que les réponses aux exercices qu'il a lui-même émis, limite le débit de chaque identifiant, et donne moins de poids, **pour l'exercice seulement**, aux résultats invraisemblables (réponse impossible en moins d'une seconde, longue série de réussites sur des exercices censés être difficiles). Toutes les parties restent dans un **journal en ajout seul** (prédiction, incertitudes avant et après, écarts, surprise, version de l'algorithme) : on peut toujours rejouer tout le journal avec un nouvel algorithme, ou sans les tricheurs, et comparer.

## Sources

Shannon (1948), « A Mathematical Theory of Communication » ; Shannon (1951), « Prediction and Entropy of Printed English » ; Rasch (1960) ; Elo (1978) ; Glickman (1999), « Parameter estimation in large dynamic paired comparison experiments » ; Wilson et al. (2019), « The Eighty Five Percent Rule for optimal learning », *Nature Communications* 10 ; Taylor (1953) pour le *cloze test* ; Klein-Braley et Raatz (1981) pour le *C-test* ; Belebele (Bandarkar et al., 2023, arXiv 2308.16884, CC BY-SA 4.0).
