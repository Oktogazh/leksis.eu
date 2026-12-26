# Comment un trou est fait

Un **élément** est ce sur quoi un exercice est construit : une phrase d’un corpus (un *segment*) ou, plus tard, une
vedette du dictionnaire traitée comme une phrase très courte. Chaque élément a un **document d’exercice** qui liste
tous les trous essayés sur lui, chacun avec sa propre difficulté et ses propres comptes. Le serveur fabrique les
nouveaux trous à la volée et vérifie chaque réponse avec le texte avant d’en garder un. Les nombres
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
`o'` en ouzbek, quelle que soit la façon de la taper : `'`, `’`, `ʼ` ou `ʻ`. Aucun texte ne signale ces lettres :
quelqu’un qui connaît la langue [dit donc lesquelles ce sont](/docs/letters).

Certaines écritures ne mettent pas d’espace entre les mots : japonais, chinois, thaï, lao, khmer, birman… La ponctuation
n’y sépare que les propositions, et rien dans le texte ne dit où un mot commence ou finit. Ces écritures sont
répertoriées. Un mot d’une autre écriture au milieu d’elles (`NASA` dans une phrase japonaise) est un mot comme un
autre.

**Les coupes sont les mêmes partout.** Les navigateurs ont leur propre outil pour découper les textes, mais sa réponse
change de l’un à l’autre et selon leur version. Leksis applique donc ses propres règles, dans le navigateur et sur le
serveur, jusque dans ce qui compte comme un caractère (un accent va avec sa lettre, et les consonnes liées du hindi
comptent pour une).

## Le tirage d’un trou

Un nouveau trou vient de trois tirages, l’un après l’autre. Chacun penche vers le choix le plus difficile à mesure que votre niveau monte :

| | Le plus facile | Le plus difficile |
|---|---|---|
| 1. Le **mot** | le plus court | le plus long |
| 2. **Combien de lettres** sont cachées | une | toutes sauf une |
| 3. La **place** dans le mot | la fin | le début : un mot se trouve plus facilement par ses premières lettres |

**Pencher n’est jamais une certitude.** La moitié du temps, un tirage ne penche pas du tout : tous les choix ont la même chance. L’autre moitié suit
votre niveau $r$, par un nombre $t$ qui va de 0 à 1 :

```math
t = \operatorname{borne}\left(\frac{r}{{{LEARNING_SETTINGS.leanFull}}}; 0; 1\right)
```

où $\operatorname{borne}(x; 0; 1)$ est $x$ maintenu entre 0 et 1. Le choix le plus difficile vient alors avec la chance $t$, et le plus facile le reste du temps :

| Votre niveau | N’importe quel choix, au hasard | Le plus facile | Le plus difficile |
|---|---|---|---|
| 0 | 50 % | 50 % | 0 % |
| 500 | 50 % | 25 % | 25 % |
| {{LEARNING_SETTINGS.leanFull}} et plus | 50 % | 0 % | 50 % |

Tous les trous d’une phrase sont donc possibles à tous les niveaux. Ce qui garde un exercice à votre niveau, c’est [la phrase](/docs/next-exercise#which-sentence-comes-next).
Sur 291 phrases françaises courtes, cela donne :

| Votre niveau | Une lettre cachée | Toutes sauf une | À la fin | Au début |
|---|---|---|---|---|
| 0 | 84 % | 61 % | 70 % | 20 % |
| 500 | 59 % | 59 % | 44 % | 45 % |
| 1000 | 24 % | 67 % | 21 % | 71 % |

Un trou d’une lettre dans un mot de deux est à la fois « une lettre » et « toutes sauf une », et ces mots sont nombreux.

**Au moins une lettre du mot reste toujours visible.** Dans une écriture sans espaces, un trou fait toujours **exactement un caractère**,
tiré au hasard.

**Les noms propres ne sont presque jamais cachés**, puisque rien dans la phrase ne permet de trouver un nom de famille. Un mot
qui commence par une majuscule est pris pour un nom propre, sauf au début d’une phrase, dans un texte tout en majuscules, et
dans les langues qui mettent une majuscule à tous les noms, comme l’allemand. Il pèse
{{LEARNING_SETTINGS.nameWeight}} fois ce que pèse un autre mot quand le tirage ne penche pas, et il est laissé de côté quand il penche.

Le type du trou se lit à sa forme :

| Type | Ce qui est caché | Réponses acceptées |
|---|---|---|
| `letter` | une lettre (le seul type dans une écriture sans espaces) | cette lettre |
| `word-minus-first` | le mot après sa première lettre | la partie cachée, ou le mot entier |
| `word-part` | toute autre suite de deux lettres ou plus du mot | les lettres cachées |

Un trou est désigné par son type et sa position, `kind:start-end` (par exemple `letter:12-13`) : le même trou dans la
même phrase est donc toujours le même, et un trou écarté est reconnu et jamais tiré à nouveau. Le serveur tire le trou et n’envoie que
celui-là : il ne dit rien des autres trous de la phrase.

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
