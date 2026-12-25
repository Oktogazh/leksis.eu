# Le texte d’une leçon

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

## Deux pièges de Markdown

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

## Les moments de l’enregistrement

Un lien vers `#` et un nombre de **secondes** permet d’écouter une expression : `[Demat!](#4)`. La page affiche le temps après
l’expression. Un clic lance l’enregistrement à cet endroit et, pendant la lecture, la dernière expression atteinte est mise en évidence.

- Comptez en secondes : 2 minutes 5 secondes s’écrit `#125`. `#2:05` ne fonctionne pas.
- Pour plus de précision, utilisez un point et jusqu’à trois décimales : `#12.5`.
- La leçon doit avoir un enregistrement, et le moment doit se trouver avant sa fin. Sinon, la vérification signale une erreur.

## Les liens entre les leçons

- `[the weather](lesson:2)` ouvre la leçon dont l’`id` est `2`.
- `[once more](lesson:1#4)` ouvre la leçon 1 à la seconde 4 de son enregistrement.
- `[see below](#to-remember)` mène au titre « To remember » du même texte : écrivez le titre en minuscules, avec un trait d’union à la
  place des espaces et de la ponctuation. Un nombre seul est toujours un moment de l’enregistrement, jamais un titre.

La description du cours peut aussi contenir des liens vers les leçons, mais elle n’a pas d’enregistrement à elle.

## Ce qui est retiré d’un texte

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
