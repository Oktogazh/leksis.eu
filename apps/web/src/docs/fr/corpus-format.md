# Le format des corpus

Un **corpus** est un ensemble de phrases, chacune à une **adresse** numérotée, dans une ou plusieurs langues :
la même adresse dans deux langues est la même phrase, traduite. FLORES-200 en est un (2 009 adresses dans 204
variétés de langues) ; les phrases graduées d’un enseignant peuvent en être un autre. Les corpus sont trop gros
pour être publiés sous forme de fiches AT Protocol : ils entrent dans Leksis par un **importeur**, à partir d’un
dossier sur le disque. Cette page décrit ce dossier, dans la version 1 du format. Le validateur et l’importeur
sont dans `apps/api/src/corpus/` ; les corpus livrés avec Leksis, dans `apps/api/corpora/`.

## Le dossier

```
<corpus>/
  manifest.json      le corpus, son extension, et un fichier par langue
  <tag>.jsonl        un objet JSON par ligne, une ligne par adresse
```

## `manifest.json`

```json
{
  "format": 1,
  "id": "uk-learning",
  "title": "Ukrainian learning corpus",
  "summary": "Prose shown in Plugins.",
  "licence": "CC-BY-SA-4.0",
  "citation": "How to cite it.",
  "url": "https://…",
  "version": "1.0.0",
  "sourceLanguage": "uk",
  "addresses": 152,
  "description": [1, 3],
  "levels": { "from": 0, "to": 800 },
  "difficultyBands": [{ "label": "B1–B2", "from": 600, "to": 800 }],
  "plugin": { "id": "uk-learning", "title": "…", "summary": "…", "visibility": "public", "price": null },
  "files": { "uk": "uk.jsonl", "fr": "fr.jsonl" }
}
```

