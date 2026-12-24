# Extensions : créer, charger, vendre

Une **extension** est ce que montre la page [Extensions](/plugins). Elle contient un ou plusieurs
[corpus](/docs/corpus-format), qui fournissent des phrases aux exercices, et peut comporter un **cours** : des
leçons avec un texte, un enregistrement et des phrases à pratiquer. Ouvrez une extension pour voir ses leçons et ses
corpus, et un corpus pour voir où en est la traduction dans chacune de ses langues.

Cette page parle des extensions et de leurs phrases. Pour les leçons, lisez
[Créer un cours](/docs/building-a-course) si vous enseignez, et
[Apprendre avec un cours](/docs/courses) si vous apprenez.

## Créer une extension

Une extension est déclarée dans le manifeste de chacun de ses corpus, dans le bloc `plugin` :

```json
"plugin": {
  "id": "breton-first-steps",
  "title": "Breton, first steps",
  "summary": "Short everyday sentences, with French hints.",
  "visibility": "public",
  "price": null
}
```

Pour en créer une :

1. Rassemblez vos phrases et choisissez une **langue source** : celle à partir de laquelle les autres sont
   traduites. Donnez à chaque phrase un numéro, son adresse.
2. Écrivez un fichier `.jsonl` par langue, une ligne par adresse, comme le décrit
   [le format des corpus](/docs/corpus-format). Marquez les phrases que personne n’a encore vérifiées avec
   `"state": "to-verify"`. Si vous savez à quel point une phrase est difficile, donnez-lui une `difficulty` sur
   l’échelle des [niveaux](/docs/rating) ({{GLICKO2.learnerRating}} est le niveau de départ).
3. Écrivez `manifest.json` avec la référence et la version du corpus, sa licence s’il en a une, et le bloc `plugin`
   ci-dessus. Plusieurs corpus peuvent appartenir à la même extension : donnez-leur le même `plugin.id`.

4. Pour ajouter des leçons, écrivez un cours avec le même identifiant d’extension : voir
   [Créer un cours](/docs/building-a-course). Une extension a un cours au plus.

Vérifiez la licence de chaque phrase que vous n’avez pas écrite vous-même : les phrases sont montrées à toutes les
personnes qui jouent.

## Charger une extension

