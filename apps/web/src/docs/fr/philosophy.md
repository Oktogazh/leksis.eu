# Philosophie

Leksis est un dictionnaire et une application d’apprentissage pour les langues qui ont peu de moyens :
peu de manuels, peu d’enseignants, peu de gens qui écrivent des logiciels pour elles. Le projet repose
sur une idée : **les personnes qui apprennent une langue peuvent devenir celles qui l’enrichissent.**

## Apprendre d’abord

On vient sur Leksis pour apprendre. Vous faites de courts exercices à trous (« cloze » en anglais) tirés
de vraies phrases : quelques lettres d’un mot sont cachées, et vous tapez ce qui manque. Si vous ne trouvez pas,
vous avez un deuxième essai, avec une traduction de la phrase dans une langue que vous connaissez.

Chaque réponse fait deux choses à la fois :

- elle **mesure votre niveau** dans la langue que vous étudiez, qui monte ou qui descend ;
- elle **mesure l’exercice** : on apprend à quel point le trou que vous venez de jouer est difficile, et
  s’il fait appel à des connaissances ou seulement à la chance.

En jouant, on règle donc les exercices pour les personnes suivantes. Personne n’a besoin de noter les
phrases à la main. Le principe est expliqué dans [Le calcul du niveau](/docs/rating).

## Ce que Leksis mesure, et pourquoi

Leksis mesure une seule chose : **à quel point vous connaissez le vocabulaire d’une langue**, en contexte.
Ce choix n’est pas arbitraire. Les recherches sur l’acquisition des langues montrent régulièrement que la
connaissance du vocabulaire est l’un des meilleurs indices du niveau général : en lecture et à l’oral, en
écriture et en conversation. L’aisance elle-même ne s’observe pas directement : c’est un *trait latent*.
Comprendre et produire le bon mot, dans une vraie phrase, en est une trace que l’on peut observer, de
nombreuses fois et à peu de frais. Chaque trou que vous remplissez est une de ces observations, et votre
niveau est l’estimation à laquelle elles aboutissent.

Cela ne vaut que si un trou fait appel à la langue et non à la chance. Un trou que l’on peut remplir en
devinant, ou que plusieurs mots différents rempliraient aussi bien, ne dit rien de votre niveau. Tout,
dans la façon de faire les trous, cherche donc à écarter la devinette :

- un trou laisse toujours visible au moins une lettre du mot, et montre combien de lettres manquent ;
- dans une écriture sans espaces entre les mots (japonais, chinois, thaï…), où le texte ne montre pas où
  un mot finit, un trou ne cache qu’**un seul caractère**. C’est déjà difficile : ces écritures comptent
  des milliers de caractères, ou de longues séries de syllabes, si bien qu’une réponse au hasard est
  presque toujours fausse et que deviner ne mène à rien à la longue. L’exercice reste ainsi équitable
  d’une écriture à l’autre ;
- les trous que l’on ne trouve qu’une fois la traduction affichée, et ceux que l’on signale, sont
  écartés : ils mesurent l’art de deviner, pas la langue (voir
  [les réglages](/docs/exercise-settings)).

## Une seule échelle, pour toutes les langues et toutes les méthodes

Comme chaque langue est mesurée de la même façon, par des trous tirés selon les mêmes règles et évalués
par le même algorithme, les niveaux se comparent d’une langue à l’autre : la page
[Progrès](/progress) montre vos niveaux dans toutes vos langues sur un seul graphique ;
cliquez sur une langue pour voir l’évolution de votre niveau. On peut masquer une langue sur cette page et
dans la rangée de langues au-dessus de l’exercice : rien n’est supprimé, et elle revient quand vous
l’affichez à nouveau ou que vous répondez à un exercice dans cette langue.

C’est la base que Leksis prépare pour les enseignants. Une méthode de langue est un
[cours](/docs/courses) : des leçons écrites par un enseignant ou un spécialiste, contenues dans une
[extension](/docs/plugins). Les personnes qui le suivent restent mesurées par les mêmes exercices ouverts
que tout le monde. Ses résultats sont donc visibles : à quelle vitesse on y progresse, et jusqu’où, par
rapport à d’autres méthodes pour la même langue. Les méthodes peuvent alors se départager sur des
résultats prouvés, et chacun choisit celle qui convient à son rythme, plus rapide ou plus lent. Le but
n’est pas de trouver une recette qui a marché pour une langue et de la copier pour les autres, mais
d’avoir un cadre unique où chaque méthode, dans chaque langue, peut être mesurée et comparée.

