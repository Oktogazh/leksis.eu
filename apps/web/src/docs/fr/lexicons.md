# Fiches et lexiques

Leksis repose sur l’[AT Protocol](https://atproto.com). Ce que l’on écrit est gardé sous forme de fiches sur le serveur de son compte, son PDS. Leksis les lit dans le
flux public du réseau, les vérifie, et en construit un index. Toute autre application peut lire les mêmes fiches.

Un **lexique** est le schéma d’une sorte de fiche. Ceux de Leksis sont dans le
[dossier `lexicons`](https://github.com/Oktogazh/leksis.eu/tree/master/lexicons) du dépôt.

| Lexique | Clé | Ce qu’il contient |
|---|---|---|
| `eu.leksis.language` | le code | noms, grammaire, claviers et orthographe d’une langue |
| `eu.leksis.entry` | générée | un mot |
| `eu.leksis.paradigm` | selon ses catégories | tableaux de flexion et leurs règles |
| `eu.leksis.relation` | générée | même sens, ou contraire, entre deux ensembles de sens |
| `eu.leksis.cognate` | générée | même origine, entre deux mots |
| `eu.leksis.source` | le numéro OCLC | un ouvrage que citent des exemples |
| `eu.leksis.segment` | générée | une traduction ou une correction d’une phrase d’un corpus |
| `eu.leksis.vote` | selon la phrase et la version | un vote pour ou contre |
| `eu.leksis.comment` | générée | un commentaire sur une phrase |
| `eu.leksis.rating` | le cours | une à cinq étoiles pour un cours |
| `eu.leksis.progress` | `self` | niveaux, cours et leçons terminées |
| `eu.leksis.practice` | le jour | un jour de pratique |
| `eu.leksis.profile` | `self` | préférences |

`eu.leksis.defs` contient les formes que plusieurs d’entre eux partagent.

## Des règles à connaître

- **Une fiche est entière.** Un changement est une nouvelle version de la fiche complète, jamais un correctif. Pour une entrée, `subject` contient l’adresse de la version qu’elle suit.
- **La dernière l’emporte**, quel que soit son auteur, pour le dictionnaire. Les anciennes versions sont conservées, marquées comme dépassées. Pour les phrases d’un
  corpus, ce sont les [votes](/docs/votes) qui décident.
- **Une fiche qui se contredit est ignorée** : celle qui emploie un trait qu’elle ne déclare pas, ou dépasse une limite de son lexique. La version d’avant reste.
- **Une fiche supprimée quitte l’index.** La plus récente de celles qui restent prend sa place.
- **Les lexiques peuvent encore changer** jusqu’à la version 1.0, sans rester compatibles.

Les corpus et les cours ne sont pas des fiches : on les charge dans Leksis, voir [Créer une extension](/docs/plugins). Les réponses aux exercices sont privées et ne
deviennent jamais des fiches.
