# Les réglages d’un exercice

Un **élément** est ce sur quoi un exercice est construit : une phrase d’un corpus (un *segment*) ou, plus tard, une
vedette du dictionnaire traitée comme une phrase très courte. Chaque élément a un **document d’exercice** qui liste
tous les trous essayés sur lui, chacun avec sa propre difficulté et ses propres comptes. Votre navigateur fabrique les
nouveaux trous à la volée ; le serveur vérifie chacun d’eux avec le texte avant de le garder. Les nombres
ci-dessous viennent de `LEARNING_SETTINGS`, dans `packages/types/src/learning.ts`.

## Caractères et mots

Les positions se comptent en **groupes de graphèmes** : ce que l’on voit comme un seul caractère, même quand Unicode a
besoin de plusieurs codes pour l’écrire (une lettre accentuée, un émoji, une syllabe devanagari). Une **lettre** en est
un, sauf quand une langue écrit une lettre avec plusieurs caractères : le breton compte `ch` et `c'h` pour une lettre
chacun. Une telle lettre est cachée en entier ou pas du tout.

Un **mot** est ce que le texte montre lui-même : il est coupé à **chaque caractère qui n’est pas une lettre**, espaces,
traits d’union, parenthèses et apostrophes compris. `peut-être` fait donc deux mots, tout comme `l'eau` en français et
`п'ять` en ukrainien. Un trou ne cache jamais autre chose que des lettres. Un mot qui contient un chiffre n’a jamais de
trou (les nombres ne sont pas de la langue).

Une seule apostrophe ne coupe pas : celle d’une **lettre écrite avec plusieurs caractères**, comme `c'h` en breton ou
`o'` en ouzbek, quelle que soit la façon de la taper : `'`, `’`, `ʼ` ou `ʻ`. Aucun texte ne signale ces lettres : chaque
langue concernée a donc sa propre liste (`packages/types/src/spelling.ts`).

Certaines écritures ne mettent pas d’espace entre les mots : japonais, chinois, thaï, lao, khmer, birman… La ponctuation
n’y sépare que les propositions, et rien dans le texte ne dit où un mot commence ou finit. Ces écritures sont
répertoriées. Un mot d’une autre écriture au milieu d’elles (`NASA` dans une phrase japonaise) est un mot comme un
autre.

**Les coupes sont les mêmes partout.** Les navigateurs ont leur propre outil pour découper les textes, mais sa réponse
change de l’un à l’autre et selon leur version. Leksis applique donc ses propres règles, dans le navigateur et sur le
serveur, jusque dans ce qui compte comme un caractère (un accent va avec sa lettre, et les consonnes liées du hindi
comptent pour une).

## Comment un trou est fait

