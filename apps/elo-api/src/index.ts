/**
 * Serveur. En production (conteneur derrière Caddy) : l'API seule, à la racine, sur PORT (8080).
 * En développement (ELO_SERVIR_WEB=1) : l'API sous /api et le front construit (apps/elo-web/dist) à la racine,
 * pour tout essayer sur http://localhost:8787 sans Caddy.
 */
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { fileURLToPath } from "node:url";
import { dirname, relative, resolve } from "node:path";
import { creerApp } from "./app.js";
import { connecter } from "./db.js";
import { authDepuisEnv } from "./auth.js";

const db = connecter();
const auth = authDepuisEnv();
const api = creerApp({ db, auth });
const port = Number(process.env.PORT ?? 8787);

let app: Hono = api;
if (process.env.ELO_SERVIR_WEB === "1") {
  const ici = dirname(fileURLToPath(import.meta.url));
  const racine = relative(process.cwd(), resolve(ici, "../../elo-web/dist")) || ".";
  app = new Hono();
  app.route("/api", api);
  app.use("/*", serveStatic({ root: racine }));
}
if (auth.nom.startsWith("simulée") && process.env.NODE_ENV === "production") {
  console.error("ELO_AUTH_SIMULEE=1 est interdit en production");
  process.exit(1);
}
serve({ fetch: app.fetch, port }, () => console.log(`elo : http://localhost:${port} (auth ${auth.nom})`));
