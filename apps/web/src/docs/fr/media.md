# Images et sons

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

## Les images

Une image se met dans le texte d’une leçon, ou dans la description du cours : `![ce qu’elle montre](https://example.org/map.png)`. Ce que vous écrivez entre les crochets est lu
à voix haute aux personnes qui ne la voient pas.

Comme pour un enregistrement, Leksis garde l’adresse, pas le fichier. Elle doit commencer par `https://` et mener à l’image elle-même. Le site qui la contient voit l’adresse
internet de vos apprenants, comme le dit [la page sur la vie privée](/docs/privacy).
