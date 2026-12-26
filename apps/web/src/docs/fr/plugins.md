# Créer une extension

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

**Dans l’application** : ouvrez [Enseigner](/teach), puis **Ajouter une extension**, et choisissez `manifest.json` avec tous les fichiers
`.jsonl`. Les fichiers sont d’abord vérifiés, et ce qui ne va pas est indiqué. Rien n’est ajouté avant votre accord. Choisissez de nouveau les
fichiers corrigés pour remplacer les phrases : ce que les gens ont écrit et voté reste. Les fichiers peuvent peser 9 Mo ensemble au plus. Pour ajouter
seulement des traductions, ou supprimer une extension, voyez [Des traductions depuis des fichiers](/docs/corpus-format#translations-from-files) et
[Supprimer un corpus](/docs/corpus-format#deleting-a-corpus).

**Avec une commande**, pour les gros corpus et les cours écrits dans des fichiers, une extension se charge depuis la racine du
[dépôt de Leksis](https://github.com/Oktogazh/leksis.eu), dans la base de données de Leksis. Les chemins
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
  [commencer un cours dans l’application](/docs/editing-a-course#starting-a-course-in-the-app).
- **Les corrections.** Pour corriger ou étendre un corpus, modifiez ses fichiers, augmentez `version` et importez à
  nouveau. Les nouvelles adresses et les nouvelles langues sont ajoutées ; une phrase modifiée devient un nouveau
  segment et l’ancienne est archivée, jamais supprimée. Les phrases déjà jouées gardent leur historique. Une nouvelle
  `difficulty` s’applique aux trous que personne n’a encore joués.
- **Les gros corpus extérieurs**, comme FLORES-200, ne sont pas copiés dans le dépôt : leur manifeste nomme une archive
  (`upstream`) et un adaptateur qui la lit, vérifiée par son sha256.

Le propriétaire d’une extension modifie son cours dans l’application : voir
[Créer un cours](/docs/editing-a-course#editing-in-the-app). Les phrases d’un corpus se modifient dans [Enseigner](/teach).

## Laisser d’autres comptes la modifier, ou un robot

Sur la page de votre extension, **Qui peut modifier les phrases** reçoit les identifiants de {{PLUGINS.maintainers}} comptes au plus. Ils peuvent ajouter, modifier et
retirer ses phrases, apporter des fichiers, et changer les niveaux auxquels un corpus s’adresse. Ils ne peuvent rien supprimer ni fermer, ni ajouter un corpus, ni changer le titre, le
prix ou la visibilité. La page montre à tout le monde le propriétaire et ces comptes.

Un robot est un compte comme un autre. Avec un mot de passe d’application de ce compte dans un fichier, un script du
[dépôt de Leksis](https://github.com/Oktogazh/leksis.eu) publie un dossier entier. Il n’écrit rien sans `--write` :

```bash
node --env-file=bot.env scripts/push-corpus.mjs my-corpus
node --env-file=bot.env scripts/push-corpus.mjs my-corpus --write
```

Le fichier donne `LEKSIS_PDS`, `LEKSIS_HANDLE` et `LEKSIS_APP_PASSWORD`. Les langues citées dans `manifest.json` passent en premier. Les autres
fichiers `.jsonl` du dossier sont ensuite ajoutés quelques-uns à la fois : un corpus peut donc avoir des centaines de langues.

## Extensions publiques et privées

Les exercices ordinaires puisent dans tous les corpus qui ont la langue que vous étudiez, sauf ceux qui ne servent que de référence.

**Jouer avec cette extension**, sur la page d’une extension publique, donne les phrases de cette extension et aucune autre. Un
bandeau en haut de Jouer le dit, avec le nom de l’extension, jusqu’à ce que vous choisissiez **Tout jouer**. On peut y changer
de langue, parmi celles de l’extension.

Une fois un cours ajouté, on peut aussi pratiquer les phrases des leçons que l’on a terminées, et seulement celles-là.

La page d’un corpus public montre ses langues, l’avancement de chacune, et ses phrases.

Une extension est **publique** ou **privée**. Les leçons d’une extension publique peuvent être lues par n’importe qui.

Une extension **privée** figure quand même dans Extensions, avec son titre, sa description, son prix et les titres de
ses leçons, mais seul son propriétaire peut ouvrir ces leçons, et le cours ne peut pas être ajouté. Ses phrases sont
toujours proposées à tout le monde, **au hasard, dans les exercices ordinaires**, comme n’importe quelle autre phrase. La
règle est :
*ce qui évalue reste accessible, ce qui enseigne peut être privé*. Les phrases mesurent les niveaux et règlent les
exercices, elles servent donc à tous ; les leçons et les médias qu’un enseignant crée autour d’elles lui
appartiennent.

## Vendre une extension (plus tard)

La vente **n’existe pas encore**. Ce qui existe aujourd’hui :

- une extension peut porter un prix (`price`), que la page Extensions affiche et qui peut servir de filtre ; il n’est
  là que pour l’affichage, et rien ne peut être acheté ;
- une extension peut être privée (`private`), avec les effets décrits plus haut.

Ce qui est prévu : des paiements par Stripe, bien plus tard, pour les extensions privées qui contiennent des leçons et
des médias. La méthode d’un enseignant (un cours de breton, par exemple) deviendrait une extension payante dont les
leçons sont réservées à celles et ceux qui l’ont achetée, tandis que ses phrases continueraient de servir aux exercices
ordinaires de tout le monde. Cette page expliquera comment vendre une extension quand ce sera possible.
