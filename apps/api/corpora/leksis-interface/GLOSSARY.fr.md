# Vocabulaire de l'interface en français

Pour que l'application parle d'une seule voix. Les textes sont dans `fr.jsonl`, tous « à vérifier »
(`to-verify`) : ce sont des brouillons.

**On dit « vous »**, comme les leçons de breton. Pas de participe ni d'adjectif qui oblige à choisir
un genre pour la personne qui lit. Phrases courtes, à l'impératif pour les boutons d'aide, à
l'infinitif pour les actions (« Ajouter ce cours »).

| Anglais | Français | Remarque |
|---|---|---|
| account, handle | compte, identifiant | |
| antonym, opposite | antonyme, contraire | |
| assertion | affirmation | une relation que quelqu'un publie |
| bind, bound, unbind | associer, associé, dissocier | donner un nom à une balise |
| cell | case | d'un tableau de flexion |
| citation | référence | « citation » voudrait dire la phrase citée |
| cognate | mot apparenté ; la relation : parenté | |
| contest | contester, contestation | le droit de se faire rendre les points d'un exercice |
| corpus, course, lesson | corpus, cours, leçon | |
| draft | brouillon | |
| draw (round) | ne compte pas | « match nul » n'aide personne |
| entry, headword | entrée, vedette | |
| feature, value | trait, valeur | en grammaire |
| gap, mask | trou | un seul mot pour les deux |
| hint | aide | la traduction montrée |
| label | étiquette | |
| language tag | code de langue | |
| pending work, flagged for review | à compléter, à relire | |
| plugin | extension | la page « Plugins » : « Extensions » |
| practise, practice | pratiquer, pratique | |
| rating | niveau ; pour un trou : difficulté | « cote » pour personne |
| record (AT Protocol) | fiche | jamais « enregistrement » |
| recording | enregistrement | le son d'une leçon |
| round | exercice | |
| sense, spelling, form | sens, graphie, forme | |
| settings saved, save | enregistrer | |
| tag (grammar) | balise | |

Restent tels quels : Leksis, PDS, AT Protocol, OCLC, Universal Dependencies, Glicko-2, RD, Markdown,
et les valeurs à taper (`NOUN|Gender=Fem`, `Register`).

**Typographie** : apostrophe ’, guillemets « », espace insécable avant `:` `»` `%` `€` et après `«`,
espace fine insécable avant `;` `!` `?`.

**Pluriels** : `_one` sert pour 0 et 1, donc `{{count}}` y figure toujours ; `_many` sert pour les
millions (« 1 000 000 de leçons »).

Les pages de la documentation suivent le même vocabulaire. Leur français est dans `apps/web/src/docs/fr/` ; quand
l'anglais change, `node scripts/docs-translations.mjs` dit ce qu'il faut reprendre.

Pour ajouter ou corriger des textes, voir « The interface corpus » dans `../README.md`.
