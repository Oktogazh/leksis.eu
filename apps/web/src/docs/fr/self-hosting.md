# Installer Leksis soi-même

Le code est [sur GitHub](https://github.com/Oktogazh/leksis.eu). Il n’a **pas encore de licence** : vous pouvez le lire et l’essayer, mais [demandez](/docs/privacy#asking-a-question)
avant de publier quelque chose qui en est tiré.

Il a trois parties : l’application web, l’API, et une base de données, [ArangoDB](https://arangodb.com).

## Sur votre ordinateur

Il faut [Node.js](https://nodejs.org) 22, [Docker](https://www.docker.com) et git.

```bash
git clone https://github.com/Oktogazh/leksis.eu.git
cd leksis.eu
npm install
docker run -d --name leksis-arango -p 127.0.0.1:8529:8529 -e ARANGO_ROOT_PASSWORD=change-me arangodb/arangodb:3.12
cp apps/api/.env.example apps/api/.env
```

Écrivez le même mot de passe dans `apps/api/.env`, sous `ARANGO_PASSWORD`, puis :

```bash
npm run db:init
npm run dev -w @leksis/api
```

Et dans un autre terminal :

```bash
LEKSIS_API=http://127.0.0.1:8080 npm run dev -w @leksis/web
```

Leksis est alors à l’adresse `http://127.0.0.1:5173`. **Sans `LEKSIS_API`, l’application web lit leksis.eu** : c’est assez pour travailler sur les pages seules, sans base de
données.

**Ce que vous publiez est réel, même de là.** Vos fiches vont sur le serveur de votre compte, et leksis.eu les prend en compte. Utilisez un compte fait pour les essais.

## Lui donner des phrases

Une base neuve n’en contient aucune. Le dépôt a quelques corpus :

```bash
cd apps/api
npm run import-corpus -- corpora/uk-learning --uploader your.handle --dry-run
```

`CORPUS_UPLOADERS`, dans le fichier `.env`, liste les comptes qui peuvent les charger. Voir [Créer une extension](/docs/plugins#loading-a-plugin).

## Sur un serveur

`docker-compose.yml` fait tout tourner derrière [Caddy](https://caddyserver.com), qui s’occupe du HTTPS. Copiez `.env.example` en `.env` : chaque réglage y est expliqué.
