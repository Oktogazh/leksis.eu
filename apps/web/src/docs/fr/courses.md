# Apprendre avec un cours

Un **cours** est une série de leçons écrites par un enseignant : un texte à lire, souvent un
enregistrement à écouter, et des phrases à pratiquer. Il n’est pas nécessaire d’avoir un compte pour en
suivre un. Les cours sont en tête de liste dans [Extensions](/plugins).

## Ajouter un cours

Ouvrez un cours dans Extensions et appuyez sur **Ajouter ce cours**. Trois choses se passent alors :

- **Apprendre** apparaît dans le menu et en haut de l’écran, à côté de **Jouer**, avec les leçons et celle
  qui est à suivre ;
- vous pouvez pratiquer les phrases des leçons que vous terminez ;
- sa langue devient celle dans laquelle vous jouez.

Vous pouvez aussi lire ses leçons sans l’ajouter. **Retirer le cours**, sur la page du cours, l’enlève
d’[Apprendre](/learn). Les leçons terminées comptent toujours, et vous les retrouvez si vous ajoutez à
nouveau ce cours.

Avec plusieurs cours, Apprendre s’ouvre sur celui dont vous avez ouvert une leçon en dernier, et une liste
permet d’en changer. Vos cours sont aussi en haut de la page Extensions, sous **Ma bibliothèque**.

### Ce que voit le propriétaire d’un cours