## Apprendre et enseigner : les mêmes personnes

Vos capacités se voient d’abord à votre niveau dans les exercices. Les mêmes personnes proposent des
traductions et votent sur celles des autres, et [le vote de celles qui ont prouvé leur niveau compte
davantage](/docs/plugins#votes-which-version-is-shown). Les définitions et les enregistrements suivront. Leksis ne sépare pas les
« élèves » des « experts » : tout le monde peut passer des uns aux autres.

## Le dictionnaire

Le dictionnaire par lequel Leksis a commencé est conservé, à l’adresse [/dictionary](/dictionary), et
vient après l’apprentissage dans le menu. Ses entrées sont des fiches que leurs auteurs publient sur leur
propre serveur [AT Protocol](https://atproto.com) : une contribution appartient donc à son auteur, pas à
Leksis. Les entrées du dictionnaire deviendront aussi des exercices : on peut cacher une partie d’une
vedette comme d’un mot dans une phrase.

## Ce qui est publié, et ce qui ne l’est pas

On se connecte avec un compte AT Protocol. Vos réponses ne sont **publiées** nulle part : elles restent
dans la base de données de Leksis. Là où vous en êtes (votre niveau dans chaque langue, vos cours, vos
leçons terminées, vos jours de pratique) reste aussi dans votre navigateur et dans cette base, sauf si
vous choisissez de l’enregistrer sur votre compte. Vos progrès vous suivent alors sur vos autres appareils,
et ils sont **publics**, comme tout ce qui se trouve sur un compte AT Protocol. Leksis demande avant d’y
écrire quoi que ce soit, et vous pouvez les en retirer à tout moment depuis la
[page Progrès](/progress). Les [classements](/docs/courses#the-leaderboards) ne montrent que les personnes qui ont demandé à y
apparaître, ce qui est un autre choix. Le propriétaire d’un cours voit où en sont ses apprenants, par un
[numéro, sauf s’ils ont accepté d’être nommés](/docs/courses#what-the-owner-of-a-course-sees). À part cela, seul ce qui est fait pour être partagé est
publié sous forme de fiches à votre nom : vos traductions, vos votes, vos commentaires et vos entrées du dictionnaire.

Les corpus (de grands ensembles de phrases, comme FLORES-200 ou une Bible) ne sont pas non plus publiés
sous forme de fiches : ils sont bien trop lourds. Ils sont importés dans Leksis sous forme
d’[extensions](/docs/plugins), dans le [format des corpus](/docs/corpus-format).

## Ce qui évalue reste ouvert, ce qui enseigne peut être privé

Les corpus sont présentés sous forme d’extensions, un peu comme une bibliothèque de modules. La plupart
sont publics. L’extension d’un enseignant pourra un jour être privée et payante : ses leçons et ses médias
appartiennent à leur auteur. Mais ses phrases servent quand même à tout le monde, au hasard, dans les
exercices ordinaires, car un exercice qui mesure un niveau doit être ouvert à tous. On ne peut ni
parcourir une extension privée, ni y choisir ses phrases une à une ; on peut toujours les rencontrer par
hasard.

## Pour continuer

- [Apprendre avec un cours](/docs/courses) : ajouter un cours, la leçon à suivre, les jours de pratique, et
  ce qui est public quand vous enregistrez vos progrès sur votre compte.
- [Le calcul du niveau](/docs/rating) : Glicko-2 en entier, avec les deux changements que Leksis y apporte.
- [Le format des corpus](/docs/corpus-format) : comment un corpus est rangé sur le disque.
- [Les réglages d’un exercice](/docs/exercise-settings) : comment un trou est fait et montré, quel trou
  vous jouez, comment dire ce qui ne va pas, la vie d’un trou, comment la phrase suivante est tirée.
- [Extensions](/docs/plugins) : en créer une, la charger et (plus tard) la vendre.
- [Créer un cours](/docs/building-a-course) : pour les enseignants, comment écrire des leçons.
