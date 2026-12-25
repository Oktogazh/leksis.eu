# Running Leksis yourself

The code is [on GitHub](https://github.com/Oktogazh/leksis.eu). It has **no licence yet**: you can read it and try it, but [ask](/docs/privacy#asking-a-question)
before you publish something made from it.

It has three parts: the web app, the API, and a database, [ArangoDB](https://arangodb.com).

## On your computer

You need [Node.js](https://nodejs.org) 22, [Docker](https://www.docker.com) and git.

```bash
git clone https://github.com/Oktogazh/leksis.eu.git
cd leksis.eu
npm install
docker run -d --name leksis-arango -p 127.0.0.1:8529:8529 -e ARANGO_ROOT_PASSWORD=change-me arangodb/arangodb:3.12
cp apps/api/.env.example apps/api/.env
```

Write the same password in `apps/api/.env`, as `ARANGO_PASSWORD`, then:

```bash
npm run db:init
npm run dev -w @leksis/api
```

And in another terminal:

```bash
LEKSIS_API=http://127.0.0.1:8080 npm run dev -w @leksis/web
```

Leksis is then at `http://127.0.0.1:5173`. **Without `LEKSIS_API`, the web app reads from leksis.eu**: enough to work on the pages alone, without a database.

**What you publish is real, even from there.** Your records go to your account's server, and leksis.eu picks them up. Use an account made for tests.

## Giving it sentences

A new database holds none. The repository has a few corpora:

```bash
cd apps/api
npm run import-corpus -- corpora/uk-learning --uploader your.handle --dry-run
```

`CORPUS_UPLOADERS`, in the `.env` file, lists the accounts that may load them. See [Making a plugin](/docs/plugins#loading-a-plugin).

## On a server

`docker-compose.yml` runs everything behind [Caddy](https://caddyserver.com), which takes care of HTTPS. Copy `.env.example` to `.env`: each setting is explained there.
