/**
 * Routes HTTP. L'objet `api` simulé de la v9 devient ces appels.
 *
 * Les routes sont à la racine (comme l'API de Leksis) : en production, Caddy envoie elo.leksis.eu/api/* ici en retirant
 * le préfixe. En développement, index.ts monte la même application sous /api et sert le front à côté.
 *
 * Identité :
 *  - session anonyme : en-tête `X-Elo-Session: <secret>` (rendu une fois par POST /sessions) ;
 *  - compte ATProto : voir auth.ts (simulé pour l'instant).
 */
import { Hono, type Context } from "hono";
import type { Database } from "arangojs";
import { REGLAGES, REGLAGES_TIRAGE, NIVEAUX, VERSION_ALGORITHME } from "@leksis/glicko";
import { Service, ErreurApi } from "./service.js";
import { Atelier } from "./atelier.js";
import { pingDb } from "./db.js";
import { LimiteDebit, REGLAGES_ANTITRICHE } from "./antitriche.js";
import type { Authentificateur } from "./auth.js";

export interface Options {
  db: Database;
  auth: Authentificateur;
  /** Désactive les limites de débit (essais). */
  sansLimite?: boolean;
}

const LANGUE = /^[A-Za-z]{2,3}(-[A-Za-z]{4})?$/;

function ipDe(c: Context): string {
  const xff = c.req.header("x-forwarded-for");
  if (xff) return xff.split(",").pop()!.trim();
  return "local";
}