| Champ | Obligatoire | Sens |
|---|---|---|
| `format` | oui | Toujours `1` pour cette version du format. |
| `id` | oui | Minuscules, chiffres et traits d’union (64 au plus). C’est la clé du corpus dans la base de données. |
| `title`, `summary`, `citation` | oui | Le titre, la description et la référence, montrés dans Extensions et sur la page du corpus. |
| `licence` | non | Un identifiant SPDX, comme `CC-BY-SA-4.0`. À omettre quand les phrases n’ont pas de licence : l’application n’affiche alors rien. |
| `url` | non | D’où vient le corpus. |
| `version` | oui | Augmentée à chaque correction du corpus. |
| `sourceLanguage` | oui | La langue à partir de laquelle les autres ont été traduites. Elle doit avoir un fichier. |
| `purpose` | non | `learning` (par défaut) : les phrases sont jouées en exercices. `reference` : le corpus figure dans Extensions et se traduit comme les autres, mais n’est jamais joué. Le corpus de l’interface, qui contient les textes de l’application, en est un. |
| `priority` | non | Un nombre entier à partir de 1. [Traduire](/translate) propose les phrases de ces corpus avant toutes les autres, 1 en premier, tant qu’il vous en reste à écrire ou à évaluer, quel que soit le niveau demandé. |
| `addresses` | oui | La taille du corpus : chaque adresse est un nombre entier de 1 à ce nombre, 1 000 000 au plus. |
| `description` | non | La première et la dernière adresse des phrases qui donnent une idée du corpus. |
| `levels` | non | Les niveaux des personnes à qui le corpus s’adresse, `from` et `to`, des nombres entiers. En dessous de `from`, Jouer donne [d’autres phrases](/docs/next-exercise#which-corpora-count). Les phrases sans difficulté partent du milieu. Une fois les niveaux changés sur la page du corpus, un import n’y touche plus. |
| `difficultyBands` | non | Des plages nommées de difficulté de départ, sur l’échelle des [niveaux](/docs/rating). |
| `plugin` | oui | L’[extension](/docs/plugins) à laquelle le corpus appartient : `id`, `title`, `summary`, `visibility` (`public` ou `private`), `price` (`null` ou un nombre, pour l’affichage seulement). |
| `files` | oui | Un nom de fichier `.jsonl` par langue. |
| `upstream` | non | `{ adapter, url, sha256 }` : les lignes ne sont pas dans le dossier, mais lues au moment de l’import dans une archive extérieure, par l’adaptateur nommé ; l’archive est vérifiée avec `sha256`. |

Les langues sont des **codes BCP 47 en minuscules** (`uk`, `zh-hans`, `ar-eg`), dans `sourceLanguage`, dans les clés
de `files` et dans chaque `from`.

## `<tag>.jsonl`

Un objet JSON par ligne :

```json
{"address": 1, "text": "Мене звати Олена.", "state": "to-verify", "difficulty": 150, "tags": ["present"]}
{"address": 1, "text": "Je m'appelle Olena.", "from": "uk", "label": "A1 1"}
```

| Champ | Obligatoire | Sens |
|---|---|---|
| `address` | oui | Un nombre entier de 1 à `addresses`, unique dans le fichier. |
| `text` | oui | Non vide, sur une seule ligne, sans espace au début ni à la fin. |
| `from` | hors de la langue source | La langue à partir de laquelle ce texte a été traduit. Elle doit avoir une ligne à la même adresse. La langue source n’a pas de `from`. |
| `state` | non | `translated`, traduit (par défaut), ou `to-verify`, à vérifier, dans la langue source aussi. Une adresse sans ligne est « à traduire ». |
| `label` | non | L’adresse dans la source d’origine (`dev 1`, `GEN 1:1`), gardée pour en connaître la provenance. |
| `difficulty` | non | La difficulté de départ, sur l’échelle des niveaux (voir [les réglages](/docs/difficulty#starting-difficulty)). |
| `tags` | non | Des mots libres : un point de grammaire, un registre. |
| `sourceHash` | non | Sur une traduction : les 10 premiers chiffres hexadécimaux du SHA-256 du texte source dont elle est tirée. Quand le texte source n’est plus celui-là, la traduction est enregistrée comme `to-verify`. |

Le fichier d’une langue peut être partiel : les adresses manquantes donnent un avertissement, pas une erreur.

## La validation

Le dossier entier est vérifié avant qu’un seul document soit écrit : la forme du manifeste, la forme de chaque
ligne, des adresses uniques, un `from` sur chaque ligne hors de la langue source, qui désigne une langue ayant la
même adresse, aucun `from` dans la langue source, aucun fichier pour une langue absente du manifeste. La moindre
erreur arrête l’import ; les avertissements (langues partielles) sont signalés.

## Ce que l’importeur écrit

| Collection | Un document par | Clé |
|---|---|---|
| `plugins` | extension | `plugin.id` |
| `corpora` | corpus | `id` |
| `editions` | corpus × langue : l’état de chaque adresse, son segment, sa langue d’origine ; les totaux et l’avancement | `{corpus}:{tag}` |
| `segments` | adresse × langue × texte | `{corpus}.{tag}.{address}.{10 premiers chiffres hexadécimaux de sha256(text)}` |
| `translations` (arêtes du graphe) | ligne avec un `from` : segment source → ce segment | une empreinte des deux extrémités |

La **clé d’un segment est tirée de son texte**, ce qui a trois avantages :

- importer deux fois le même corpus n’écrit rien de nouveau ;
- un texte corrigé devient un nouveau segment, et l’ancien est conservé avec `current: false`, ainsi que ses liens
  de traduction : rien n’est jamais supprimé ;
- les traductions sont des liens entre deux phrases, et non « la même adresse » : l’adresse ne dit que la
  provenance, si bien qu’une phrase pourra un jour être traduite hors de son corpus, ou plusieurs fois.

La `difficulty` d’une ligne est la seule chose modifiée sur place : changez-la, importez à nouveau, et la phrase
enregistrée prend la nouvelle valeur, comme ceux de ses trous que personne n’a encore joués. Un trou déjà joué garde
la difficulté que les réponses lui ont donnée. Retirer une `difficulty` ne change rien.

Une **édition** (un corpus dans une langue) permet de voir un corpus grandir langue par langue : la page du corpus
montre, pour chaque langue, combien d’adresses sont traduites, à vérifier ou encore à traduire.

## Modifier un corpus dans l’application

Le propriétaire d’un corpus en voit toutes les phrases sans fichier : [Enseigner](/teach) montre ses corpus, chacun avec **Modifier les
phrases**. Il peut y chercher, en ajouter, en réécrire ou en retirer.

Pour en ajouter une, ouvrez **Ajouter une phrase** : la phrase, sa traduction si vous l’avez, la page d’où elle vient, puis Ajouter. Elle est aussitôt dans les exercices et dans
[Traduire](/translate).

- **Un import laisse ces phrases telles quelles.** Leurs adresses commencent à 1 000 001, qu’aucun fichier ne peut utiliser : les deux ne
  se rencontrent jamais. La page est gardée dans `label`.
- **Toute phrase peut être retirée**, celles des fichiers aussi. Elle quitte les exercices et [Traduire](/translate) dans toutes les langues, et
  aucun import ne la ramène. Les leçons qui la citent continuent sans elle.
- **Rien n’est effacé.** Choisissez « Retirées » dans la liste pour voir ces phrases et en remettre une, avec ses traductions et ce que des
  personnes y ont écrit ou voté.
- **Ce que les gens ont fait est montré** sous chaque phrase, par langue : versions écrites, votes pour et contre, commentaires. Choisissez
  « Avec des votes, des versions ou des commentaires » dans la liste pour ne voir que ces phrases.
- Pour mettre dans les fichiers des phrases ajoutées ici, retirez-les d’abord de la page : sinon le corpus les a deux fois.

### Des traductions depuis des fichiers

Pour traduire tout un corpus d’un coup, ou compléter une langue, ouvrez **Ajouter des traductions depuis des fichiers** sur la même page et choisissez un
fichier `.jsonl` par langue, qui porte son nom : `br.jsonl` pour le breton. Ses lignes sont celles décrites plus haut, et `from` peut être laissé de
côté : le texte est alors tenu pour traduit de la langue du corpus. Les fichiers sont d’abord vérifiés, et la page dit ce qu’ils apportent avant votre accord.

- **Une phrase que le fichier ne donne pas garde sa traduction.** Un fichier peut ne contenir que celles qui manquent.
- **Ce que des personnes ont écrit reste.** Le texte du fichier s’ajoute au leur, et les [votes](/docs/votes) décident lequel est montré.
- Les phrases ajoutées dans l’application peuvent être traduites aussi, par leur adresse. Les phrases elles-mêmes, dans la langue du corpus, ne se
  changent pas ainsi.
- Les langues ajoutées ici restent quand on ajoute de nouveau l’extension sans elles.

### Supprimer un corpus

[Enseigner](/teach) a **Supprimer** à côté de chacun de vos corpus et de vos cours publiés. La page dit d’abord ce qui part avec : les phrases et leurs
traductions, ce que des personnes ont écrit, leurs votes et leurs commentaires, et le cours avec ses leçons. **On ne peut pas revenir en arrière.**

- Une extension dont on supprime le seul corpus part avec lui. Si elle a aussi un cours, elle reste tant que vous ne supprimez pas le cours.
- **Les niveaux et les points gagnés dans les exercices restent**, comme les données que chacun garde sur son propre compte. Ce qui a été écrit pour ce
  corpus n’est plus compté.
- Tant que les leçons d’un cours font pratiquer un corpus, on ne peut pas le supprimer seul.
- Le même nom peut resservir. Le nouveau corpus commence sans ce que des personnes avaient écrit sur l’ancien.

Les corpus qu’écrivent les leçons d’un cours n’y sont pas : leurs phrases se changent dans la leçon.