Un nouveau trou est tiré **au hasard**, parmi ceux dont la difficulté de départ est dans votre zone (voir
[Quel trou vous jouez](#which-gap-you-play)), en trois étapes :

1. un **mot** de la phrase, au hasard (dans une écriture sans espaces, plutôt un caractère au hasard) ;
2. un **nombre de lettres** à cacher, au hasard, d’une seule à toutes les lettres du mot sauf une. Moins il y en a, plus
   c’est probable : cacher une lettre est deux fois plus probable qu’en cacher deux, et trois fois plus qu’en cacher
   trois ;
3. un **début**, au hasard, tel que les lettres cachées tiennent dans le mot.

Chaque étape ne propose que ce qui mène à un trou dans la zone. Toutes les places dans un mot sont possibles à tous les
niveaux ; le nombre de lettres cachées suit votre niveau.

Ainsi, **au moins une lettre du mot reste toujours visible**, et le trou peut se trouver au début, au milieu ou à la fin
du mot. Dans une écriture sans espaces, un trou fait toujours **exactement un caractère**.

**Plus votre niveau est haut, plus un mot long est probable.** Jusqu’à {{LEARNING_SETTINGS.longWords.from}}, tous les
mots ont la même chance. Au-dessus, la chance d’un mot de $L$ lettres est proportionnelle ($\propto$) :

```math
\text{chance} \propto L^k
```

où $k$ gagne 1 tous les {{LEARNING_SETTINGS.longWords.step}} points de votre niveau $r$, jusqu’à
{{LEARNING_SETTINGS.longWords.most}}. $\operatorname{borne}(x; 0; 2)$ est $x$ maintenu entre 0 et 2 :

```math
k = \operatorname{borne}\left(\frac{r - {{LEARNING_SETTINGS.longWords.from}}}{{{LEARNING_SETTINGS.longWords.step}}}; 0; {{LEARNING_SETTINGS.longWords.most}}\right)
```

Au niveau 900, un mot de dix lettres est deux fois plus probable qu’un mot de cinq ; à 1500, quatre fois.

**Les noms propres ne sont presque jamais cachés**, puisque rien dans la phrase ne permet de trouver un nom de famille. Un mot
qui commence par une majuscule est pris pour un nom propre, sauf au début d’une phrase, dans un texte tout en majuscules, et
dans les langues qui mettent une majuscule à tous les noms, comme l’allemand. Au tirage, il pèse
{{LEARNING_SETTINGS.nameWeight}} fois ce que pèse un autre mot.

Le type du trou se lit à sa forme :

| Type | Ce qui est caché | Réponses acceptées |
|---|---|---|
| `letter` | une lettre (le seul type dans une écriture sans espaces) | cette lettre |
| `word-minus-first` | le mot après sa première lettre | la partie cachée, ou le mot entier |
| `word-part` | toute autre suite de deux lettres ou plus du mot | les lettres cachées |

Un trou est désigné par son type et sa position, `kind:start-end` (par exemple `letter:12-13`) : le même trou dans la
même phrase est donc toujours le même, et un trou écarté est reconnu et jamais tiré à nouveau. Votre navigateur tire le
trou ; le serveur le vérifie avec la même règle (`checkGap` dans `packages/types/src/segmentation.ts`) avant de le
garder.

## Comment un trou est montré

**Un trou ne vous laisse jamais deviner où son mot commence ou finit, ni sa longueur.**

- Dans une écriture avec des espaces, le mot à trou est dessiné comme **un seul bloc encadré**, qui passe entier à la
  ligne et ne se coupe que s’il est plus long qu’une ligne : ses lettres visibles et le trou restent ensemble, et le
  cadre montre où le mot commence et finit. Ce qui est écrit contre le mot, comme `l'` ou une virgule, reste sur sa
  ligne. Ses lettres visibles sont en couleur, pour qu’un `l` seul ne soit pas pris pour une parenthèse.
- Le trou montre **exactement un tiret par caractère manquant**, et n’accepte pas plus de caractères qu’il n’a de
  tirets : un `c'h` breton caché en montre trois, un pour chaque touche à taper.
- Ce que vous tapez est écrit **comme le reste de la phrase**, même police et même taille, au-dessus de ses tirets. Les
  lettres qui se lient, comme en arabe, se lient entre elles et avec le mot autour d’elles.
- Dans une écriture sans espaces, le trou (un caractère) est montré sans cadre, puisque les limites des mots n’y sont pas
  connues.

Les trous faits avec d’anciennes règles et que la règle actuelle n’admet plus (par exemple plusieurs caractères cachés
dans une proposition en japonais) restent dans leur document d’exercice pour l’historique, mais ne sont plus joués.

Le corpus et l’adresse d’où vient une phrase ne sont montrés qu’**après** votre réponse, comme référence pour les
corrections. La page d’un corpus public montre ses phrases à tout le monde. Celle d’une extension privée ne les montre
pas : on ne les rencontre que par hasard.

## La difficulté de départ

Un nouveau trou part avec un $\mathrm{RD}$ (à quel point sa difficulté est incertaine) de {{GLICKO2.rdNew}} et une difficulté qui dépend de **la part du mot qu’il cache** :

```math
r_\text{départ} = D + {{LEARNING_SETTINGS.gapSpan}} \cdot \left(\frac{h - 1}{L - 1} - \frac{1}{2}\right)
```

arrondie à l’entier, où $h$ est le nombre de lettres cachées, $L$ le nombre de lettres du mot, et $D$ la difficulté propre de la phrase. Elle
vient des personnes qui ont [voté](/docs/plugins#votes-which-version-is-shown) sur le texte affiché, une fois que les exercices ont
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
  eu au moins {{LEARNING_SETTINGS.failMinRounds}} exercices (ceux qui ne comptent pas inclus) et que sa pertinence, divisée par le nombre
  de ces exercices, est de −{{LEARNING_SETTINGS.failShare}} ou moins, ou dès qu’une personne [le signale](#saying-what-is-wrong). Un trou écarté
  n’est plus jamais joué ni recréé.

Les trous à l’essai et les trous éprouvés sont joués de la même façon : ce qui compte, c’est le nombre de fois où un trou
a été joué.

La **pertinence** compte combien de fois la traduction a décidé de l’exercice : −1 chaque fois que l’on ne trouve le trou
qu’au deuxième essai, avec la traduction (il a été deviné d’après le sens), +1 chaque fois qu’on le manque même avec la
traduction (il testait une vraie connaissance de la langue). Un trou que l’on devine toujours grâce à la
traduction n’apprend rien : il est écarté. Jusqu’au 24 décembre 2026, une pertinence de −3 suffisait, quel que soit le
nombre d’exercices, ce qui aurait fini par retirer les trous les plus joués.

Un document d’exercice contient au plus {{LEARNING_SETTINGS.maxMasks}} trous. Sa propre difficulté, qui ne sert que de
repère, est la moyenne des difficultés (et des RD) de ses trous non écartés. Il est créé par le premier exercice compté
sur sa phrase.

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

**Au premier essai, vous en trouvez moins : environ 68 à 73 %**, quand les phrases ont une traduction. Un trou que vous ne
trouvez qu’avec elle ne coûte rien, donc votre niveau s’établit plus haut que ne le voudraient vos premiers essais seuls :
d’environ 120 points, si la moitié des trous d’abord manqués sont ensuite trouvés. Cette moitié est une supposition, pas une mesure.
Sans traductions, vous trouvez 75 à 83 % des trous une fois votre niveau établi.

**Le niveau abaissé ne sert qu’à choisir le trou.** Ce que vaut un exercice est calculé avec votre vrai niveau $r$, jamais avec
$r_\text{cible}$ : voir [les exemples chiffrés](/docs/rating#once-your-level-is-settled).

Un trou déjà enregistré est **pertinent** pour vous quand :

- sa difficulté est dans votre zone ;
- il n’a **jamais été rejeté** : il suffit qu’une personne le signale pour qu’il soit retiré à tout le monde ;
- il n’est pas dans un mot pris pour un nom propre ;
- vous ne l’avez pas joué dans vos {{LEARNING_SETTINGS.maskWindow}} derniers exercices dans cette langue.

Vous jouez, dans cet ordre :

1. **Le trou pertinent qui a été le plus joué.** Sa difficulté est la mieux connue, c’est donc l’exercice qui en dit le
   plus sur votre niveau.
2. **Un nouveau trou**, quand aucun n’est pertinent. Il est tiré parmi ceux de la phrase qui partent dans votre zone (voir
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
seulement si l’exercice **compte** : sa première difficulté est le résultat de cet exercice. Un trou que vous ne trouvez
qu’avec la traduction ne compte pas et ne dit rien de lui : il n’est pas enregistré du tout. Un trou que
vous signalez après la correction est toujours enregistré comme **écarté**, pour ne plus jamais être tiré. Une phrase dont
le document contient déjà {{LEARNING_SETTINGS.maxMasks}} trous n’en reçoit pas de nouveau.

Jusqu’au 23 décembre 2026, une fois le niveau établi, la moitié des exercices servaient à mesurer des trous, et un trou
enregistré d’une lettre était souvent remplacé par un nouveau. L’ordre ci-dessus remplace les deux.

## Dire ce qui ne va pas

Une fois la réponse affichée, que vous l’ayez trouvée ou non, la ligne **« Un problème avec cet exercice ? »** ouvre une liste de raisons. En
choisir une l’enregistre avec votre réponse ; on peut donner une seule raison par exercice.

| Raison | Ce qu’elle veut dire | Ce qu’elle fait |
|---|---|---|
| **Ma réponse convient aussi** | Un autre mot, ou une autre forme, est tout aussi juste. Proposée seulement après une réponse fausse qui contient des lettres. | Le trou est retiré. |
| **La phrase est fausse** | Une faute, ou personne ne dirait cela. | Le trou est retiré, et la phrase s’ouvre pour être corrigée. |
| **La traduction est fausse** | Elle ne dit pas la même chose que la phrase. Proposée quand il y en a une. | Le trou reste. La traduction s’ouvre pour être corrigée. |
| **On ne peut que deviner** | Il faut de la chance, pas connaître la langue. | Le trou est retiré. |
| **Le trou est mal placé** | Il cache la mauvaise partie du mot. | Le trou est retiré. |

Un trou retiré n’est plus jamais joué ni refait, pour personne. Quand **deux personnes différentes** ont chacune signalé un
trou de la même phrase, et pas le même, la phrase est exclue : plus aucun exercice n’y est tiré, créé ni joué. Une personne
seule ne retire jamais une phrase, quel que soit le nombre de trous qu’elle y signale. « Ma réponse convient aussi » ne
compte jamais pour cela, puisque cette raison dit que la phrase est bonne, et une traduction fausse non plus. Comme une
phrase est identifiée par son texte exact, sa version corrigée est une nouvelle phrase, qui n’est pas exclue.

Une correction s’ouvre dans [Traduire](/docs/plugins#translating-a-corpus), avec le texte dans le champ et, à côté, ce que
l’exercice montrait. Elle suit le chemin habituel d’un texte proposé, et il faut un compte pour la publier. « Retour aux
exercices en … », ou Jouer, ramène à l’exercice tel que vous l’avez laissé.

**Vos points.** Ce qu’une bonne réponse a gagné reste gagné. Un exercice perdu est annulé, et votre niveau revient avec
lui, si vous en avez gagné le droit : chaque trou trouvé sans la traduction donne droit à une **contestation**, on en garde
au plus {{LEARNING_SETTINGS.maxContests}}, et annuler un exercice en utilise une. Sans contestation, la raison compte tout
autant et les points restent perdus. Une traduction fausse n’annule jamais l’exercice.

Les contestations ne sont comptées que par votre navigateur : on pourrait donc tricher. C’est accepté volontairement : un
signalement ne peut que retirer un exercice, et retirer les exercices qui ne valent pas la peine d’être joués est
exactement son but.

## Quelle phrase vient ensuite

Le serveur cherche une phrase dans cet ordre, et s’arrête à la première qu’il trouve :

1. **Une phrase avec un trou pertinent** : celle dont le trou a été le plus joué ; à égalité, le hasard décide.
2. **Une phrase sans trou dont la difficulté propre est proche de votre cible**, à {{LEARNING_SETTINGS.nearSentence}} points au
   plus, la plus proche d’abord (les trous rejetés ne comptent pas). C’est la difficulté autour de laquelle
   [partent les nouveaux trous](#starting-difficulty) : celle que donnent ses votes, sinon son corpus. Une phrase dont rien ne dit
   la difficulté n’en fait pas partie.
3. **Une phrase où l’on peut faire un nouveau trou dans votre zone.** D’abord, au hasard, une phrase qui n’a aucun trou
   dans votre zone (les trous rejetés ne comptent pas) ; quand toutes en ont, une de celles qui en ont le moins. Le but est
   d’obtenir le plus de trous pertinents possible de chaque phrase.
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

Les phrases sont les versions actuelles de celles des corpus certifiés.

## Combien de temps faut-il pour trouver votre niveau

Tout le monde commence à {{GLICKO2.learnerRating}} : il vaut mieux commencer par réussir. Une simulation dans les tests
(`apps/api/src/learning/levels.test.ts`) fait jouer à partir de là des personnes de plusieurs vrais niveaux, 40 pour chacun,
dans une langue qui a des trous éprouvés à tous les niveaux. La réussite est celle du premier essai, et la moitié des trous
manqués sont ensuite trouvés avec la traduction :

| Vrai niveau | Réussite sur les 10 premiers exercices | Reste entre 65 % et 85 % à partir d’environ | Réussite après l’exercice 100 |
|---|---|---|---|
| 200 | 72 % | les premiers exercices | 71 % |
| 500 | 84 % | les premiers exercices | 72 % |
| 900 | 98 % | les premiers exercices | 71 % |
| 1300 | 100 % | l’exercice 10 | 72 % |

Là où aucun trou n’a encore été joué, mais où la difficulté des phrases est connue, la réussite peut descendre entre 55 et 65 %
entre les exercices 10 et 50, tant que le niveau trouvé grâce aux premières bonnes réponses est trop haut ; elle remonte ensuite.
Si l’on trouvait avec la traduction bien plus de trous que supposé, 70 % de ceux qu’on a manqués, le premier essai ne
réussirait que 56 à 63 % du temps.

Il faut pour cela des trous au niveau de la personne. Dans une langue que personne n’a encore jouée, et dont le corpus ne
donne pas de difficultés et les phrases n’ont pas de votes, tous les nouveaux trous partent bas : une personne de bon niveau réussit presque à chaque fois,
jusqu’à ce que des trous plus difficiles soient connus.

Les exercices ordinaires puisent dans tous les corpus **certifiés** qui ont la langue que vous étudiez, y compris les phrases
des extensions privées (voir [Extensions](/docs/plugins)).

## La traduction

Un exercice a jusqu’à trois étapes :

1. **La phrase seule.** Rien ne dit si elle a une traduction.
2. **Après une erreur ou « Passer », un deuxième essai, avec la traduction.** Trouvé à ce moment-là, l’exercice ne compte pas :
   ni votre niveau ni la difficulté du trou ne bougent. Manqué encore, c’est une erreur ordinaire : votre niveau baisse, la
   difficulté du trou monte. Dans les deux cas, la pertinence du trou change (voir plus haut).
3. **La réponse**, et là seulement de quoi dire ce qui ne va pas.

Une phrase sans traduction passe de la première étape à la dernière : une erreur compte tout de suite.

La traduction est montrée dans la première de ces langues qui en a une : celle que vous avez choisie sous la traduction, qui
est retenue ; dans un cours, celle de ses leçons ; la langue de l’interface ; celles que vous dites connaître ; celles de
votre navigateur ; puis n’importe quelle autre. Quand votre choix n’a pas de traduction pour une phrase, la page le dit et
propose l’autre langue. Le serveur trouve une traduction en suivant les liens de traduction entre les phrases, à deux étapes
au plus (en passant par la langue source du corpus, par exemple).

Jusqu’au 24 décembre 2026, la traduction était derrière un bouton dès le début, et une réponse à une lettre près donnait un
deuxième essai qui valait un demi-point.

## Votre niveau, le clavier à l’écran, jouer hors ligne

- Un niveau par **langue étudiée**, et non par couple de langue étudiée et de langue d’aide.
- Un clavier à l’écran est proposé pour les langues qui ont une disposition (ukrainien, russe, français et breton pour
  l’instant), et pour toute langue dont la fiche déclare son propre clavier.
- Toute personne qui a un compte peut écrire les claviers d’une langue, ou les corriger : dans le dictionnaire, sur la page de
  la langue, « Modifier les claviers à l’écran ». Chaque ligne écrite est une rangée de touches, avec une espace entre deux
  touches. Une langue peut en avoir quatre ; Jouer affiche le premier.
- Sur un ordinateur, il s’affiche tout de suite. Sur un écran tactile, le clavier de l’appareil passe en premier : touchez la
  phrase pour l’ouvrir. Le nôtre reste fermé jusqu’à ce que vous le demandiez, ce qui est retenu pour cette langue sur cet
  appareil ; les deux ne s’affichent jamais ensemble.
- Quand les lettres tapées viennent d’un autre alphabet que celui de la phrase, la page explique comment changer de clavier,
  et propose le nôtre si la langue en a un.
- Votre navigateur garde trois exercices prêts par langue. Si la connexion est coupée, vous continuez à jouer avec eux, et vos
  réponses sont envoyées quand elle revient. Il garde aussi le dernier clavier avec lequel vous avez joué dans chacune de vos dix
  dernières langues, et le remplace quand il a changé.
