# Quel exercice vient ensuite

Leksis choisit une phrase, puis un trou dans cette phrase, pour que vous en trouviez la plupart, mais pas tous.

## Quel trou vous jouez

Chaque exercice vise votre **cible**, une difficulté inférieure à votre niveau $r$ :

```math
r_\text{cible} = r - {{LEARNING_SETTINGS.targetOffset}}
```

Votre tout premier exercice dans une langue vise {{LEARNING_SETTINGS.firstEasier}} points plus bas encore. S’il lui faut un
nouveau trou, celui-ci cache une lettre, la dernière d’un mot court. Les suivants sont facilités aussi, de moins en moins : après {{LEARNING_SETTINGS.firstRounds}} exercices, tout se passe comme ci-dessous.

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

**Au premier essai, vous en trouvez moins : environ 70 à 76 %**, quand les phrases ont une traduction. Un trou que vous ne
trouvez qu’avec elle ne coûte rien, ou rapporte même une demi-réussite, donc votre niveau s’établit plus haut que ne le voudraient vos premiers essais seuls :
d’environ 100 à 140 points, si la moitié des trous non trouvés au premier essai le sont ensuite, et si la moitié d’entre eux avaient été passés. Ces moitiés sont des suppositions, pas des mesures.
Sans traductions, vous trouvez 75 à 86 % des trous une fois votre niveau établi.

**Le niveau abaissé ne sert qu’à choisir le trou.** Ce que vaut un exercice est calculé avec votre vrai niveau $r$, jamais avec
$r_\text{cible}$ : voir [les exemples chiffrés](/docs/rating#once-your-level-is-settled).

Un trou déjà enregistré vous **convient** quand :

- sa difficulté est dans votre zone ;
- personne ne [l’a signalé](/docs/reporting) : il suffit d’une personne pour qu’il soit retiré à tout le monde ;
- il n’est pas dans un mot pris pour un nom propre ;
- vous ne l’avez pas joué dans vos {{LEARNING_SETTINGS.maskWindow}} derniers exercices dans cette langue.

Vous jouez, dans cet ordre :

1. **Le trou qui vous convient et qui a été le plus joué.** Sa difficulté est la mieux connue, c’est donc l’exercice qui en dit le
   plus sur votre niveau.
2. **Un nouveau trou**, quand aucun ne vous convient, à un endroit où la phrase n’a jamais eu de trou. Il vient de trois tirages qui
   [penchent avec votre niveau](/docs/gaps#drawing-a-gap), quelle que soit sa difficulté : certains sont plus faciles que votre zone, d’autres plus difficiles.
3. **Le trou enregistré le plus proche**, quand la phrase est loin de votre niveau et qu’un de ses trous l’est moins.

Un seul exercice déplace beaucoup un nouveau trou, souvent hors de votre zone : il sert alors à des personnes d’un autre
niveau. Chaque phrase rassemble ainsi des trous de difficultés variées.

Un nouveau trou n’est pas enregistré avant votre réponse. Il est envoyé avec elle, vérifié par le serveur, et enregistré
seulement si l’exercice **compte** : sa première difficulté est le résultat de cet exercice. Un trou passé, puis
trouvé avec la traduction, ne dit rien de sa difficulté : il n’est pas enregistré du tout. Un trou que
vous signalez après la correction est toujours enregistré comme **écarté**, pour ne plus jamais être tiré. Une phrase dont
le document contient déjà {{LEARNING_SETTINGS.maxMasks}} trous n’en reçoit pas de nouveau.

**Un trou que quelqu’un d’autre est en train de jouer lui est réservé** pendant {{LEARNING_SETTINGS.reserveSeconds}} secondes, ou jusqu’à sa réponse. Si la même phrase vous
revient, vous recevez un autre trou : les phrases en rassemblent donc davantage quand beaucoup de gens jouent. Quand il ne reste rien d’autre, vous recevez ce trou malgré tout.
Une réponse qui arrive plus tard compte quand même, et les exercices gardés dans votre navigateur pour plus tard ne réservent rien.

## Quelle phrase vient ensuite

Le serveur cherche une phrase dans cet ordre, et s’arrête à la première qu’il trouve :

1. **Une phrase avec un trou qui vous convient** : celle dont le trou a été le plus joué ; à égalité, le hasard décide.
2. **Une phrase sans trou dont la difficulté propre vous convient**, la plus proche d’abord (les trous rejetés ne comptent pas).
3. **N’importe quelle phrase qui vous convient**, au hasard parmi celles qui ont le moins de trous dans votre zone. Le but est
   d’obtenir de chaque phrase le plus possible de trous.
4. **La plus proche**, quand aucune ne vous convient : 50 sont comparées.

Une phrase vous convient quand sa difficulté propre est à {{LEARNING_SETTINGS.nearSentence}} points au plus de celle qui est voulue, $D_\text{voulue}$. C’est la difficulté autour de laquelle
[partent ses nouveaux trous](/docs/difficulty#starting-difficulty) : celle que donnent ses votes, sinon son corpus, sinon le milieu des niveaux auxquels son corpus s’adresse, sinon {{LEARNING_SETTINGS.ungraded}}.

```math
D_\text{voulue} = r_\text{cible} + {{LEARNING_SETTINGS.leanShare}} \cdot \frac{{{LEARNING_SETTINGS.gapSpan}}}{2} \cdot (1 - 2t)
```

où $t$ dit [combien les trous penchent](/docs/gaps#drawing-a-gap) à votre niveau. Les trous d’une personne qui débute penchent vers une seule lettre, ce qui est facile : ses phrases peuvent
donc être un peu plus difficiles que la cible. À {{LEARNING_SETTINGS.leanFull}}, les trous penchent vers le mot presque entier, et les phrases sont un peu plus faciles. Les nouveaux trous sont
ainsi en moyenne à peu près sur votre cible.

Une phrase qui vous a été donnée est mise de côté pendant {{LEARNING_SETTINGS.recentWindow}} exercices, ou pendant moitié
moins d’exercices que la langue n’a de phrases quand cela fait moins : 30 pour un corpus de 60. Si rien d’autre ne peut être
joué, celle que vous avez vue il y a le plus longtemps revient.

Quand vous [pratiquez les leçons terminées d’un cours](/docs/courses#practising-finished-lessons), le même ordre s’applique,
mais seulement parmi les phrases de ces leçons. Une phrase revient alors une fois que toutes les autres ont été données.

Quand vous [jouez avec une seule extension](/docs/plugins#public-and-private-plugins), le même ordre s’applique, mais seulement
parmi ses phrases. Ce que vous avez joué ailleurs ne compte pas : une phrase est mise de côté pendant moitié moins d’exercices
que l’extension n’a de phrases dans cette langue, {{LEARNING_SETTINGS.recentWindow}} au plus.

## Quels corpus comptent

Les phrases sont les versions actuelles de celles de tous les corpus, sauf ceux qui ne servent que de référence. Un corpus peut aussi dire
[à quels niveaux il s’adresse](/docs/corpus-format) : en dessous du premier, ses phrases sont laissées de côté. FLORES, dont les phrases sont longues, commence à 500.

Quand il reste moins de {{LEARNING_SETTINGS.levelSentences}} phrases dans la langue, les corpus des niveaux supérieurs reviennent, le plus bas d’abord : une langue
n’est jamais fermée aux personnes qui débutent. Au-dessus du dernier niveau, rien n’est laissé de côté. Une extension que vous avez choisie, et un cours, ignorent ces niveaux.
