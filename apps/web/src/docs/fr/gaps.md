# Comment un trou est fait

Un **élément** est ce sur quoi un exercice est construit : une phrase d’un corpus (un *segment*) ou, plus tard, une
vedette du dictionnaire traitée comme une phrase très courte. Chaque élément a un **document d’exercice** qui liste
tous les trous essayés sur lui, chacun avec sa propre difficulté et ses propres comptes. Votre navigateur fabrique les
nouveaux trous à la volée ; le serveur vérifie chacun d’eux avec le texte avant de le garder. Les nombres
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
`o'` en ouzbek, quelle que soit la façon de la taper : `'`, `’`, `ʼ` ou `ʻ`. Aucun texte ne signale ces lettres : chaque
langue concernée a donc sa propre liste (`packages/types/src/spelling.ts`).

Certaines écritures ne mettent pas d’espace entre les mots : japonais, chinois, thaï, lao, khmer, birman… La ponctuation
n’y sépare que les propositions, et rien dans le texte ne dit où un mot commence ou finit. Ces écritures sont
répertoriées. Un mot d’une autre écriture au milieu d’elles (`NASA` dans une phrase japonaise) est un mot comme un
autre.

**Les coupes sont les mêmes partout.** Les navigateurs ont leur propre outil pour découper les textes, mais sa réponse
change de l’un à l’autre et selon leur version. Leksis applique donc ses propres règles, dans le navigateur et sur le
serveur, jusque dans ce qui compte comme un caractère (un accent va avec sa lettre, et les consonnes liées du hindi
comptent pour une).

## Le tirage d’un trou

Un nouveau trou est tiré **au hasard**, parmi ceux dont la difficulté de départ est dans votre zone (voir
[Quel trou vous jouez](/docs/next-exercise#which-gap-you-play)), en trois étapes :

1. un **mot** de la phrase, au hasard (dans une écriture sans espaces, plutôt un caractère au hasard) ;
2. un **nombre de lettres** à cacher, au hasard, d’une seule à toutes les lettres du mot sauf une. Moins il y en a, plus
   c’est probable : cacher une lettre est deux fois plus probable qu’en cacher deux, et trois fois plus qu’en cacher
   trois ;
3. un **début**, au hasard, tel que les lettres cachées tiennent dans le mot.

Chaque étape ne propose que ce qui mène à un trou dans la zone. Toutes les places dans un mot sont possibles à tous les
niveaux ; le nombre de lettres cachées suit votre niveau.

Ainsi, **au moins une lettre du mot reste toujours visible**, et le trou peut se trouver au début, au milieu ou à la fin
du mot. Dans une écriture sans espaces, un trou fait toujours **exactement un caractère**.

**Plus votre niveau est haut, plus un mot long est probable.** Jusqu’à {{LEARNING_SETTINGS.longWords.from}}, tous les
mots ont la même chance. Au-dessus, la chance d’un mot de $L$ lettres est proportionnelle ($\propto$) :

```math
\text{chance} \propto L^k
```

où $k$ gagne 1 tous les {{LEARNING_SETTINGS.longWords.step}} points de votre niveau $r$, jusqu’à
{{LEARNING_SETTINGS.longWords.most}}. $\operatorname{borne}(x; 0; 2)$ est $x$ maintenu entre 0 et 2 :

```math
k = \operatorname{borne}\left(\frac{r - {{LEARNING_SETTINGS.longWords.from}}}{{{LEARNING_SETTINGS.longWords.step}}}; 0; {{LEARNING_SETTINGS.longWords.most}}\right)
```

Au niveau 900, un mot de dix lettres est deux fois plus probable qu’un mot de cinq ; à 1500, quatre fois.

**Les noms propres ne sont presque jamais cachés**, puisque rien dans la phrase ne permet de trouver un nom de famille. Un mot
qui commence par une majuscule est pris pour un nom propre, sauf au début d’une phrase, dans un texte tout en majuscules, et
dans les langues qui mettent une majuscule à tous les noms, comme l’allemand. Au tirage, il pèse
{{LEARNING_SETTINGS.nameWeight}} fois ce que pèse un autre mot.

Le type du trou se lit à sa forme :

| Type | Ce qui est caché | Réponses acceptées |
|---|---|---|
| `letter` | une lettre (le seul type dans une écriture sans espaces) | cette lettre |
| `word-minus-first` | le mot après sa première lettre | la partie cachée, ou le mot entier |
| `word-part` | toute autre suite de deux lettres ou plus du mot | les lettres cachées |

Un trou est désigné par son type et sa position, `kind:start-end` (par exemple `letter:12-13`) : le même trou dans la
même phrase est donc toujours le même, et un trou écarté est reconnu et jamais tiré à nouveau. Votre navigateur tire le
trou ; le serveur le vérifie avec la même règle (`checkGap` dans `packages/types/src/segmentation.ts`) avant de le
garder.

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
