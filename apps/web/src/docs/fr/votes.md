# Votes : quelle version s’affiche

Toute personne qui a un compte peut voter **pour** ou **contre** chaque version d’une phrase, et sur autant de
versions qu’elle le souhaite. Écrire une version est déjà un vote pour elle. Le **score** d’une version est la somme
des votes pour, moins les votes contre. La version dont le score est le plus haut s’affiche et sert dans les
exercices. Une version au-dessous de 0 ne s’affiche pas et ne sert pas, mais elle est gardée, et d’autres votes
peuvent la faire revenir.

Un vote pèse plus quand la personne a montré un niveau plus élevé dans cette langue, par les exercices :

| Niveau | Poids d’un vote |
|---|---|
| pas encore établi | 1 |
| 120 | 1 |
| 300 | 4,6 |
| 412 | 9,7 |
| 500 | 16,8 |
| 800 | 99 |
| 1000 | 315 |

La formule est 10 à la puissance (niveau / {{VOTES.scale}}), moins 1. Cinq choses à savoir :

- **Votre niveau compte une fois établi par les exercices**, ce qui en demande de 15 à 60 pour la plupart des gens. D’ici là, vos votes
  pèsent 1.
- **Le poids est fixé quand Leksis reçoit le vote.** Les exercices faits ensuite ne changent pas les votes déjà
  donnés ; pour en redonner un avec votre niveau actuel, retirez-le d’abord.
- **Leksis ne dit à personne d’autre combien pèse votre vote, mais les scores sont publics.** Là où vous êtes la seule
  personne à avoir voté pour ou contre une version, on peut déduire de son score votre niveau à ce moment-là, même
  après la suppression de vos données Leksis.
- **Les votes ne changent le niveau de personne.** Seuls les exercices le font.
- **Les textes fournis avec un corpus pèsent 1**, comme le vote d’une personne dont le niveau n’est pas établi.

Le propriétaire d’un corpus peut choisir une version. Elle reste alors devant celles qui existaient à ce moment-là,
sauf si des votes la font passer au-dessous de 0.

Les textes de l’application suivent les mêmes règles, y compris en anglais.
