# Quel exercice vient ensuite

Leksis choisit une phrase, puis un trou dans cette phrase, pour que vous en trouviez la plupart, mais pas tous.

## Quel trou vous jouez

Chaque exercice vise votre **cible**, une difficulté inférieure à votre niveau $r$ :

```math
r_\text{cible} = r - {{LEARNING_SETTINGS.targetOffset}}
```

Votre **zone** contient tous les trous dont la difficulté $r_\text{trou}$ est à {{LEARNING_SETTINGS.nearMask}} points d’elle au
plus :

```math
\lvert r_\text{trou} - r_\text{cible} \rvert \le {{LEARNING_SETTINGS.nearMask}}
```

Entre deux valeurs bien connues, votre chance $P$ de trouver un trou est

```math
P = \frac{1}{1 + 10^{-(r - r_\text{trou}) / 400}}
```

soit 85 % sur la cible, 79 % du côté difficile de la zone et 89 % du côté facile. (C’est le
[résultat attendu](/docs/rating#glicko-2-step-by-step) $E$ avec $g = 1$.)

**Au premier essai, vous en trouvez moins : environ 67 à 73 %**, quand les phrases ont une traduction. Un trou que vous ne
trouvez qu’avec elle ne coûte rien, ou rapporte même une demi-réussite, donc votre niveau s’établit plus haut que ne le voudraient vos premiers essais seuls :
d’environ 130 points, si la moitié des trous non trouvés au premier essai le sont ensuite, et si la moitié d’entre eux avaient été passés. Ces moitiés sont des suppositions, pas des mesures.
Sans traductions, vous trouvez 75 à 82 % des trous une fois votre niveau établi.

**Le niveau abaissé ne sert qu’à choisir le trou.** Ce que vaut un exercice est calculé avec votre vrai niveau $r$, jamais avec
$r_\text{cible}$ : voir [les exemples chiffrés](/docs/rating#once-your-level-is-settled).

Un trou déjà enregistré vous **convient** quand :

- sa difficulté est dans votre zone ;
- il n’a **jamais été rejeté** : il suffit qu’une personne le signale pour qu’il soit retiré à tout le monde ;
- il n’est pas dans un mot pris pour un nom propre ;
- vous ne l’avez pas joué dans vos {{LEARNING_SETTINGS.maskWindow}} derniers exercices dans cette langue.

Vous jouez, dans cet ordre :

1. **Le trou qui vous convient et qui a été le plus joué.** Sa difficulté est la mieux connue, c’est donc l’exercice qui en dit le
   plus sur votre niveau.
2. **Un nouveau trou**, quand aucun ne vous convient. Il est tiré parmi ceux de la phrase qui partent dans votre zone (voir
   *Comment un trou est fait*), à un endroit où la phrase n’a jamais eu de trou.
3. **Ce qu’il y a de plus proche**, trou enregistré ou nouveau, quand il n’y a rien du tout dans votre zone.

La longueur d’un nouveau trou suit donc votre niveau. Sur des phrases françaises ordinaires, dont rien ne dit la difficulté :

| Niveau | 1 lettre | 2 | 3 | 4 ou plus | cachant la première lettre |
|---|---|---|---|---|---|
| 300 | 92 % | 8 % | 0 % | 0 % | 24 % |
| 400 | 0 % | 73 % | 24 % | 3 % | 21 % |
| 500 | 0 % | 19 % | 46 % | 35 % | 30 % |
| 600 | 0 % | 0 % | 10 % | 90 % | 42 % |
| 700 | 0 % | 0 % | 0 % | 100 % | 49 % |

Un seul exercice déplace beaucoup un nouveau trou, souvent hors de votre zone : il sert alors à des personnes d’un autre
niveau. Chaque phrase rassemble ainsi des trous de difficultés variées.

Un nouveau trou n’est pas enregistré avant votre réponse. Il est envoyé avec elle, vérifié par le serveur, et enregistré
seulement si l’exercice **compte** : sa première difficulté est le résultat de cet exercice. Un trou passé, puis
trouvé avec la traduction, ne dit rien de sa difficulté : il n’est pas enregistré du tout. Un trou que
vous signalez après la correction est toujours enregistré comme **écarté**, pour ne plus jamais être tiré. Une phrase dont
le document contient déjà {{LEARNING_SETTINGS.maxMasks}} trous n’en reçoit pas de nouveau.

Jusqu’au 23 décembre 2026, une fois le niveau établi, la moitié des exercices servaient à mesurer des trous, et un trou
enregistré d’une lettre était souvent remplacé par un nouveau. L’ordre ci-dessus remplace les deux.

## Quelle phrase vient ensuite

Le serveur cherche une phrase dans cet ordre, et s’arrête à la première qu’il trouve :

1. **Une phrase avec un trou qui vous convient** : celle dont le trou a été le plus joué ; à égalité, le hasard décide.
2. **Une phrase sans trou dont la difficulté propre est proche de votre cible**, à {{LEARNING_SETTINGS.nearSentence}} points au
   plus, la plus proche d’abord (les trous rejetés ne comptent pas). C’est la difficulté autour de laquelle
   [partent les nouveaux trous](/docs/difficulty#starting-difficulty) : celle que donnent ses votes, sinon son corpus. Une phrase dont rien ne dit
   la difficulté n’en fait pas partie.
3. **Une phrase où l’on peut faire un nouveau trou dans votre zone.** D’abord, au hasard, une phrase qui n’a aucun trou
   dans votre zone (les trous rejetés ne comptent pas) ; quand toutes en ont, une de celles qui en ont le moins. Le but est
   d’obtenir de chaque phrase le plus possible de trous qui conviennent.
4. **La plus proche**, quand aucune phrase n’a rien dans votre zone : 50 phrases proches de votre cible sont comparées, et
   celle qui a le trou le plus proche est donnée.

À l’étape 3, une phrase trop facile ou trop difficile pour donner un trou dans votre zone est laissée de côté : le hasard ne
choisit donc que parmi les autres.

L’étape 2 date du 24 décembre 2026, tout comme la cible à {{LEARNING_SETTINGS.targetOffset}} points sous votre niveau : elle était
à 200 avant.

Une phrase qui vous a été donnée est mise de côté pendant {{LEARNING_SETTINGS.recentWindow}} exercices, ou pendant moitié
moins d’exercices que la langue n’a de phrases quand cela fait moins : 30 pour un corpus de 60. Si rien d’autre ne peut être
joué, celle que vous avez vue il y a le plus longtemps revient.

Quand vous [pratiquez les leçons terminées d’un cours](/docs/courses#practising-finished-lessons), le même ordre s’applique,
mais seulement parmi les phrases de ces leçons. Une phrase revient alors une fois que toutes les autres ont été données.

Quand vous [jouez avec une seule extension](/docs/plugins#public-and-private-plugins), le même ordre s’applique, mais seulement
parmi ses phrases. Ce que vous avez joué ailleurs ne compte pas : une phrase est mise de côté pendant moitié moins d’exercices
que l’extension n’a de phrases dans cette langue, {{LEARNING_SETTINGS.recentWindow}} au plus.

Les phrases sont les versions actuelles de celles des corpus certifiés.
