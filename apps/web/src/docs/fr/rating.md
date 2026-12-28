# Votre niveau

Votre niveau dans une langue est un nombre. Tout le monde commence à {{GLICKO2.learnerRating}}. Trouver un trou le fait monter, le manquer le fait baisser, et une surprise le
fait bouger plus qu’un résultat attendu. Il bouge vite au début, puis de moins en moins à mesure que Leksis vous connaît mieux.

Il dit une seule chose : à quel point vous connaissez les mots d’une langue, dans de vraies phrases. [Les trous sont faits](/docs/gaps) pour que
deviner serve peu. Chaque langue est mesurée de la même façon, et vos niveaux peuvent donc se comparer : [Progrès](/progress) les montre tous sur un
seul graphique.

Le reste de cette page est le calcul exact, pour les curieux. Si vous voulez seulement jouer, vous pouvez vous arrêter ici.

Leksis mesure les personnes et les exercices avec **Glicko-2** (Mark Glickman, *Example of the Glicko-2
system*, 2013), avec deux changements décrits plus bas. Chaque nombre de cette page est lu dans le code qui
tourne (`packages/glicko/src/glicko2.ts` et `packages/types/src/learning.ts`) : la page ne peut donc pas
s’en écarter. La version actuelle de l’algorithme, inscrite dans chaque réponse enregistrée, est
`{{GLICKO2_VERSION}}`.

## Joueurs et parties

Chaque **personne** a, pour chaque langue qu’elle étudie, trois nombres :

- une valeur $r$ : son niveau (plus il est haut, mieux c’est) ;
- un écart $\mathrm{RD}$ (*rating deviation*) : à quel point ce niveau est encore incertain (élevé veut dire « on ne
  sait pas encore ») ;
- une volatilité $\sigma$ (sigma) : à quel point ses résultats sont irréguliers.

Chaque **trou** (un seul trou dans une seule phrase, voir [Comment un trou est fait](/docs/gaps)) a les
trois mêmes nombres : sa valeur, $r_\text{trou}$, est sa difficulté, et $\mathrm{RD}_\text{trou}$ dit à quel point cette
difficulté est incertaine.

Un **exercice** est une partie entre la personne et le trou. Le résultat $s$ de la personne vaut 1 (gagné),
½ (un demi-point) ou 0 (perdu) ; celui du trou est $1 - s$. Les deux côtés sont mis à jour à partir de leurs
valeurs d’avant l’exercice, l’ordre des calculs n’a donc pas d’importance.

| Valeurs de départ | $r$ | $\mathrm{RD}$ | $\sigma$ |
|---|---|---|---|
| Une nouvelle personne, dans chaque langue étudiée | {{GLICKO2.learnerRating}} | {{GLICKO2.rdNew}} | {{GLICKO2.volNew}} |
| Un nouveau trou | sa difficulté de départ | {{GLICKO2.rdNew}} | {{GLICKO2.volNew}} |

On a un niveau par langue **étudiée**, quelle que soit la langue de l’aide.
On commençait à 1000 jusqu’au 22 décembre 2026, puis à 200 jusqu’au 23 décembre 2026 ; les niveaux qui
existaient déjà ont été conservés.

