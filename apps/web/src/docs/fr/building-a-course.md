# Créer un cours

Un **cours** est une liste ordonnée de leçons qui enseigne une langue. Une leçon est un texte. Elle peut aussi avoir un
enregistrement, et une liste de phrases à pratiquer. Cette page explique comment en écrire un. Il n’y a pas besoin de savoir
programmer. Vous écrivez un cours [dans l’application](/docs/editing-a-course#starting-a-course-in-the-app), ou dans un dossier de fichiers, avec
n’importe quel éditeur de texte ; une fois qu’il est dans Leksis, vous le corrigez et le complétez
[dans l’application](/docs/editing-a-course#editing-in-the-app).

Vous pouvez écrire la méthode de votre choix. Leksis fournit la même chose à tous les cours : la page de la leçon, le lecteur,
le lien entre une expression et le moment où on l’entend, la pratique des leçons déjà terminées, et une page qui montre la
prochaine leçon à suivre. Ce que voient les apprenants est décrit dans [Apprendre avec un cours](/docs/courses).

**Qui peut publier aujourd’hui.** Seulement les comptes [autorisés à ajouter des extensions](/docs/plugins). Ils commencent un
cours dans l’application, ou bien le projet charge leur dossier avec une commande appelée *importeur*.
**Leksis n’accepte pas encore les cours d’autres enseignants** : il n’y a donc nulle part où envoyer le vôtre pour l’instant.
Vous pouvez déjà l’écrire sous forme de fichiers, et le vérifier vous-même comme expliqué [plus bas](#checking-your-course). La
première version peut être courte : une leçon suffit.

## Ce que vous préparez

Deux dossiers :

```
my-sentences/               les phrases à pratiquer (un corpus)
  manifest.json
  br.jsonl
  en.jsonl

my-course/                  le cours
  course.json               la liste des leçons
  description.en.md         ce qu'est le cours (facultatif)
  lessons/
    01.en.md                le texte de la leçon 1, en anglais
    02.en.md                le texte de la leçon 2, en anglais
```

Les phrases sont facultatives. Sans elles, on peut lire et écouter vos leçons, mais il n’y a rien à pratiquer. Si vous n’en avez
pas, passez la section suivante.

Les enregistrements ne sont pas dans le dossier. Ils restent chez l’hébergeur de votre choix, et le cours donne leurs adresses.

Enregistrez chaque fichier en texte brut, en UTF-8, le réglage normal de tout éditeur de texte. Un traitement de texte comme Word
n’écrit pas de texte brut.

L’exemple de cette page est un petit cours de breton pour anglophones. Il est complet : copiez-le, vérifiez-le, puis remplacez son
contenu par le vôtre.

## Les phrases

Un dossier de phrases est un **corpus**. Chaque phrase a un numéro, son **adresse**, et le même numéro dans deux fichiers est la
même phrase dans deux langues.

`my-sentences/br.jsonl`, une phrase par ligne :

```json
{"address": 1, "text": "Demat!"}
{"address": 2, "text": "Trugarez vras!"}
{"address": 3, "text": "Brav eo an amzer."}
```

`my-sentences/en.jsonl`, les traductions, montrées au deuxième essai et après la réponse :

```json
{"address": 1, "text": "Hello!", "from": "br"}
{"address": 2, "text": "Thank you very much!", "from": "br"}
{"address": 3, "text": "The weather is nice.", "from": "br"}
```

`my-sentences/manifest.json` :

```json
{
  "format": 1,
  "id": "breton-first-steps",
  "title": "Breton, first steps: sentences",
  "summary": "The sentences of the course.",
  "citation": "Written for the course Breton, first steps.",
  "version": "1.0.0",
  "sourceLanguage": "br",
  "addresses": 3,
  "plugin": {
    "id": "breton-first-steps",
    "title": "Breton, first steps",
    "summary": "A short course for beginners.",
    "visibility": "public",
    "price": null
  },
  "files": { "br": "br.jsonl", "en": "en.jsonl" }
}
```

`addresses` est le nombre de phrases. Le bloc `plugin` décrit la page d’[Extensions](/plugins) où se trouveront votre cours et ses
phrases. Tous les autres champs, et la façon de dire à quel point une phrase est difficile, sont dans
[le format des corpus](/docs/corpus-format).

- **Ne réutilisez jamais une adresse.** Ajoutez les nouvelles phrases à la fin, avec de nouveaux numéros.
- **Ces phrases servent à tout le monde.** Elles sont aussi tirées au hasard dans les exercices ordinaires, pour des personnes qui
  ne suivent pas votre cours. Écrivez des phrases qui se comprennent seules.
- N’utilisez que des phrases que vous avez le droit de publier.

## Le fichier du cours

`my-course/course.json` :

```json
{
  "formatVersion": {{COURSE.formatVersion}},
  "plugin": "breton-first-steps",
  "version": "1.0.0",
  "teaches": "br",
  "textLanguages": ["en"],
  "title": { "en": "Breton, first steps" },
  "description": { "en": "description.en.md" },
  "rhythm": { "every": "day" },
  "chapters": [{ "before": "1", "title": { "en": "Week 1" } }],
  "lessons": [
    {
      "id": "1",
      "title": { "en": "Lesson 1 · Hello" },
      "text": { "en": "lessons/01.en.md" },
      "media": {
        "kind": "file",
        "url": "https://example.org/recordings/01.m4a",
        "type": "audio/mp4",
        "duration": 185
      },
      "practice": { "corpus": "breton-first-steps", "addresses": [1, 2] }
    },
    {
      "id": "2",
      "title": { "en": "Lesson 2 · The weather" },
      "text": { "en": "lessons/02.en.md" },
      "practice": { "corpus": "breton-first-steps", "addresses": [3] }
    }
  ]
}
```

Ce format (JSON) est strict sur la ponctuation : une virgule entre deux éléments, aucune après le dernier, et seulement des
guillemets droits `"`. N’ajoutez aucun champ de votre cru : un champ inconnu est une erreur, pour qu’un champ mal écrit ne soit
jamais ignoré.

### Le cours

| Champ | Obligatoire | Règle |
|---|---|---|
| `formatVersion` | oui | Toujours `{{COURSE.formatVersion}}`. |
| `plugin` | oui | Le `plugin.id` de vos phrases, ou un nouveau si vous n’avez pas de phrases. Minuscules sans accent, chiffres et traits d’union ; 64 caractères au plus ; il ne commence pas par un trait d’union. Il figure dans l’adresse de votre cours et ne change pas. |
| `version` | oui | Trois nombres, comme `1.0.0`. Augmentez-la à chaque nouvelle version. |
| `teaches` | oui | La langue enseignée, par son code en minuscules : `br`, `uk`, `zh-hans`. |
| `textLanguages` | oui | Les langues dans lesquelles vos leçons sont écrites, la principale en premier. Au moins une, au plus {{COURSE.textLanguages}}, chacune une seule fois. |
| `title` | non | Le titre dans chaque langue des textes. Sans lui, c’est le titre de l’extension qui s’affiche. Obligatoire si vous n’avez pas de phrases, car l’extension prend alors le titre du cours. |
| `description` | non | Ce qu’est le cours, affiché sur sa page. Donnez le nom d’un fichier Markdown pour chaque langue des textes. |
| `rhythm` | non | À quelle fréquence une leçon est conseillée : voir [Le rythme](#rhythm). |
| `freeLessons` | non | Combien des premières leçons sont ouvertes à tous : voir [Qui peut ouvrir les leçons](#who-can-open-the-lessons). |
| `chapters` | non | Des titres au-dessus de groupes de leçons : voir [Les chapitres](#chapters). |
| `lessons` | oui | De 1 à {{COURSE.lessons}} leçons. Leur ordre dans la liste est celui du cours. |

### Une leçon

| Champ | Obligatoire | Règle |
|---|---|---|
| `id` | oui | Un nom court, comme `1` ou `verbs-2` : minuscules sans accent, chiffres et traits d’union ; 32 caractères au plus ; il ne commence pas par un trait d’union. Chaque leçon a le sien. |
| `title` | oui | Le titre dans chaque langue où la leçon est écrite. |
| `text` | oui | Le fichier Markdown de la leçon, pour chaque langue. |
| `media` | non | L’enregistrement : voir [L’enregistrement](/docs/media#the-recording). |
| `practice` | non | Les phrases que la leçon introduit : voir [La pratique](#practice). |
| `sentences` | non | Des phrases écrites d’après l’enregistrement de la leçon : voir [La pratique](#practice). |

**Ne changez jamais l’`id` d’une leçon publiée**, même si vous la déplacez dans le cours. Les liens vers la leçon et les progrès des
apprenants en dépendent.

Un titre est du texte simple de {{COURSE.title}} caractères au plus. Un fichier Markdown a au plus {{COURSE.text}} caractères. Le nom
d’un fichier Markdown part du dossier du cours et se termine par `.md`. Il ne contient que des lettres sans accent, des chiffres, des
points, des traits d’union et des tirets bas : pas d’espaces.

**Plusieurs langues pour les textes.** Listez-les dans `textLanguages`, puis donnez à chaque leçon un titre et un texte dans chacune :
`"text": { "en": "lessons/01.en.md", "fr": "lessons/01.fr.md" }`. L’application montre la langue de son interface, puis celles du
navigateur, puis la première de votre liste. Une leçon absente dans une langue n’est qu’un avertissement : elle s’affiche dans une autre.

## La pratique

```json
"practice": { "corpus": "breton-first-steps", "addresses": [1, 2] }
```

`corpus` est l’`id` écrit dans le manifeste de vos phrases. `addresses` liste les phrases que cette leçon introduit, de 1 à
{{COURSE.addresses}}, chacune une seule fois. Elles doivent exister dans la langue que vous enseignez.

Une leçon qui a un enregistrement peut aussi porter ses propres phrases, chacune liée à son moment. Elles n’ont pas besoin d’un dossier de
phrases et se pratiquent en plus de celles de `practice` :

```json
"sentences": [
  {
    "id": "demat",
    "start": 4,
    "end": 6.5,
    "text": "Demat!",
    "translations": { "en": "Hello!" }
  }
]
```

- `id` est un nom court, selon les mêmes règles que celui d’une leçon, donné à une seule phrase du cours. **Ne le changez et ne le réutilisez
  jamais** : l’adresse de la phrase le suit.
- `start` et `end` sont en secondes depuis le début de l’enregistrement, avec trois décimales au plus.
- `text` est ce qui est dit, dans la langue enseignée. `translations` est facultatif : une traduction par langue.
- Une leçon en a {{COURSE.sentences}} au plus. Il est plus simple de [les écrire dans l’application](/docs/editing-a-course#editing-in-the-app).

Une fois votre cours ajouté et une leçon terminée, ses phrases deviennent des exercices : quelques lettres sont cachées, et il faut les
retrouver. Vous n’écrivez pas les exercices. C’est Leksis qui fait les trous et [mesure leur difficulté](/docs/rating).

## Les chapitres

```json
"chapters": [
  { "before": "1", "title": { "en": "Week 1" } },
  { "before": "8", "title": { "en": "Week 2" } }
]
```

Un chapitre est un titre dans la liste des leçons. Il commence à la leçon nommée dans `before` et va jusqu’au chapitre suivant. À partir de
deux chapitres, un menu « Aller à » apparaît au-dessus de la liste. Un chapitre ne change rien d’autre : ni texte, ni adresse, ni effet sur
la progression.

- `before` est l’`id` d’une leçon. Deux chapitres ne peuvent pas commencer à la même leçon.
- `title` est donné dans au moins une des langues des textes.
- Un cours a au plus {{COURSE.chapters}} chapitres. Les leçons placées avant le premier ne sont sous aucun titre.

Un cours écrit avant les chapitres peut encore avoir `reviewEvery` dans son `rhythm`. Retirez-le : ce champ n’existe plus, et un fichier qui
le contient est refusé.

## Qui peut ouvrir les leçons

```json
"freeLessons": 3
```

Les premières leçons d’un cours sont ouvertes à tous, et vous choisissez combien : un nombre entier, 0 pour aucune. Sans `freeLessons`, il y en a
{{COURSE.free}}. Les autres s’ouvrent pour qui a un compte et a ajouté le cours. Elles
ne coûtent rien. La liste les montre toutes, avec un cadenas sur celles qui sont fermées.

Les enregistrements restent des fichiers publics : qui connaît l’adresse de l’un d’eux peut l’écouter.

## Le rythme

```json
"rhythm": { "every": "day" }
```

`every` vaut `day` (jour), `week` (semaine) ou `free` (libre). Il dit quand la leçon suivante est annoncée aux personnes qui ont ajouté
le cours : le lendemain d’une leçon terminée, sept jours après, ou tout de suite.

Sans `rhythm`, chacun suit le cours à son rythme, comme avec `free`.

Un rythme est une **recommandation, jamais un verrou**. Aucune leçon n’attend son jour pour s’ouvrir. Si vos textes disent « hier »
ou « demain », pensez que certaines personnes liront deux leçons le même jour, ou aucune pendant une semaine.

## Vérifier votre cours

La vérification, ou essai à blanc (`--dry-run`), lit vos deux dossiers et dit ce qui ne va pas. Elle ne publie rien. Elle tourne sur votre
ordinateur, dans un terminal, et répond en anglais. Si vous n’en avez jamais utilisé, demandez à quelqu’un qui connaît : de toute façon, le
projet lance la même vérification avant de publier.

1. Installez [Node.js](https://nodejs.org), dans sa version LTS, et [git](https://git-scm.com).
2. Récupérez Leksis, une seule fois :

```bash
git clone https://github.com/Oktogazh/leksis.eu.git
cd leksis.eu
npm install
```

3. Dans ce même dossier, donnez les adresses complètes de votre cours et de vos phrases :

```bash
npm run import-course -- /home/me/my-course --dry-run --corpus /home/me/my-sentences
```

Tant que vos enregistrements ne sont pas en ligne, ajoutez `--skip-media`. Avec cette option, l’exemple de cette page répond :

```
removed when shown: nothing
recordings: 1, not contacted (--skip-media)
valid: breton-first-steps v1.0.0, 2 lessons, texts in en
dry run: nothing written
```

Le mot à chercher est « valid ». Lisez aussi la liste qui suit « removed when shown » (retiré à l’affichage) : ce n’est pas une erreur, mais
les apprenants ne verront pas ces éléments. Lancez la vérification une dernière fois **sans** `--skip-media` quand les enregistrements sont
en ligne : elle demande alors à l’hébergeur de chacun si l’application peut l’utiliser.

Un **avertissement** (`warning`) n’arrête pas un cours. Une **erreur** (`error`), si. Chaque message commence par l’endroit dont il parle. Dans
`course.json`, les leçons sont comptées à partir de 0 : `lessons[0]` est la première.

Les messages les plus courants :

| Message | Que faire |
|---|---|
| `course.json: …` suivi d’une position | La ponctuation du fichier est fausse : souvent une virgule qui manque, ou une de trop. |
| `unknown field` | Champ inconnu : il est mal écrit ou au mauvais endroit. |
| `is not one of textLanguages` | Ajoutez la langue à `textLanguages`, ou corrigez son code. |
| `must be the path of a .md file in the directory` | Le nom du fichier contient une espace ou un accent, ou ne se termine pas par `.md`. |
| `ENOENT: no such file or directory` | Un fichier nommé dans `course.json` n’est pas dans le dossier. |
| `links to lesson 9, which does not exist` | Aucune leçon n’a cet `id`. |
| `second 200 is after the end of lesson 1` | Le moment est après la fin : corrigez-le, ou corrigez `duration`. |
| `lesson 2 has no recording` | Un lien mène à un moment, mais la leçon n’a pas de `media`. |
| `corpus … has no br sentence at 4` | Cette adresse n’est pas dans vos phrases. |
| `links to #2:05, which is not in the text` (avertissement) | Écrivez le moment en secondes, ou corrigez le nom du titre. |
| `the addresses in corpus … were not checked` (avertissement) | Ajoutez `--corpus` et le dossier de vos phrases. |
| `cannot be read (HTTP 404)` | L’adresse de l’enregistrement est fausse, ou le fichier n’est pas public. |
| `its host does not accept partial requests`, `its host does not allow other sites to read it` | Placez l’enregistrement chez un autre hébergeur. |

## Après la publication

Votre cours a sa page dans [Extensions](/plugins), et tout le monde peut lire ses leçons, avec ou sans compte.

Corrigez-le et complétez-le dans l’application, comme décrit ci-dessous. Les apprenants voient la nouvelle version et gardent leurs progrès.
Les versions précédentes sont conservées, mais ne s’affichent plus. Si vous retirez une leçon, les liens qui y mènent ne fonctionnent plus, et
l’éditeur ne donne son nom court à aucune autre : les personnes qui ont terminé la première verraient sinon la seconde comme déjà faite.

Laissez `visibility` sur `public` dans le manifeste de vos phrases. Vous seul pouvez ouvrir les leçons d’une extension privée.
