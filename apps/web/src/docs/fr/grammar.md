# Grammaire et étiquettes

Chaque langue dit elle-même quels termes de grammaire son dictionnaire emploie, et comment ils s’y appellent : *n.* et *nf.* en français, *ak.* en
breton. Cela se fait une seule fois, sur la page de la langue, avec **Déclarer ou renommer une étiquette**. Toutes les entrées s’en servent ensuite.

## Balise et étiquette

- Une **balise** est faite pour les machines, et la même dans toutes les langues : `NOUN`, `Gender=Fem`. Leksis les prend dans
  [Universal Dependencies](https://universaldependencies.org), que les linguistes emploient pour un grand nombre de langues.
- Une **étiquette** est faite pour les lecteurs, dans la langue elle-même : une forme complète, et une abréviation si le dictionnaire en imprime une.

Les entrées ne portent que des balises. Si vous corrigez une étiquette, toutes les entrées montrent la nouvelle. Une balise que personne n’a encore nommée
s’affiche telle quelle, et la page de la langue liste celles qui restent à nommer.

## Les primitives

Les éléments de base. Ne déclarez que ce que la langue emploie, puisque cela seul sera proposé à qui écrit un mot :

1. les **parties du discours** : nom, verbe, adjectif… ;
2. les **traits** : genre, nombre, cas, temps…, puis leurs **valeurs** : féminin, pluriel… ;
3. les **classes flexionnelles**, si les mots se rangent par déclinaison ou par groupe de conjugaison ;
4. les **étiquettes lexicographiques**, qui disent comment un mot s’emploie : *archaïque*, *familier*, *botanique* ;
5. les **simples abréviations** du dictionnaire, comme *qqn* pour *quelqu’un*.

Si Universal Dependencies n’a pas de terme pour quelque chose, la langue peut déclarer le sien. Le singulatif breton en est un.

## Les catégories

Une catégorie est une sorte de vedette : nom, puis nom féminin, puis nom féminin de la deuxième déclinaison. Pour chacune, dites **quels traits définissent
ses vedettes**, comme le genre pour les noms. Qui ajoute un mot avance alors pas à pas : nom, puis féminin.

Vous pouvez donner à une catégorie une seule abréviation, comme *nf.* Sans nom, ses éléments s’affichent l’un après l’autre : *n. f.*

Les formes d’un mot, son pluriel par exemple, ne vont pas ici mais dans [les tableaux de flexion](/docs/inflection).