**C’est votre vrai niveau qui compte les points.** Les trous qu’on vous donne sont choisis environ
{{LEARNING_SETTINGS.targetOffset}} points sous votre niveau, pour que vous en trouviez environ sept sur dix au premier essai (voir
[Quel trou vous jouez](/docs/next-exercise#which-gap-you-play)). Ce niveau abaissé ne sert qu’à choisir le trou. Partout
sur cette page, $r$ est votre vrai niveau.

## Comment un exercice est noté

Votre réponse est comparée au texte caché une fois les deux normalisés : Unicode NFC, caractères invisibles
enlevés, espaces réduits, toutes les apostrophes ramenées à une seule, majuscules ignorées, ponctuation des
bords retirée ; pour les langues en cyrillique, les accents toniques sont ignorés, ґ compte comme г, et une
lettre latine qui ressemble à une lettre cyrillique (tapée par erreur sur le mauvais clavier) compte comme
elle (et l’inverse pour le français, le breton et l’anglais).

| Ce qui s’est passé | Résultat $s$ | Niveaux |
|---|---|---|
| Juste au premier essai, avec la phrase seule | 1 | mis à jour |
| Manqué ou passé au premier essai : vous en avez un deuxième, avec la traduction | — | rien n’est encore compté |
| Manqué, puis juste au deuxième essai, avec la traduction | une demi-réussite | moitié moins que pour 1 |
| Passé, puis juste au deuxième essai, avec la traduction | — | **inchangés** |
| Manqué ou passé au deuxième essai | 0 | mis à jour |
| Manqué ou passé, et la phrase n’a pas de traduction | 0 | mis à jour |

**Une demi-réussite** déplace votre niveau et la difficulté du trou moitié moins qu’une réussite. Ce n’est jamais un résultat de ½ : dans les équations ci-dessous, il
retirerait des points pour un trou que l’on s’attendait à vous voir trouver. (Jusqu’au 24 décembre 2026, une réponse à une lettre près, corrigée au deuxième essai, valait bien ½ ; les
équations le gardent pour les exercices de cette époque.)

## Glicko-2, étape par étape

Cette partie calcule où un exercice mènerait une valeur s’il comptait entièrement. Elle sert deux fois par exercice : une
fois pour vous, avec le trou comme adversaire, et une fois pour le trou, avec vous comme adversaire. Les nombres de
l’adversaire portent un petit $j$ ; un prime, comme dans $r'$, désigne une valeur d’après l’exercice.

**Un changement d’échelle.** Les valeurs sont d’abord ramenées à l’échelle interne de Glicko-2, où $\mu$ (mu) représente le
niveau et $\varphi$ (phi) l’écart :

```math
\begin{aligned}
\mu &= \frac{r - {{GLICKO2.centre}}}{{{GLICKO2.scale}}} & \varphi &= \frac{\mathrm{RD}}{{{GLICKO2.scale}}} \\[1.2em]
\mu_j &= \frac{r_j - {{GLICKO2.centre}}}{{{GLICKO2.scale}}} & \varphi_j &= \frac{\mathrm{RD}_j}{{{GLICKO2.scale}}}
\end{aligned}
```

**À quel point on peut se fier à l’adversaire.** $g$ est proche de 1 quand la valeur de l’adversaire est bien connue, et plus
petit quand elle ne l’est pas :

```math
g(\varphi_j) = \frac{1}{\sqrt{1 + 3\varphi_j^2 / \pi^2}}
```

**Le résultat attendu.** $E$ est la chance de gagner que donnent les deux valeurs, entre 0 et 1 : ½ entre égaux, plus quand le
joueur est au-dessus de l’adversaire. Ici, $e \approx 2{,}718$ est la base des logarithmes naturels :

```math
E = \frac{1}{1 + e^{-g(\varphi_j) \cdot (\mu - \mu_j)}}
```

**Ce que dit l’exercice.** La surprise est $s - E$ : une réussite attendue dit peu de chose, une erreur inattendue en dit
beaucoup. Deux nombres l’accompagnent : $v$, qui dit combien peu un tel exercice peut nous apprendre (il est grand quand le
résultat était presque certain), et $\Delta$ (delta), le changement que l’exercice suggérerait à lui seul :

```math
\begin{aligned}
v &= \frac{1}{g(\varphi_j)^2 \cdot E \cdot (1 - E)} \\[0.6em]
\Delta &= v \cdot g(\varphi_j) \cdot (s - E)
\end{aligned}
```

**Nouvelle volatilité.** C’est la seule valeur qu’aucune formule directe ne donne. Elle vient du nombre $x_0$ pour lequel cette
fonction vaut zéro, où $\tau = {{GLICKO2.tau}}$ (tau) limite la vitesse à laquelle la volatilité peut changer :

```math
f(x) = \frac{e^x \cdot (\Delta^2 - \varphi^2 - v - e^x)}{2 \cdot (\varphi^2 + v + e^x)^2} - \frac{x - \ln(\sigma^2)}{{{GLICKO2.tau}}^2}
```

```math
f(x_0) = 0 \qquad \sigma' = e^{x_0 / 2}
```

En pratique, $\sigma$ bouge à peine en un exercice. Le code trouve $x_0$ par la méthode Illinois (fausse position), qui resserre
un intervalle $[A\,; B]$ autour de lui. Il part de $A = \ln(\sigma^2)$ et, quand $\Delta^2 > \varphi^2 + v$, de
$B = \ln(\Delta^2 - \varphi^2 - v)$ ; sinon de $B = A - i\tau$, pour le premier $i = 1, 2, 3\dots$ tel que $f(B) \ge 0$.
Il s’arrête quand $A$ et $B$ sont à moins de {{GLICKO2.epsilon}} l’un de l’autre, ou après 100 étapes.

**Nouvel écart et nouveau niveau.** L’écart augmente d’abord un peu avec la volatilité ($\varphi^*$), puis diminue grâce à ce
que l’exercice a appris. Le niveau bouge selon la surprise, et d’autant plus qu’il était mal connu :

```math
\begin{aligned}
\varphi^* &= \sqrt{\varphi^2 + \sigma'^2} \\[0.4em]
\varphi' &= \frac{1}{\sqrt{\dfrac{1}{(\varphi^*)^2} + \dfrac{1}{v}}} \\[0.4em]
\mu' &= \mu + \varphi'^2 \cdot g(\varphi_j) \cdot (s - E)
\end{aligned}
```

Puis retour à l’échelle habituelle :

```math
\begin{aligned}
r' &= {{GLICKO2.scale}} \cdot \mu' + {{GLICKO2.centre}} \\
\mathrm{RD}' &= {{GLICKO2.scale}} \cdot \varphi'
\end{aligned}
```

Jusqu’ici, c’est du Glicko-2 ordinaire, avec un exercice par période.

## Premier changement : le poids de l’exercice

La difficulté d’un tout nouveau trou est une supposition : un seul exercice contre lui en dit peu sur vous. **Votre** mise à
jour est donc multipliée par un poids $w$, entre 0 et 1 : vous ne faites que cette part du chemin de $r$ à $r'$. La mise à
jour du trou lui-même n’est jamais pondérée. Cette partie construit $w$, étape par étape.

Ci-dessous, $\operatorname{borne}(x; 0; 1)$ est $x$ maintenu entre 0 et 1 : c’est 0 quand $x$ est plus bas, 1 quand $x$ est plus
haut. D’autres limites fonctionnent de la même façon.

**À quel point votre niveau est incertain.** $u$ va de 0, quand votre $\mathrm{RD}$ est de {{GLICKO2.runRd.0}} ou moins (votre
niveau est établi), à 1, quand il est de {{GLICKO2.runRd.1}} ou plus (vous débutez ici) :

```math
u = \operatorname{borne}\left(\frac{\mathrm{RD} - {{GLICKO2.runRd.0}}}{{{GLICKO2.runRd.1}} - {{GLICKO2.runRd.0}}}; 0; 1\right)
```

**Comment votre mise à jour lit le trou.** La difficulté de départ d’un nouveau trou découle de ce qu’il cache : c’est une
meilleure supposition que ne le dit un $\mathrm{RD}$ de {{GLICKO2.rdMax}}. Une fois votre niveau établi, votre mise à jour ne
tient donc aucun trou pour moins certain qu’un $\mathrm{RD}$ de {{GLICKO2.rdMaskSeen}} :

```math
\mathrm{RD}_\text{lu} = \min\left(\mathrm{RD}_\text{trou};\ {{GLICKO2.rdMaskSeen}} + ({{GLICKO2.rdMax}} - {{GLICKO2.rdMaskSeen}}) \cdot u\right)
```

Dans votre mise à jour, l’adversaire est donc

```math
r_j = r_\text{trou} \qquad \mathrm{RD}_j = \mathrm{RD}_\text{lu}
```

Dans celle du trou, l’adversaire est vous, avec vos vrais $r$ et $\mathrm{RD}$, et le trou garde son vrai $\mathrm{RD}$. Un trou
qui part beaucoup trop bas sort donc de votre zone dès la première erreur : il ne peut pas vous coûter deux fois.

**La certitude du trou.** $c$ vaut 1 pour un trou dont le $\mathrm{RD}$ est de {{GLICKO2.rdCertain}} ou moins, et descend en
ligne droite jusqu’à {{GLICKO2.certaintyMin}} à {{GLICKO2.rdMax}} :

```math
c = \operatorname{borne}\left({{GLICKO2.certaintyMin}} + (1 - {{GLICKO2.certaintyMin}}) \cdot \frac{{{GLICKO2.rdMax}} - \mathrm{RD}_\text{lu}}{{{GLICKO2.rdMax}} - {{GLICKO2.rdCertain}}};\ {{GLICKO2.certaintyMin}};\ 1\right)
```

Un trou que personne n’a joué a ainsi $c = 0{,}1$ pour une nouvelle personne, et $c = 0{,}8$ pour une personne au niveau établi.

**Les réussites qui ne prouvent rien.** Trouver un trou bien plus facile que votre niveau ne dit rien de celui-ci. $q$ est ce
que prouve une réussite : 1 jusqu’à {{GLICKO2.farBelow.0}} points au-dessus du trou, 0 à partir de {{GLICKO2.farBelow.1}}. Une
erreur ou un demi-point compte toujours entièrement :

```math
q = \begin{cases}
\operatorname{borne}\left(\dfrac{{{GLICKO2.farBelow.1}} - (r - r_\text{trou})}{{{GLICKO2.farBelow.1}} - {{GLICKO2.farBelow.0}}}; 0; 1\right) & \text{si } s = 1 \\[0.8em]
1 & \text{sinon}
\end{cases}
```

Dans une langue dont tous les trous sont faciles, le niveau d’une personne qui la parle couramment finit donc par s’arrêter.

**Plusieurs réponses qui vont dans le même sens.** Une réponse sur un trou inconnu prouve peu, mais plusieurs prouvent quelque
chose. Soit $n$ le nombre de vos bonnes réponses de suite, celle-ci comprise, et $m$ le nombre de vos erreurs parmi vos
{{GLICKO2.runLength}} dernières réponses, celle-ci comprise. $a$ dit à quel point elles s’accordent :

```math
a = \begin{cases}
\min(n; {{GLICKO2.runLength}}) / {{GLICKO2.runLength}} & \text{si } s = 1 \\
0 & \text{si } s = \frac{1}{2} \\
\operatorname{borne}\left((m - 1) / 2; 0; 1\right) & \text{si } s = 0
\end{cases}
```

Seuls les exercices qui comptent entrent ici, et un demi-point met fin à une suite de bonnes réponses.

**Le poids.** Les réponses qui s’accordent donnent un bonus $b$, seulement tant que votre propre niveau est incertain, puisque
$u$ vaut 0 une fois le niveau établi. Le poids est le plus grand des deux, la certitude du trou ou le bonus :

```math
b = u \cdot a \cdot q \qquad w = \max(c \cdot q;\ b)
```

**Vos nouvelles valeurs.** Chaque nombre fait la part $w$ du chemin. Tant que les bonnes réponses se suivent, $\mathrm{RD}$ garde
la part $k$ de la baisse qu’il aurait eue : chaque réponse dit que votre niveau est plus haut, aucune ne dit où il s’arrête.

```math
k = \begin{cases} b & \text{si } s = 1 \\ 0 & \text{sinon} \end{cases}
```

```math
\begin{aligned}
r_\text{nouveau} &= r + w \cdot (r' - r) \\
\mathrm{RD}_\text{nouveau} &= \mathrm{RD} + w \cdot (1 - k) \cdot (\mathrm{RD}' - \mathrm{RD}) \\
\sigma_\text{nouveau} &= \sigma + w \cdot (\sigma' - \sigma)
\end{aligned}
```

Deux limites, plus bas, s’appliquent ensuite à $r_\text{nouveau}$ et à $\mathrm{RD}_\text{nouveau}$.

Par exemple, une nouvelle personne qui trouve un nouveau trou placé 300 points sous son niveau gagne environ 17 points ; sept
de suite, sur des trous qui suivent son niveau, la mènent de {{GLICKO2.learnerRating}} à environ 675. Une première erreur sur
un tel trou coûte environ 27 points, une deuxième juste après environ 135.

## Deuxième changement : un niveau ne descend jamais sous 0

```math
r_\text{après} = \max({{GLICKO2.learnerFloor}};\ r_\text{nouveau})
```

Les trous n’ont pas de plancher : leur nouvelle difficulté est simplement $r'$.

## Les limites de RD

Après l’exercice, $\mathrm{RD}$ est maintenu entre un plancher et {{GLICKO2.rdMax}}. Le plancher est de
{{GLICKO2.rdMinLearner}} pour une personne, et de {{GLICKO2.rdMinMask}} pour un trou, dont la mise à jour n’est pas pondérée :

```math
\begin{aligned}
\mathrm{RD}_\text{après} &= \operatorname{borne}(\mathrm{RD}_\text{nouveau};\ {{GLICKO2.rdMinLearner}};\ {{GLICKO2.rdMax}}) \\
\mathrm{RD}_\text{trou, après} &= \operatorname{borne}(\mathrm{RD}';\ {{GLICKO2.rdMinMask}};\ {{GLICKO2.rdMax}})
\end{aligned}
```

Grâce au plancher, un niveau peut toujours bouger : un écart réduit à rien le figerait. Celui des personnes décide de ce que
vaut un exercice une fois votre niveau établi ([calculé plus bas](#once-your-level-is-settled)). Avec un plancher plus haut,
chaque exercice vaudrait plus, mais les niveaux oscilleraient davantage : dans les simulations, le vôtre reste d’ordinaire à
environ ±60 de la valeur où il s’établit.

## Le temps sans jouer

Le $\mathrm{RD}$ d’une personne augmente tant qu’elle ne joue pas : c’est l’étape 6 de Glicko-2, appliquée une fois par
jour d’absence. Avec $t$ le nombre de jours depuis votre dernier exercice compté (les fractions de jour comptent) :

```math
\mathrm{RD}_\text{aujourd’hui} = \min\left({{GLICKO2.rdMax}};\ {{GLICKO2.scale}} \cdot \sqrt{\varphi^2 + t \cdot \sigma^2}\right)
```

Ce calcul est fait à chaque lecture, et l’exercice suivant part de là. Quand vous revenez après une longue pause, votre
niveau bouge donc à nouveau plus vite, jusqu’à se stabiliser.

## Changer d’appareil

Si vous êtes connecté, vos progrès sont [enregistrés sur votre compte](/docs/account), et un autre
appareil peut reprendre votre niveau. Les exercices sont comptés appareil par appareil, pour qu’aucun ne le soit
deux fois :

- si un côté connaît tous les exercices de l’autre, c’est son niveau qui vaut ;
- si chacun connaît des exercices que l’autre n’a pas, $N_1$ d’un côté et $N_2$ de l’autre, le niveau est la moyenne des deux,
  pondérée par ces exercices et arrondie, puisque la fiche ne contient que des nombres entiers. $\mathrm{RD}$ et $\sigma$ sont
  moyennés de la même façon :

```math
r_\text{fiche} = \frac{N_1 \cdot r_1 + N_2 \cdot r_2}{N_1 + N_2}
```

La fiche est sur votre compte, vous pouvez donc la modifier. Un niveau repris de là est par conséquent une
déclaration, à confirmer en jouant. Soit $d$ l’écart entre ce niveau et $r_\text{ici}$, celui que cet appareil avait
({{GLICKO2.learnerRating}} si vous n’y avez jamais joué) :

```math
d = \lvert r_\text{fiche} - r_\text{ici} \rvert
```

Plus le niveau bouge, moins il est tenu pour certain : un niveau faux est ainsi vite corrigé.

```math
\mathrm{RD}_\text{repris} = \max\left(\mathrm{RD}_\text{fiche};\ \min({{LEARNING_SETTINGS.takenUpRd}}; d)\right)
```

Et il doit être confirmé pendant $R$ exercices comptés, où $\lceil \; \rceil$ arrondit à l’entier supérieur. S’il restait
davantage d’exercices à faire pour une déclaration précédente, c’est ce nombre plus grand qui vaut :

```math
R = \min\left({{LEARNING_SETTINGS.confirmRounds}};\ \left\lceil \frac{d}{{{LEARNING_SETTINGS.confirmPoints}}} \right\rceil\right)
```

Pendant ces exercices, votre propre niveau bouge comme d’habitude, mais pas la difficulté des trous : tout le monde
les partage, et un niveau déclaré ne doit pas servir à les mesurer. Vos dernières réponses repartent aussi de rien.

## Exemples chiffrés

Les tests jouent chaque exercice ci-dessous avec le code, et le recalculent avec les équations de cette page.

### Tant que votre niveau est inconnu

Une nouvelle personne ($r = 300$, $\mathrm{RD} = 350$, $\sigma = 0{,}06$) joue un trou dont la difficulté est aussi de 300. Le
résultat attendu est de 0,5 des deux côtés.

| Trou | Résultat | Réponses d’avant | $w$ | La personne après | Le trou après |
|---|---|---|---|---|---|
| nouveau (RD 350) | gagné | aucune | 0,2 | 332,5, RD 340,5 | 137,7, RD 290,3 |
| nouveau (RD 350) | gagné | quatre justes de suite | 1 | 462,3, RD 350,0 | 137,7, RD 290,3 |
| nouveau (RD 350) | perdu | aucune | 0,1 | 283,8, RD 344,0 | 462,3, RD 290,3 |
| nouveau (RD 350) | perdu | une fausse, une juste | 0,5 | 218,8, RD 320,2 | 462,3, RD 290,3 |
| connu (RD 80) | gagné | aucune | 1 | 475,0, RD 270,4 | 287,8, RD 79,7 |
| connu (RD 80) | perdu | aucune | 1 | 125,0, RD 250,5 | 312,2, RD 79,7 |

### Une fois votre niveau établi

Une personne au niveau établi ($r = 700$, $\mathrm{RD} = {{GLICKO2.rdMinLearner}}$, $\sigma = 0{,}06$) joue un trou de difficulté
400, celle qu’on lui propose. Ce que l’exercice vaut pour elle est

```math
r_\text{nouveau} - r = w \cdot {{GLICKO2.scale}} \cdot \varphi'^2 \cdot g(\varphi_j) \cdot (s - E)
```

Tout sauf $s - E$ est identique pour une réussite et pour une erreur :

| Trou | $\mathrm{RD}_\text{lu}$ | $g(\varphi_j)$ | $E$ | $\varphi'$ | $w$ |
|---|---|---|---|---|---|
| connu (RD 80) | 80 | 0,969 | 0,842 | 0,458 | 1 |
| nouveau (RD 350) | 140 | 0,914 | 0,829 | 0,459 | 0,8 |

ce qui donne :

| Trou | Gagné | Perdu | Le trou après une réussite | Le trou après une erreur |
|---|---|---|---|---|
| connu (RD 80) | **+5,6** (705,6) | **−29,8** (670,2) | 394,4, RD 79,6 | 429,8, RD 79,6 |
| nouveau (RD 350) | **+4,6** (704,6) | **−22,1** (677,9) | 328,3, RD 285,2 | 782,1, RD 285,2 |

Une erreur coûte environ cinq fois ce que rapporte une réussite parce qu’on s’attendait à une réussite environ cinq fois sur
six : à ce taux, les deux s’équilibrent et le niveau reste où il est. Seuls les exercices qui comptent entrent dans ce calcul,
pas les trous passés puis trouvés avec la traduction ; un trou manqué, puis trouvé avec elle, rapporte la moitié d’une réussite. Un exercice sur un nouveau trou vaut moins,
dans les deux sens, parce que la difficulté du trou est moins certaine. Pendant ce temps, le nouveau trou bouge beaucoup : c’est
lui que l’on est encore en train de mesurer.

## Tout rejouer

Chaque fonction est pure, et chaque réponse est gardée dans un journal où l’on ne fait qu’ajouter, avec les valeurs
d’avant et d’après et la version de l’algorithme. Rejouer le journal depuis le début redonne les mêmes valeurs (les
dernières réponses dont dépend un poids s’y trouvent) ; tout changement d’une formule ou d’une constante de cette
page change le nom de la version.

## Combien de temps faut-il pour trouver votre niveau

Tout le monde commence à {{GLICKO2.learnerRating}} : il vaut mieux commencer par réussir. Une simulation dans les tests
(`apps/api/src/learning/levels.test.ts`) fait jouer à partir de là des personnes de plusieurs vrais niveaux, 40 pour chacun,
dans une langue qui a des trous éprouvés à tous les niveaux. La réussite est celle du premier essai, et la moitié des trous
manqués sont ensuite trouvés avec la traduction :

| Vrai niveau | Réussite sur les 10 premiers exercices | Reste entre 60 % et 85 % à partir d’environ | Réussite après l’exercice 100 |
|---|---|---|---|
| 200 | 73 % | les premiers exercices | 69 % |
| 500 | 86 % | les premiers exercices | 77 % |
| 900 | 98 % | les premiers exercices | 71 % |
| 1300 | 99 % | l’exercice 11 | 71 % |

Là où aucun trou n’a encore été joué, mais où la difficulté des phrases est connue, la réussite s’établit entre 71 et 75 %. Quand cette difficulté vient des votes
de quelques personnes, elle est moins exacte, et une personne qui débute (200) trouve 62 % des trous.

Il faut pour cela des trous au niveau de la personne. Dans une langue que personne n’a encore jouée, et dont le corpus ne
donne pas de difficultés et les phrases n’ont pas de votes, tous les nouveaux trous partent bas : une personne de bon niveau réussit presque à chaque fois,
jusqu’à ce que des trous plus difficiles soient connus.

Les exercices ordinaires puisent dans tous les corpus qui ont la langue que vous étudiez, y compris les phrases
des extensions privées (voir [Extensions](/docs/plugins)).