Tant qu’un cours est sur votre page Apprendre, le compte à qui il appartient, et personne d’autre, voit une ligne à votre sujet : la
dernière leçon atteinte, le jour où vous avez ouvert une leçon ou fait un exercice dans sa langue pour la dernière fois, et votre niveau
dans cette langue, sauf si vous l’avez masquée [sur un appareil relié à votre compte](#a-language-you-hide).

La ligne porte **un numéro à la place d’un nom**, comme « Apprenant 3 », et un niveau arrondi à {{COURSE_LEARNERS.ratingStep}}. Elle porte
le nom de votre compte seulement si vous y enregistrez vos progrès **et** si vous l’avez accepté. Leksis vous le dit avant de proposer
d’enregistrer vos progrès ; si vous avez accepté avant que cela existe, ou sur un autre appareil, la question vous est posée à part, et vous
gardez un numéro tant que vous n’avez pas dit oui. Vous pouvez à nouveau masquer votre nom sur la [page Progrès](/progress).

Un numéro n’est pas un masque parfait. Dans un cours peu suivi, le propriétaire peut deviner qui est qui : quand un numéro disparaît au
moment où un nom arrive, ou d’après ce que votre compte montre à tout le monde.

### Dans l’ordre et au rythme voulus

Toutes les leçons sont ouvertes dès le début. Suivez-les dans l’ordre que vous voulez, autant par jour que
vous le souhaitez.

## Suivre une leçon

La page d’une leçon montre le lecteur en haut et le texte en dessous. Dans le texte, on peut cliquer sur
une expression suivie d’une durée : l’enregistrement démarre à cet endroit. Pendant la lecture,
l’expression que vous entendez est mise en évidence.

Une leçon est **terminée** de l’une de ces deux façons :

- vous avez entendu {{COURSE.listenedPercent}} % de son enregistrement. Seul compte ce qui a vraiment été
  joué, en une ou plusieurs fois : sauter à la fin ne compte pas ;
- vous appuyez sur **J’ai terminé**, ce qui vous mène directement à Jouer, avec les phrases des leçons que
  vous avez terminées.

## La prochaine leçon

Apprendre la montre en premier, avec le jour pour lequel elle est conseillée. Ce jour dépend du rythme que
l’enseignant recommande :

| Rythme | La prochaine leçon est conseillée |
|---|---|
| Une leçon par jour | le lendemain de la dernière leçon terminée |
| Une leçon par semaine | sept jours après |
| À votre rythme | tout de suite |

- Avant votre première leçon terminée, elle est pour aujourd’hui.
- La prochaine leçon est la première qui n’est pas terminée après la dernière que vous avez terminée. Si
  vous commencez par la leçon 5, la leçon 6 vient ensuite ; les leçons sautées viennent à la fin.
- Les jours manqués ne s’accumulent pas : une seule leçon est montrée, jamais toute une pile.
- Rien n’oblige à attendre ce jour : chaque leçon peut être ouverte à tout moment.

Les jours sont ceux de votre appareil, dans votre fuseau horaire.

## Pratiquer les leçons terminées

**Pratiquer les leçons terminées**, dans Apprendre et sur la page du cours, vous donne des exercices faits
uniquement avec les phrases des leçons que vous avez terminées. Ce sont les mêmes exercices que partout
ailleurs, et ils font bouger [votre niveau](/docs/rating) de la même façon. Quand il y a peu de phrases,
elles passent toutes avant qu’aucune ne revienne.

La pratique s’ouvre avec votre première leçon terminée. **Tout pratiquer** vous ramène aux phrases de
l’ensemble de Leksis.

## Les jours de pratique

La [page Progrès](/progress) montre un carré pour chaque jour de l’année écoulée :

| Carré | Ce que vous avez fait ce jour-là |
|---|---|
| Vide | rien |
| Clair | vous avez répondu à un exercice (« je ne sais pas » compte aussi), ou ouvert une leçon |
| Pleine couleur | vous avez écouté un enregistrement en entier |

La **série**, montrée seulement dans Progrès, compte les jours au carré clair ou plein, jusqu’à aujourd’hui. Un jour qui
n’est pas fini n’interrompt rien : jusqu’à minuit, vous gardez le nombre d’hier. Un jour entier sans
pratique le ramène à zéro, et c’est tout : aucun niveau, aucune leçon, aucun carré n’est perdu.

## Enregistrer vos progrès sur votre compte

Sans compte, vos progrès sont liés au navigateur que vous utilisez.

Si vous vous connectez, Leksis demande s’il faut les enregistrer sur votre compte, sauf si vous avez déjà
accepté sur un autre appareil. Si vous dites oui, vos niveaux, vos cours, vos leçons terminées et vos jours
de pratique vous suivent sur vos autres appareils. Si vous dites non, rien n’y est écrit. Vous pouvez
changer d’avis sur la [page Progrès](/progress).

Toutes vos leçons terminées sont gardées, jusqu’à {{COURSE.lessons}} par cours. Le serveur de votre compte
limite la taille d’une fiche : avec des milliers de leçons terminées, il pourrait refuser les derniers
changements. Ils restent alors dans votre navigateur, et la page Progrès le dit.

**Ce qui est enregistré sur votre compte est public**, comme tout ce qui se trouve sur un compte AT
Protocol. N’importe qui pourrait voir :

- votre niveau dans chaque langue que vous jouez, et les langues que vous avez masquées ;
- les cours ajoutés ou retirés, et les leçons terminées, avec leurs dates ;
- vos jours de pratique, le nombre d’exercices faits chaque jour, les leçons ouvertes et celles que vous
  avez écoutées en entier ;
- sur combien d’appareils vous jouez, et le nombre d’exercices faits sur chacun. Les appareils portent des
  noms tirés au hasard, qui ne disent rien d’autre à leur sujet.

Vos réponses n’y sont jamais enregistrées, justes ou fausses.

Leksis sait alors aussi que les niveaux de ce navigateur sont les vôtres, et vos
[votes](/docs/plugins#votes-which-version-is-shown) pèsent selon eux. Si vous avez accepté avant que les votes aient un
poids, ou sur un autre appareil, Leksis vous le demande d’abord, et vos votes pèsent 1 tant que vous n’avez pas dit oui.
**Donner un poids de 1 à mes prochains votes**, sur la [page Progrès](/progress), annule cet accord seul, sur tous vos
appareils : vos progrès restent sur votre compte, et les votes déjà donnés gardent leur poids.

Si vous l’avez accepté, les propriétaires de vos cours voient [le nom de votre compte](#what-the-owner-of-a-course-sees).

**Pour tout enlever**, appuyez sur **Retirer de mon compte**, sous les carrés de la
[page Progrès](/progress). Les fiches sont supprimées de votre compte, et vos progrès restent dans ce
navigateur. Vos autres appareils gardent les niveaux qu’ils avaient déjà, et ne suivent plus. Leksis
ne relie plus les niveaux d’aucun appareil à votre compte : vos prochains votes pèsent 1, et ceux déjà donnés
gardent leur poids. Vous quittez aussi les [classements](#the-leaderboards), et les propriétaires de vos
cours ne voient plus votre nom. Leksis ne
peut pas reprendre une copie que quelqu’un aurait faite pendant que les fiches étaient publiques.

« Supprimer toutes mes fiches », sur votre page de contribution, concerne le dictionnaire : ce bouton ne
touche pas à vos progrès.

### Une langue que vous masquez

Une langue masquée sur votre page Progrès n’est dans aucun classement, et les propriétaires de vos cours n’y voient pas votre niveau.
Les progrès enregistrés sur votre compte, si vous les y enregistrez, la contiennent toujours.

Leksis l’applique à tout votre compte, mais ne connaît que **les appareils qui y sont reliés** : ceux où vous avez ouvert les classements
avec votre compte après avoir demandé à y apparaître, ou accepté que vos votes pèsent selon vos niveaux, ou que les propriétaires de vos
cours voient votre nom. Si vous masquez une langue sur un autre appareil, Leksis ne peut pas savoir que c’est vous : masquez-la aussi
sur un appareil relié.

Si vous revenez sur l’un de ces accords, Leksis se souvient que l’appareil était relié à votre compte, seulement pour que ce que vous y
avez masqué le reste, pour que ses niveaux ne puissent pas être prêtés à un autre compte, et pour que, si un cours vous appartient, vos
propres appareils ne soient pas comptés parmi ceux qui le suivent. **Retirer de mon compte** efface cela aussi.

## Les classements

Les [classements](/leaderboards) sont au nombre de six, pour une langue ou pour toutes, sur une semaine, un mois ou depuis toujours.
**Personne n’y est sans l’avoir demandé**, sur cette page. Ce choix est à part de l’enregistrement de vos progrès et du poids
de vos votes : dire oui à l’un ne dit rien des autres.

| Classement | Ce qu’il compte |
|---|---|
| Tous les exercices : meilleur niveau | votre niveau, une fois établi par les exercices, si vous avez joué dans la période |
| Texte à trou : meilleur niveau | la même chose, pour cet exercice. C’est le seul qui donne un niveau aujourd’hui : les deux classements sont donc les mêmes |
| Le plus de traductions | les phrases dont vous avez écrit une version, sauf si les votes l’ont fait passer sous 0 |
| Le plus d’exercices | les exercices qui ont compté pour votre niveau |
| Le plus de progrès | les points gagnés dans la période, pour qui y a fait au moins {{LEADERBOARD.progressExercises}} exercices |
| Le plus de votes | les versions pour ou contre lesquelles vous avez voté, sauf les vôtres |

**Si vous apparaissez**, tout le monde peut voir le nom de votre compte et ces chiffres, y compris pour ce que vous avez fait avant
d’accepter, même sans compte. [Les langues que vous masquez](#a-language-you-hide) n’y sont pas. Vos exercices comptent sur chaque
appareil où vous ouvrez les classements avec votre compte.

**Sinon**, vous voyez quand même votre place, et personne d’autre ne la voit. Les places se comptent parmi les personnes classées : les
autres ne laissent ni trou, ni total qui les trahirait.

**Ne plus apparaître**, sur la même page, vous retire aussitôt de tous les classements. **Retirer de mon compte** le fait
aussi, comme la suppression de votre compte.

Une semaine commence le lundi et un mois le premier jour, à minuit UTC. Les personnes qui ont le même chiffre partagent la même place. Toutes
langues confondues, le niveau et les progrès sont ceux de la meilleure langue de chaque personne, et le reste s’additionne. Les
exercices sont gardés depuis le 21 décembre 2026 : les classements ne savent rien de ceux d’avant. Les chiffres peuvent dater de
quelques minutes.