export function creerApp(o: Options) {
  const app = new Hono();
  const S = new Service(o.db);
  const A = new Atelier(o.db);
  const limReponses = new LimiteDebit(REGLAGES_ANTITRICHE.reponsesParHeure, REGLAGES_ANTITRICHE.intervalleMinMs);
  const limSessions = new LimiteDebit(REGLAGES_ANTITRICHE.sessionsParHeure);

  const langue = (v: string | undefined, nom = "langue") => {
    if (!v || !LANGUE.test(v)) throw new ErreurApi(400, `${nom} invalide`);
    return v;
  };
  const apprenant = (c: Context) => S.apprenantDepuisSecret(c.req.header("x-elo-session"));
  const apprenantFacultatif = async (c: Context) => (c.req.header("x-elo-session") ? apprenant(c) : null);
  const limiter = (lim: LimiteDebit, cle: string) => {
    if (o.sansLimite) return;
    const attendre = lim.verifier(cle);
    if (attendre !== null) throw new ErreurApi(429, `trop de requêtes, réessayez dans ${Math.ceil(attendre / 1000)} s`);
  };
  const corps = async (c: Context): Promise<Record<string, unknown>> => {
    try {
      return ((await c.req.json()) ?? {}) as Record<string, unknown>;
    } catch {
      return {};
    }
  };

  app.onError((err, c) => {
    if (err instanceof ErreurApi) return c.json({ erreur: err.message }, err.statut);
    console.error(err);
    return c.json({ erreur: "erreur interne" }, 500);
  });

  app.get("/", (c) => c.text("API de l'exercice à trous (elo.leksis.eu)"));
  app.get("/sante", async (c) =>
    c.json({ statut: "ok", base: (await pingDb(o.db)) ? "connectée" : "injoignable", algorithme: VERSION_ALGORITHME, auth: o.auth.nom, date: new Date().toISOString() }),
  );
  app.get("/algorithme", (c) => c.json({ version: VERSION_ALGORITHME, reglages: REGLAGES, tirage: REGLAGES_TIRAGE, niveaux: NIVEAUX, antitriche: REGLAGES_ANTITRICHE }));

  // ---- sessions anonymes (palier 1) : toujours gardées côté serveur
  app.post("/sessions", async (c) => {
    limiter(limSessions, "ip:" + ipDe(c));
    return c.json(await S.creerSession(), 201);
  });
  app.get("/moi", async (c) => {
    const a = await apprenant(c);
    return c.json({ apprenant: a, niveaux: await S.tousNiveaux(a) });
  });
  app.post("/moi/reglages", async (c) => c.json(await S.majReglagesApprenant(await apprenant(c), await corps(c))));

  app.get("/langues", async (c) => c.json(await S.langues()));

  // ---- niveaux
  app.get("/niveau/:langue", async (c) => c.json((await S.niveau(await apprenant(c), langue(c.req.param("langue")))) ?? null));
  app.post("/niveau/:langue/choix", async (c) => {
    const b = await corps(c);
    const niv = b.niveau === null || b.niveau === undefined ? null : Number(b.niveau);
    return c.json(await S.choisirNiveau(await apprenant(c), langue(c.req.param("langue")), niv));
  });

  // ---- partie
  app.get("/exercice-suivant", async (c) => {
    const a = await apprenant(c);
    const ex = await S.exerciceSuivant(a, langue(c.req.query("langue")), langue(c.req.query("connue"), "connue"), c.req.query("condition"));
    return c.json(ex);
  });
  app.post("/reponse", async (c) => {
    const a = await apprenant(c);
    limiter(limReponses, a);
    const b = await corps(c);
    const essai = b.essai === 2 ? 2 : 1;
    return c.json(await S.repondre(a, String(b.emission ?? ""), String(b.saisie ?? ""), essai, b.aide ? String(b.aide) : null));
  });
  app.post("/second-essai", async (c) => {
    // pas de limite ici : le second essai suit une partie en attente émise par le serveur, une seule fois
    const a = await apprenant(c);
    const b = await corps(c);
    return c.json(await S.secondEssai(a, String(b.emission ?? ""), String(b.saisie ?? "")));
  });

  // ---- traductions
  app.get("/traduction", async (c) => c.json({ texte: await S.traductionTexte(await apprenant(c), c.req.query("emission") ?? "") }));
  app.post("/traduction", async (c) => {
    const a = await apprenantFacultatif(c);
    const id = await o.auth.identifier(c);
    const b = await corps(c);
    const exercice = String(b.exercice ?? "");
    const lg = langue(String(b.langue ?? ""));
    let valide = false;
    if (id) {
      const k = await A.contributeur(id.did);
      valide = !!k && (k.langues.includes("*") || k.langues.includes(lg));
    }
    if (!a && !valide) throw new ErreurApi(401, "session ou DID validé requis");
    if (a) limiter(limReponses, a);
    return c.json(await S.proposerTraduction(a, exercice, lg, String(b.texte ?? ""), !!b.apresEchec, id?.did ?? null, valide));
  });

  app.get("/notes/:exercice", async (c) => c.json(await S.notes(c.req.param("exercice"))));
  app.get("/manquantes", async (c) => c.json(await S.manquantes(await apprenant(c), langue(c.req.query("langue")), langue(c.req.query("connue"), "connue"))));
  app.get("/percentiles/:langue", async (c) => c.json(await S.percentiles(langue(c.req.param("langue")), await apprenantFacultatif(c))));
  app.post("/signalement", async (c) => {
    const a = await apprenant(c);
    const b = await corps(c);
    return c.json(await S.signaler(a, String(b.exercice ?? ""), String(b.type ?? "autre"), String(b.correction ?? ""), String(b.texte ?? "")));
  });

  // ---- palier 2 et 3
  app.get("/export", async (c) => c.json(await S.exporter(await apprenant(c))));
  app.post("/rattacher", async (c) => {
    const a = await apprenant(c);
    const id = await o.auth.identifier(c);
    if (!id) throw new ErreurApi(401, "connexion ATProto requise");
    return c.json(await S.rattacher(a, id.did));
  });

  // ---- atelier des locuteurs
  const acces = async (c: Context, lg: string) => A.acces(lg, (await o.auth.identifier(c))?.did ?? null, await apprenantFacultatif(c));
  app.get("/atelier/reglages", async (c) => c.json(await A.reglages()));
  app.post("/atelier/reglages", async (c) => {
    const id = await o.auth.identifier(c);
    const k = await A.contributeur(id?.did ?? null);
    if (!k || k.role !== "admin") throw new ErreurApi(403, "réglages réservés aux administrateurs");
    return c.json(await A.majReglages((await corps(c)) as never));
  });
  app.get("/atelier/:langue", async (c) => {
    const lg = langue(c.req.param("langue"));
    const q = c.req.query();
    const num = (v: string | undefined) => (v === undefined || v === "" ? undefined : Number(v));
    return c.json(await A.liste(lg, await acces(c, lg), {
      type: q.type, min: num(q.min), max: num(q.max), source: q.source, statut: q.statut, q: q.q, tri: q.tri, ordre: q.ordre, page: num(q.page), connue: q.connue,
    }));
  });
  app.get("/atelier/:langue/propositions", async (c) => {
    const lg = langue(c.req.param("langue"));
    await acces(c, lg);
    return c.json(await A.propositions(lg));
  });
  app.get("/atelier/historique/:exercice", async (c) => c.json(await A.historique(c.req.param("exercice"))));
  app.post("/atelier/correction", async (c) => {
    const b = await corps(c);
    const lg = langue(String(b.langue ?? ""));
    return c.json(await A.corriger(await acces(c, lg), String(b.exercice ?? ""), (b.changement ?? {}) as never));
  });
  app.post("/atelier/valider/:correction", async (c) => {
    const b = await corps(c);
    const lg = langue(String(b.langue ?? ""));
    return c.json(await A.valider(await acces(c, lg), c.req.param("correction")));
  });
  app.post("/atelier/exercice", async (c) => {
    const b = await corps(c);
    const lg = langue(String(b.langue ?? ""));
    return c.json(await A.creer(await acces(c, lg), { ...(b as object), langue: lg } as never), 201);
  });
  app.post("/atelier/note", async (c) => {
    const b = await corps(c);
    const lg = langue(String(b.langue ?? ""));
    return c.json(await A.ecrireNote(await acces(c, lg), { ...(b as object), langue: lg } as never), 201);
  });

  return app;
}