Une extension se charge avec une commande, lancée à la racine du
[dépôt de Leksis](https://github.com/Oktogazh/leksis.eu) et qui écrit dans la base de données de Leksis. Les chemins
partent de `apps/api`. Commencez toujours par un essai à blanc (`--dry-run`) : il valide le dossier entier et dit ce
qui serait écrit, sans se connecter à la base. Le corpus passe en premier, puis le cours s’il y en a un.

```bash
npm run import-corpus -- corpora/breton-first-steps --uploader your.handle --dry-run
npm run import-corpus -- corpora/breton-first-steps --uploader your.handle

npm run import-course -- courses/breton-first-steps --dry-run --corpus corpora/breton-first-steps
npm run import-course -- courses/breton-first-steps --uploader your.handle
```

- **Qui peut charger.** L’identifiant donné à `--uploader` est converti en DID puis inversement, avec une vérification
  dans les deux sens, et doit figurer sur la liste des comptes autorisés (le réglage `CORPUS_UPLOADERS`). Pour
  l’instant, ce sont le compte d’Alan et ceux hébergés sur le serveur de Leksis, `pds.leksis.eu`. Un compte n’est
  considéré comme hébergé là que si ce serveur le confirme ; s’il ne répond pas, réessayez plus tard. Tout autre compte
  est refusé, même pour l’essai à blanc d’un corpus, et si la vérification échoue, la réponse est non. L’essai à blanc
  d’un cours ne demande aucun compte, et vérifie aussi les corpus qu’on lui donne. Un cours n’est publié que par le
  propriétaire de son extension : le compte qui l’a chargée le premier. Les mêmes comptes, et aucun autre, peuvent
  [commencer un cours dans l’application](/docs/building-a-course#starting-a-course-in-the-app).
- **La certification.** Tout ce que charge un compte autorisé est **certifié** : les exercices ordinaires y puisent.
  C’est la certification qui permet à un corpus de mesurer des niveaux.
- **Les corrections.** Pour corriger ou étendre un corpus, modifiez ses fichiers, augmentez `version` et importez à
  nouveau. Les nouvelles adresses et les nouvelles langues sont ajoutées ; une phrase modifiée devient un nouveau
  segment et l’ancienne est archivée, jamais supprimée. Les phrases déjà jouées gardent leur historique. Une nouvelle
  `difficulty` s’applique aux trous que personne n’a encore joués.
- **Les gros corpus extérieurs**, comme FLORES-200, ne sont pas copiés dans le dépôt : leur manifeste nomme une archive
  (`upstream`) et un adaptateur qui la lit, vérifiée par son sha256.

Le propriétaire d’une extension modifie son cours dans l’application : voir
[Créer un cours](/docs/building-a-course#editing-in-the-app). Les phrases, elles, sont encore chargées par le projet.

## Extensions publiques et privées

On choisit une langue, jamais une extension : les exercices ordinaires puisent dans tous les corpus certifiés qui ont
la langue que vous étudiez. (« Jouer avec cette extension », sur la page d’une extension, ouvre Jouer, dans la langue de
l’extension quand il s’agit d’un petit corpus d’apprentissage.)

La seule exception est un cours : une fois ajouté, on peut pratiquer les phrases des leçons que l’on a terminées.

La page d’un corpus public montre ses langues, l’avancement de chacune, et ses phrases.

## Traduire un corpus

**Traduire**, en haut de l’application, montre vos langues, puis chaque corpus public avec ce qu’il reste à écrire et à
juger dans la langue choisie. **Tous** réunit tous les corpus. Le plus ajoute une langue. La page d’un corpus ouvre les
mêmes écrans.

- **Écrire** : une phrase dans les langues qui vous aident, et un champ pour votre version. **Envoyer** la publie sur
  votre propre compte, publiquement, sous la licence du corpus, puis montre la phrase dans Juger. Un texte commencé est
  gardé. Sans connexion, vous pouvez continuer avec quelques phrases : ce que vous envoyez est gardé dans le navigateur
  et part tout seul plus tard.
- **Juger** : les versions d’une phrase, la meilleure d’abord, chacune avec son score entre deux pouces. Le pouce levé
  vote pour, le pouce baissé vote contre, et le même pouce une seconde fois retire le vote. Les
  [votes](#votes-which-version-is-shown) décident de la version qui s’affiche. Celles au-dessous de 0 viennent en dernier,
  et on peut encore voter pour elles. **Écrire une meilleure version** ouvre la phrase dans Écrire.
- **Vos textes** : ce que vous avez écrit, le plus récent d’abord, chaque texte avec sa phrase, son score, et s’il est
  celui qui s’affiche. Un appui l’ouvre dans Juger.

Les réglages, derrière la roue, sont gardés : phrases proches de votre niveau ou de toute difficulté, mélangées ou dans
l’ordre du texte, et langues affichées pour vous aider. Tout le monde peut préparer une traduction ; il faut un compte
pour la publier.

Une extension est **publique** ou **privée**. Les leçons d’une extension publique peuvent être lues par n’importe qui.

Une extension **privée** figure quand même dans Extensions, avec son titre, sa description, son prix et les titres de
ses leçons, mais seul son propriétaire peut ouvrir ces leçons, et le cours ne peut pas être ajouté. Ses phrases sont
toujours proposées à tout le monde, **au hasard, dans les exercices ordinaires**, comme toute phrase certifiée. La
règle est :
*ce qui évalue reste accessible, ce qui enseigne peut être privé*. Les phrases mesurent les niveaux et règlent les
exercices, elles servent donc à tous ; les leçons et les médias qu’un enseignant crée autour d’elles lui
appartiennent.

## Votes : quelle version s’affiche

Toute personne qui a un compte peut voter **pour** ou **contre** chaque version d’une phrase, et sur autant de
versions qu’elle le souhaite. Écrire une version est déjà un vote pour elle. Le **score** d’une version est la somme
des votes pour, moins les votes contre. La version dont le score est le plus haut s’affiche et sert dans les
exercices. Une version au-dessous de 0 ne s’affiche pas et ne sert pas, mais elle est gardée, et d’autres votes
peuvent la faire revenir.

Un vote pèse plus quand la personne a montré un niveau plus élevé dans cette langue, par les exercices :

| Niveau | Poids d’un vote |
|---|---|
| pas encore établi | 1 |
| 120 | 1 |
| 300 | 4,6 |
| 412 | 9,7 |
| 500 | 16,8 |
| 800 | 99 |
| 1000 | 315 |

La formule est 10 à la puissance (niveau / {{VOTES.scale}}), moins 1. Cinq choses à savoir :

- **Votre niveau compte une fois vos progrès enregistrés sur votre compte** et votre accord donné pour que vos votes
  pèsent selon lui, les deux depuis la [page Progrès](/progress), et une fois qu’il est établi par les exercices, ce qui en demande de 15 à 60 pour la plupart des gens. D’ici là, vos
  votes pèsent 1. Vous pouvez revenir sur ce seul accord, pour vos prochains votes, sur la même page.
- **Le poids est fixé quand Leksis reçoit le vote.** Les exercices faits ensuite ne changent pas les votes déjà
  donnés ; pour en redonner un avec votre niveau actuel, retirez-le d’abord.
- **Leksis ne dit à personne d’autre combien pèse votre vote, mais les scores sont publics.** Là où vous êtes la seule
  personne à avoir voté pour ou contre une version, on peut déduire de son score votre niveau à ce moment-là, même
  après avoir retiré vos progrès de votre compte.
- **Les votes ne changent le niveau de personne.** Seuls les exercices le font.
- **Les textes fournis avec un corpus pèsent 1**, comme le vote d’une personne dont le niveau n’est pas établi.

Le propriétaire d’un corpus peut choisir une version. Elle reste alors devant celles qui existaient à ce moment-là,
sauf si des votes la font passer au-dessous de 0.

Les textes de l’application suivent les mêmes règles, y compris en anglais.

## Vendre une extension (plus tard)

La vente **n’existe pas encore**. Ce qui existe aujourd’hui :

- une extension peut porter un prix (`price`), que la page Extensions affiche et qui peut servir de filtre ; il n’est
  là que pour l’affichage, et rien ne peut être acheté ;
- une extension peut être privée (`private`), avec les effets décrits plus haut.

Ce qui est prévu : des paiements par Stripe, bien plus tard, pour les extensions privées qui contiennent des leçons et
des médias. La méthode d’un enseignant (un cours de breton, par exemple) deviendrait une extension payante dont les
leçons sont réservées à celles et ceux qui l’ont achetée, tandis que ses phrases continueraient de servir aux exercices
ordinaires de tout le monde. Cette page expliquera comment vendre une extension quand ce sera possible.
