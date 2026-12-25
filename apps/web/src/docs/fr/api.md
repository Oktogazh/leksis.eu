# L’API

Leksis répond en JSON à l’adresse `https://leksis.eu/api`. Pour lire, il ne faut ni clé ni compte :

```bash
curl "https://leksis.eu/api/languages?locale=en"
```

| Adresse | Ce qu’elle donne |
|---|---|
| `/languages?locale=en` | les langues, avec leurs noms dans l’une d’elles |
| `/languages/br/dashboard` | les chiffres et les derniers changements d’une langue |
| `/languages/br/labels` | ses étiquettes grammaticales, avec le nombre d’entrées de chacune |
| `/languages/br/paradigms` | où sont ses tableaux de flexion |
| `/entries?q=&l=` | les mots qui commencent par `q`, dans les langues `l` |
| `/entries/<key>` | une entrée, et où est sa fiche |
| `/translate?q=&from=&to=` | les traductions, en passant aussi par d’autres langues |
| `/sources?q=` | les ouvrages que des exemples peuvent citer |
| `/corpora/plugins` | les extensions et leurs corpus |
| `/leaderboards` | les [classements](/docs/leaderboards) |
| `/activity` | les chiffres de la [page Activité](/activity) |

## Avant de compter dessus

- **Elle donne des adresses, pas des contenus.** Pour un mot, vous avez ses graphies et l’adresse de sa fiche, `recordURI`. Les définitions se lisent sur le
  serveur de son auteur, avec `com.atproto.repo.getRecord`.
- **Elle peut changer sans prévenir** jusqu’à la version 1.0. Les [fiches](/docs/lexicons) sont la partie durable.
- **Les recherches sont limitées** à une toutes les quelques secondes pour chaque adresse internet. Plus tôt, elle répond 429 et dit combien de temps attendre.
- **Une page d’un autre site ne peut pas l’appeler** depuis le navigateur. Un programme ou un serveur le peut.
- **On écrit avec son propre compte**, en publiant une fiche sur son serveur. Leksis la prend en compte en quelques secondes.
