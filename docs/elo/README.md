# elo — l'exercice à trous noté par Glicko (elo.leksis.eu)

> **Historical.** `apps/elo-api` and `apps/elo-web` were removed by ADR-0022 (learning folded into `apps/web` and `apps/api`); this page describes the superseded ADR-0021 design. The current rating algorithm is documented in the app at `/docs`.


Un exercice de langue à trous, omnilingue : on masque une lettre ou un mot d'un texte réel, l'apprenant le retrouve. Un même modèle (Glicko, une régression logistique de Rasch avec incertitude) classe le **niveau de l'apprenant** dans la langue apprise et la **difficulté de chaque exercice**. Chaque partie est journalisée, avec sa prédiction et sa **surprise en bits**, pour mesurer un jour la surprise nécessaire à l'acquisition d'un mot. Voir [`ALGORITHME.md`](ALGORITHME.md) et la décision d'architecture [ADR-0021](../adr/0021-cloze-exercise-elo.md).

## Où est le code

| Chemin | Rôle |
|---|---|
| `packages/glicko` | module partagé (TypeScript, testé) : formules Glicko, niveaux et difficultés de départ, barème « comprendre, pas deviner », tirage, comparaison des réponses |
| `apps/elo-api` | API Hono + arangojs, base ArangoDB **`elo`** (séparée de `leksis`) : sessions anonymes, journal des parties en ajout seul, garde-fous anti-triche, traductions (consensus à trois), notes, atelier des locuteurs |
| `apps/elo-api/import/construire.py` | import du corpus (Belebele complet, sources non téléchargeables) vers des JSONL, chargés par `db:charger` |
| `apps/elo-api/import/couverture.py` | couverture du corpus par langue et par source (CSV), lue par le tableau de bord de suivi des données |
| `apps/elo-web` | front statique : hors ligne, mode détails, « Comment ça marche » avec simulateur, atelier |
| `docs/elo/ALGORITHME.md` | documentation de l'algorithme (aussi affichée dans l'application) |

## Les données

- **Belebele** (Meta AI, **CC BY-SA 4.0**) se télécharge : `https://dl.fbaipublicfiles.com/belebele/Belebele.zip`. Source, passage et code de variante sont gardés sur chaque phrase et affichés sous chaque exercice.
- **Les sources qui ne se téléchargent pas** ne sont pas dans ce dépôt : corpus du prototype hors ligne, phrases de fluens (Alan Kersaudy), ukrainien synthétique écrit par Claude (à relire). L'import les lit dans `--sources DIR`, sinon `$ELO_SOURCES`, sinon `data/elo/sources/`. Sans elles, l'import charge Belebele seul et le signale.
- Les fichiers construits vont dans `data/elo/import/` (ignoré par git).

## Lancer en local

Prérequis : Node 22, Python 3, une ArangoDB 3.12 sans authentification sur `127.0.0.1:8529`.

```sh
npm install

# Corpus : Belebele dans un dossier à part, puis construction et chargement
mkdir -p ~/telechargements/belebele && (cd ~/telechargements/belebele && curl -sSLO https://dl.fbaipublicfiles.com/belebele/Belebele.zip && unzip -q Belebele.zip)
python3 -I apps/elo-api/import/construire.py --belebele ~/telechargements/belebele/Belebele --sortie data/elo/import --langues ukr_Cyrl,fra_Latn
ELO_DIDS_VALIDES="did:plc:aaaaaaaaaaaaaaaaaaaaaaaa=admin=*" npm run db:charger --workspace @leksis/elo-api

# Front, puis serveur de développement (API sous /api, front à la racine)
npm run build --workspace @leksis/elo-web
npm run dev --workspace @leksis/elo-api      # http://localhost:8787 (authentification simulée : en-tête X-Elo-Did)
```

## Essais

```sh
npx turbo run test --filter=@leksis/glicko --filter=@leksis/elo-api --filter=@leksis/elo-web
python3 apps/elo-web/test/essais_playwright.py --did-admin did:plc:aaaaaaaaaaaaaaaaaaaaaaaa   # serveur de dev lancé
```

Les essais de l'API créent une base `elo_essai_<pid>` et la suppriment ; sans ArangoDB joignable, ils sont sautés et le disent. La CI les lance contre une vraie ArangoDB (job `test-elo`).

## Variables d'environnement de l'API

| Variable | Rôle |
|---|---|
| `ARANGO_URL`, `ARANGO_USER`, `ARANGO_PASSWORD` | connexion à ArangoDB (partagées avec le dictionnaire) |
| `ELO_ARANGO_DB` | nom de la base de l'exercice (`elo`). Jamais `ARANGO_DB` : `leksis` et `_system` sont refusés |
| `PORT` | 8787 en développement, 8080 dans le conteneur |
| `ELO_DIDS_VALIDES` | DID validés (écriture directe des données linguistiques) : `did=rôle=langues`, séparés par des virgules ; lus par `db:init` et `db:charger` |
| `ELO_AUTH_SIMULEE` | `1` : accepte l'en-tête `X-Elo-Did` sans vérification. **Interdit en production** (le serveur refuse de démarrer avec `NODE_ENV=production`) |
| `ELO_SERVIR_WEB` | `1` : sert `apps/elo-web/dist` à la racine et l'API sous `/api` (développement) |

## Mise en ligne

- Le compose contient `elo-api` et `elo-web` ; le Caddyfile a un bloc `{$ELO_ADDRESS}`, fermé par défaut.
- **Une étiquette `v*` déploie** (GitHub Actions) : construction des images, `db:init` du dictionnaire et de l'exercice. Le site reste fermé tant que `.env` n'a pas `ELO_ADDRESS=elo.leksis.eu`.
- **Charger le corpus sur le VPS** (une fois, puis à chaque nouvelle source ; idempotent, ne remet aucun score à zéro) :

```sh
cd opt/leksis.eu
mkdir -p ~/elo-telechargements && (cd ~/elo-telechargements && curl -sSLO https://dl.fbaipublicfiles.com/belebele/Belebele.zip && unzip -q Belebele.zip)
python3 -I apps/elo-api/import/construire.py --belebele ~/elo-telechargements/Belebele --sortie ~/elo-import --sources ~/elo-sources
docker compose run --rm -v ~/elo-import:/donnees elo-api npm run db:charger --workspace @leksis/elo-api -- /donnees
```

- Vérifier : `curl -s https://elo.leksis.eu/api/sante`, puis jouer quelques parties sur téléphone et ordinateur.

## API (première version)

Routes à la racine (Caddy retire le préfixe `/api`). Session anonyme : en-tête `X-Elo-Session`.

`POST /sessions` · `GET /moi` · `POST /moi/reglages` · `GET /langues` · `GET /niveau/:langue` · `POST /niveau/:langue/choix` · `GET /exercice-suivant?langue&connue` · `POST /reponse` · `POST /second-essai` · `GET|POST /traduction` · `GET /notes/:exercice` · `GET /manquantes` · `GET /percentiles/:langue` · `POST /signalement` · `GET /export` · `POST /rattacher` · `GET /sante` · `GET /algorithme` · atelier : `GET /atelier/:langue`, `GET /atelier/:langue/propositions`, `GET /atelier/historique/:exercice`, `POST /atelier/correction`, `POST /atelier/valider/:correction`, `POST /atelier/exercice`, `POST /atelier/note`, `GET|POST /atelier/reglages`.
