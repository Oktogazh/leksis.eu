# Créer un cours

Un **cours** est une liste ordonnée de leçons qui enseigne une langue. Une leçon est un texte. Elle peut aussi avoir un
enregistrement, et une liste de phrases à pratiquer. Cette page explique comment en écrire un. Il n’y a pas besoin de savoir
programmer. Vous écrivez un cours [dans l’application](#starting-a-course-in-the-app), ou dans un dossier de fichiers, avec
n’importe quel éditeur de texte ; une fois qu’il est dans Leksis, vous le corrigez et le complétez
[dans l’application](#editing-in-the-app).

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
  "rhythm": { "every": "day", "reviewEvery": 7 },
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
| `lessons` | oui | De 1 à {{COURSE.lessons}} leçons. Leur ordre dans la liste est celui du cours. |

### Une leçon

| Champ | Obligatoire | Règle |
|---|---|---|
| `id` | oui | Un nom court, comme `1` ou `verbs-2` : minuscules sans accent, chiffres et traits d’union ; 32 caractères au plus ; il ne commence pas par un trait d’union. Chaque leçon a le sien. |
| `title` | oui | Le titre dans chaque langue où la leçon est écrite. |
| `text` | oui | Le fichier Markdown de la leçon, pour chaque langue. |
| `media` | non | L’enregistrement : voir [L’enregistrement](#the-recording). |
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

## Le texte d’une leçon

Les leçons s’écrivent en **Markdown** : du texte simple avec quelques signes. Le titre de la leçon est déjà affiché en haut de la page,
ne le répétez donc pas.

`my-course/lessons/01.en.md` :

```markdown
Listen once without reading, then again with the text.

[Demat!](#4) is how you greet someone. To thank them, say [trugarez vras](#12.5).

| Breton | English |
|---|---|
| **demat** | hello |
| **trugarez** | thank you |

## To remember

- *Demat* is used at any time of the day.
- The next lesson is about [the weather](lesson:2).
```

`my-course/lessons/02.en.md` :

```markdown
[Yesterday](lesson:1) you learnt to say hello. You can hear it [once more](lesson:1#4).

**Brav eo an amzer** means *the weather is nice*.

<details>
<summary>What does <em>amzer</em> mean?</summary>

It means **weather**, and also **time**.

</details>
```

`my-course/description.en.md` :

```markdown
A first contact with Breton, in short lessons. No previous knowledge is needed.
```

| Vous écrivez | Vous obtenez |
|---|---|
| une ligne vide | un nouveau paragraphe |
| `## To remember` | un titre de partie |
| `**word**`, `*word*` | du gras, de l’italique |
| `- one` | un élément de liste |
| `1. one` | un élément de liste numérotée |
| `> text` | une citation |
| `[text](https://example.org)` | un lien vers un autre site |
| `![what it shows](https://example.org/map.png)` | une image |

Markdown n’a pas de signe pour certaines choses. Vous pouvez alors utiliser du HTML ordinaire : `<u>` pour souligner, `<center>`, `<sub>`
et `<sup>`, `<ruby>` pour une lecture au-dessus d’un caractère, `<details>` pour une réponse à déplier, des tableaux aux cases fusionnées,
ou `<p style="color: teal">` pour une couleur.

### Deux pièges de Markdown

**Du gras qui finit par une ponctuation juste avant une lettre.** `**d'**ar gêr` montre ses étoiles au lieu de lettres grasses. Écrivez
`<strong>d'</strong>ar gêr`.

**Du Markdown dans un bloc HTML** (`<center>`, `<div>`, `<details>`, un tableau…). Il n’est lu qu’après une ligne vide. Ceci montre les
étoiles :

```markdown
<center>
**Demat!**
</center>
```

Ceci montre des lettres grasses :

```markdown
<center>

**Demat!**

</center>
```

### Les moments de l’enregistrement

Un lien vers `#` et un nombre de **secondes** permet d’écouter une expression : `[Demat!](#4)`. La page affiche le temps après
l’expression. Un clic lance l’enregistrement à cet endroit et, pendant la lecture, la dernière expression atteinte est mise en évidence.

- Comptez en secondes : 2 minutes 5 secondes s’écrit `#125`. `#2:05` ne fonctionne pas.
- Pour plus de précision, utilisez un point et jusqu’à trois décimales : `#12.5`.
- La leçon doit avoir un enregistrement, et le moment doit se trouver avant sa fin. Sinon, la vérification signale une erreur.

### Les liens entre les leçons

- `[the weather](lesson:2)` ouvre la leçon dont l’`id` est `2`.
- `[once more](lesson:1#4)` ouvre la leçon 1 à la seconde 4 de son enregistrement.
- `[see below](#to-remember)` mène au titre « To remember » du même texte : écrivez le titre en minuscules, avec un trait d’union à la
  place des espaces et de la ponctuation. Un nombre seul est toujours un moment de l’enregistrement, jamais un titre.

La description du cours peut aussi contenir des liens vers les leçons, mais elle n’a pas d’enregistrement à elle.

### Ce qui est retiré d’un texte

Votre texte est affiché à l’intérieur de l’application, sur les appareils des apprenants. Tout ce qui pourrait exécuter un programme,
imiter l’application ou la recouvrir est donc retiré à l’affichage. Votre fichier reste tel que vous l’avez écrit.

| Retiré | Pourquoi |
|---|---|
| Les scripts, et les attributs comme `onclick` | Ils exécutent un programme dans le navigateur. |
| `<iframe>`, `<object>`, `<embed>` | Ils font entrer un autre site dans la page. |
| `<audio>`, `<video>` | L’enregistrement va dans `media`, pour que l’application le joue et suive son écoute. |
| `<svg>`, `<math>` | Ils peuvent cacher des scripts. Utilisez une image. |
| Les formulaires, champs et boutons | On pourrait les prendre pour ceux de l’application. |
| Les blocs `<style>`, `class`, et les styles qui placent quelque chose sur la page (`position`, marges négatives…) | Ils pourraient changer l’aspect de l’application ou la recouvrir. La couleur, l’alignement, la police, la taille, l’espacement et les bordures sont conservés. |
| Les images qui ne commencent pas par `https://`, et les liens qui ne mènent pas à un site, une adresse électronique, un numéro de téléphone, une leçon ou un endroit du texte | Une image ou une page de votre dossier n’est pas envoyée avec le cours. |
| Les commentaires, `<!-- … -->` | Personne ne les verrait, mais n’importe qui pourrait les lire. |

Rien ne disparaît en silence : la vérification liste chaque élément retiré, avec sa leçon. Les mots contenus dans un formulaire ou un
bouton retiré restent ; ceux contenus dans un script, un `<iframe>` ou un `<svg>` partent avec lui.

## L’enregistrement

```json
"media": {
  "kind": "file",
  "url": "https://example.org/recordings/01.m4a",
  "type": "audio/mp4",
  "duration": 185
}
```

| Champ | Règle |
|---|---|
| `kind` | Toujours `file`. |
| `url` | L’adresse directe du fichier, commençant par `https://`. Pas celle d’une page qui contient un lecteur. |
| `type` | Le type de fichier : `audio/mp4` pour `.m4a`, `audio/mpeg` pour `.mp3`, `video/mp4` pour une vidéo. |
| `duration` | La durée en **secondes** : 3 minutes 5 secondes s’écrit `185`. |

Les quatre sont obligatoires. Donnez la bonne durée : Leksis ne la compare pas au fichier. Elle sert à vérifier vos moments, et à savoir
quand une personne a entendu {{COURSE.listenedPercent}} % de l’enregistrement, ce qui termine la leçon.

**Ce que l’hébergeur doit permettre :**

- **Lire une partie du fichier** (requêtes partielles), pour que le lecteur puisse aller à un moment précis.
- **La lecture par d’autres sites** (CORS), pour que Leksis puisse utiliser le fichier.
- **Aucune modification du fichier.** Certains hébergeurs de podcasts insèrent des publicités : tous les moments qui suivent seraient
  alors faux.

Vous n’avez pas besoin de savoir tester les deux premiers points : la vérification le fait. Un jeu de données public sur
[Hugging Face](https://huggingface.co/docs/hub/datasets) permet les deux. C’est gratuit, mais rien n’y est garanti : gardez votre propre
copie des fichiers.

Toute personne qui a l’adresse d’un enregistrement peut le télécharger. Leksis ne juge jamais un enregistrement : ce qui s’y dit ne
dépend que de vous.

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
- Une leçon en a {{COURSE.sentences}} au plus. Il est plus simple de [les écrire dans l’application](#editing-in-the-app).

Une fois votre cours ajouté et une leçon terminée, ses phrases deviennent des exercices : quelques lettres sont cachées, et il faut les
retrouver. Vous n’écrivez pas les exercices. C’est Leksis qui fait les trous et [mesure leur difficulté](/docs/rating).

## Le rythme

```json
"rhythm": { "every": "day", "reviewEvery": 7 }
```

- `every` vaut `day` (jour), `week` (semaine) ou `free` (libre). Il dit quand la leçon suivante est annoncée aux personnes qui ont ajouté
  le cours : le lendemain d’une leçon terminée, sept jours après, ou tout de suite.
- `reviewEvery` est facultatif : un nombre entier, 2 ou plus. Avec 7, les leçons 7, 14, 21… portent la mention « Révision » dans la liste.
  Cela ne change rien d’autre.

Sans `rhythm`, chacun suit le cours à son rythme, comme avec `free`.

Un rythme est une **recommandation, jamais un verrou**. Toutes les leçons sont ouvertes dès le premier jour. Si vos textes disent « hier »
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

## Commencer un cours dans l’application

La page [Enseigner](/teach), juste sous Extensions dans le menu, contient vos cours, avec leurs apprenants, leur aperçu et leurs versions.
Si votre compte est autorisé à en commencer un, elle a aussi un bouton **Nouveau cours**. Donnez :

- **son titre**, que vous pourrez changer ;
- **la langue enseignée**, et **les langues de ses textes**, la principale en premier ;
- **son adresse** : des lettres minuscules sans accent, des chiffres et des traits d’union. Elle ne pourra plus changer, et une adresse
  qu’un autre cours a déjà utilisée est refusée.

L’éditeur s’ouvre sur un cours vide. **Personne d’autre ne le voit, pas même son nom, tant que vous ne l’avez pas publié.** Pour être publié,
il lui faut au moins une leçon, avec un titre et un texte. En attendant, vous seul le retrouvez, sur la page [Enseigner](/teach), et **Supprimer ce cours**
l’efface définitivement et libère son adresse. Un cours publié ne peut plus être supprimé.

Un nouveau cours n’a pas de phrases à pratiquer : vous pouvez en écrire [d’après les enregistrements de ses leçons](#sentences-from-a-recording). Si vous avez déjà une extension avec des
phrases et sans cours, commencez le cours à son adresse : il pourra les utiliser. Sinon, des phrases peuvent être chargées plus tard sous le
même nom.

Un compte peut avoir {{COURSE.unpublished}} cours non publiés à la fois, et {{COURSE.perOwner}} en tout.

## Modifier dans l’application

Connectez-vous avec le compte propriétaire de l’extension, ouvrez sa page dans [Extensions](/plugins) et choisissez **Modifier le cours**.
Personne d’autre n’a ce bouton, et Leksis vérifie votre compte à chaque demande.

- **Le cours** : son titre, sa description, ses langues, son rythme et l’ordre des leçons. Le titre est aussi le nom de l’extension. Vous
  pouvez ajouter une leçon ou en retirer une. Tant que vous n’avez pas publié, ajouter une leçon avec le même nom court fait revenir celle que
  vous avez retirée.
- **Le texte d’une leçon** s’écrit d’un côté et s’affiche de l’autre, comme les apprenants le verront. Ce qui en est
  [retiré](#what-is-removed-from-a-text) est listé en dessous.
- **L’enregistrement** : collez son lien et choisissez **Tester et utiliser**. Leksis lit le fichier et mesure sa durée.
- **Les moments** : lancez l’enregistrement, sélectionnez une expression, et appuyez sur **Fixer le moment** quand vous l’entendez. Au clavier,
  Ctrl Entrée (⌘ Entrée sur un Mac) fait la même chose.
- **Phrases tirées de l’enregistrement** : voir [plus bas](#sentences-from-a-recording).
- **La pratique** : cochez les phrases que la leçon introduit, parmi celles de votre extension.
- **Voir comme un apprenant**, sur le cours et sur chaque leçon, ouvre les pages qu’auront vos apprenants, avec votre brouillon dedans : le
  cours, les leçons, leurs enregistrements et leurs exercices. Vous seul pouvez ouvrir cet aperçu, et rien de ce que vous y faites n’est gardé.
  **Retour à l’éditeur** vous ramène là où vous étiez en train d’écrire.

Ce que vous écrivez s’enregistre tout seul, dans un **brouillon que vous seul voyez**. Si la connexion est coupée, le texte reste dans votre
navigateur et sera enregistré plus tard. Si vous avez modifié le même texte dans un autre onglet ou sur un autre appareil, rien n’est écrasé :
vous choisissez lequel garder.

**Vérifier et publier** lit le cours entier et liste ce qu’il faut corriger. Rien ne change pour les apprenants avant votre confirmation.
**Abandonner mes modifications** revient à la version publiée. **Exporter en fichiers** vous donne le dossier décrit sur cette page.

**Voir toutes les versions** liste tout ce que vous avez publié, en fichiers ou depuis l’application : numéro, date, et ce qui a changé. Vous
pouvez regarder chacune comme l’avaient vos apprenants, et la **faire revenir** :

- Elle prend la place de votre brouillon. Si vous avez des modifications non publiées, Leksis vous prévient d’abord : elles seraient perdues.
- Les apprenants n’en voient rien tant que vous ne l’avez pas vérifiée et publiée, comme toute modification, sous un nouveau numéro. Aucune
  version n’est jamais réécrite ni supprimée.
- Les leçons que vous aviez supprimées depuis reviennent à la même adresse, toujours terminées pour les personnes qui les avaient finies.
- Leksis conserve le lien d’un enregistrement, pas son fichier : si le fichier n’est plus en ligne, la leçon n’a pas de son. Les phrases
  cochées restent celles du corpus d’aujourd’hui : la vérification vous dit s’il en manque une.

**Apprenants** montre qui a ajouté le cours publié : combien de personnes, combien sont venues depuis lundi, et pour chacune la dernière leçon
atteinte, le jour de la dernière visite et le niveau dans la langue enseignée. Vous seul pouvez ouvrir cette page, et vos propres visites, une
fois connecté, n’y sont pas.

- Les personnes connectées y ont le nom de leur compte. Les autres ont un numéro, qui reste le même, et un niveau arrondi à
  {{COURSE_LEARNERS.ratingStep}}. La [page des apprenants](/docs/courses#what-the-owner-of-a-course-sees) leur dit ce que vous voyez.
- Une personne sans nom qui utilise plusieurs appareils peut compter plusieurs fois. Qui se connecte quitte pour de bon son numéro.
- Une personne qui retire le cours de sa page Apprendre n’est plus dans la liste.

Une fois un cours modifié dans l’application, c’est la copie de Leksis qui fait référence : envoyer à nouveau le dossier ne la change plus.

### Des phrases tirées d’un enregistrement

Dans une leçon qui a un enregistrement :

1. Lancez-le, et appuyez sur **Une phrase commence ici** quand la phrase commence, puis sur **Elle finit ici**.
2. Écrivez ce qui est dit, puis ses traductions, une par langue de vos textes. Elles sont facultatives.
3. **Écouter** joue la phrase seule. Corrigez son début et sa fin en secondes, ou avec **Maintenant**, qui prend le moment écouté.

Les moments déjà liés dans votre texte peuvent devenir des phrases d’une seule pression. Le texte lui-même ne change pas, l’enregistrement non
plus. Leksis n’écrit rien à votre place et n’envoie l’enregistrement nulle part.

Ces phrases font partie du brouillon de la leçon. Une fois publiées :

- les apprenants les pratiquent après la leçon, avec les phrases que vous avez cochées ;
- elles ont leur propre page dans [Extensions](/plugins), où l’on peut les traduire et les corriger, et **elles sont aussi tirées au hasard dans
  les exercices ordinaires**, comme toute phrase ;
- chacune garde son numéro pour toujours, même si vous la corrigez. Si vous la retirez, son numéro n’est donné à aucune autre, et elle revient
  avec le même si vous faites revenir une version précédente. Une phrase sur laquelle des personnes ont écrit reste sur sa page quand vous
  la retirez de la leçon.

Si vous remplacez l’enregistrement, réécoutez chaque phrase : son moment a pu se décaler. La vérification signale une phrase qui finit avant de
commencer ou après la fin de l’enregistrement, et vous avertit quand deux phrases se chevauchent. Les exercices ne font pas encore entendre la
phrase : on la lit.
