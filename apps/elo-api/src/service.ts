/**
 * Logique du jeu côté serveur : sessions anonymes, niveaux, émission des exercices, barème, Glicko, journal des parties,
 * traductions (consensus), notes, percentiles, export. Reprend l'objet `api` simulé de la v9 du prototype hors ligne.
 */
import { createHash, randomBytes } from "node:crypto";
import { aql, type Database } from "arangojs";
import {
  jouer, rdApresAbsence, suivreEcart, REGLAGES, VERSION_ALGORITHME, departApprenant, NIVEAUX,
  comparer, graphemes, decidePremierEssai, decideSecondEssai, decideAbandon, choisir, norm, type Decision,
} from "@leksis/glicko";
import { poidsPartie } from "./antitriche.js";

export class ErreurApi extends Error {
  constructor(public statut: 400 | 401 | 403 | 404 | 409 | 429, message: string) {
    super(message);
  }
}

export interface Vue { i: string; t: string }

export interface Niveau {
  _key: string;
  apprenant: string;
  langue: string;
  x: number;
  rd: number;
  n: number;
  nulles: number;
  niveauChoisi: number | null;
  derniereActivite: string | null;
  ecartLisse: number;
  vues: Vue[];
  histo: number[];
  courbe: number[];
  serie: number;
  jours: string[];
  /** Partie en attente (barème v8) : l'apprenant a vu la traduction, le second essai n'est pas encore fait. */
  attente: { emission: string; exercice: string; date: string } | null;
  /** Dernière partie perdue « rendable » (points rendus si l'apprenant traduit ensuite la phrase). */
  rendable: { partie: string; exercice: string; ecartApprenant: number; baisseRd: number; ecartExercice: number; hausseRdExercice: number } | null;
  /** Les dernières parties comptées (r, E prédit), pour les garde-fous. */
  recentes: { r: number; e: number }[];
}

export interface Exercice {
  _key: string;
  type: "mot-seul" | "lettres" | "mot" | "passage";
  langue: string;
  phrase: string | null;
  avant: string;
  apres: string;
  mot: string;
  reponses: string[];
  indice: string;
  score: number;
  rd: number;
  n: number;
  pertinence: number;
  version: number;
  source: string;
  statut: string;
  stats?: { g: number; p: number; d: number };
  relu?: boolean;
  aRelire?: boolean;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const aujourdHui = () => new Date().toISOString().slice(0, 10);
const cleNiveau = (apprenant: string, langue: string) => `${apprenant}.${langue.replace(/[^A-Za-z0-9_-]/g, "_")}`;
const rond = (x: number, k = 1) => Math.round(x * k) / k;

export interface Details {
  issue: string;
  r: number | null;
  ePredit: number;
  eElo: number;
  apprenant: { avant: { x: number; rd: number }; apres: { x: number; rd: number }; kEffectif: number; ecart: number };
  exercice: { avant: { x: number; rd: number }; apres: { x: number; rd: number }; kEffectif: number; ecart: number };
  surprise: number;
  baisseRd: number;
  poids: number;
  version: string;
}

export class Service {
  private cacheLangues: { t: number; v: unknown } | null = null;
  constructor(private db: Database) {}

  // ---------------------------------------------------------------- sessions anonymes (palier 1)
  /** Crée une session anonyme. Le secret n'est rendu qu'une fois ; le serveur n'en garde que l'empreinte. */
  async creerSession(): Promise<{ apprenant: string; secret: string }> {
    const apprenant = "a" + randomBytes(9).toString("base64url");
    const secret = randomBytes(24).toString("base64url");
    await this.db.collection("apprenants").save({
      _key: apprenant, secretHash: sha256(secret), did: null, cree: new Date().toISOString(), reglages: {},
    });
    return { apprenant, secret };
  }

  async apprenantDepuisSecret(secret: string | undefined): Promise<string> {
    if (!secret) throw new ErreurApi(401, "session manquante (en-tête X-Elo-Session)");
    const c = await this.db.query(aql`FOR a IN apprenants FILTER a.secretHash == ${sha256(secret)} LIMIT 1 RETURN a._key`);
    const k = (await c.next()) as string | undefined;
    if (!k) throw new ErreurApi(401, "session inconnue");
    return k;
  }

  // ---------------------------------------------------------------- langues
  async langues(): Promise<unknown> {
    if (this.cacheLangues && Date.now() - this.cacheLangues.t < 600_000) return this.cacheLangues.v;
    const c = await this.db.query(aql`
      FOR e IN exercices FILTER e.statut == "actif"
      COLLECT langue = e.langue, type = e.type WITH COUNT INTO n
      RETURN { langue, type, n }`);
    const par: Record<string, Record<string, number>> = {};
    for (const r of (await c.all()) as { langue: string; type: string; n: number }[]) (par[r.langue] ??= {})[r.type] = r.n;
    const v = { apprises: Object.entries(par).map(([code, types]) => ({ code, types })).sort((a, b) => a.code.localeCompare(b.code)) };
    this.cacheLangues = { t: Date.now(), v };
    return v;
  }

  // ---------------------------------------------------------------- niveaux
  async niveau(apprenant: string, langue: string): Promise<Niveau | null> {
    const n = (await this.db.collection("niveaux").document(cleNiveau(apprenant, langue), { graceful: true })) as Niveau | null;
    return n;
  }

  async tousNiveaux(apprenant: string): Promise<Niveau[]> {
    return (await (await this.db.query(aql`FOR n IN niveaux FILTER n.apprenant == ${apprenant} RETURN n`)).all()) as Niveau[];
  }

  /** Choisit un niveau (0 à 4) ou aucun (null). Garde l'historique ; repart avec le RD du niveau choisi. */
  async choisirNiveau(apprenant: string, langue: string, niveauChoisi: number | null): Promise<Niveau> {
    if (niveauChoisi !== null && !(Number.isInteger(niveauChoisi) && niveauChoisi >= 0 && niveauChoisi < NIVEAUX.length))
      throw new ErreurApi(400, "niveau invalide");
    const d = departApprenant(niveauChoisi);
    const ancien = await this.niveau(apprenant, langue);
    const n: Niveau = ancien
      ? { ...ancien, x: d.x, rd: Math.max(ancien.rd, d.rd), niveauChoisi, courbe: [...ancien.courbe, d.x].slice(-200), ecartLisse: 0 }
      : {
          _key: cleNiveau(apprenant, langue), apprenant, langue, x: d.x, rd: d.rd, n: 0, nulles: 0, niveauChoisi,
          derniereActivite: null, ecartLisse: 0, vues: [], histo: [], courbe: [d.x], serie: 0, jours: [], attente: null,
          rendable: null, recentes: [],
        };
    await this.db.collection("niveaux").save(n, { overwriteMode: "replace" });
    return n;
  }

  private async niveauOuCree(apprenant: string, langue: string): Promise<Niveau> {
    return (await this.niveau(apprenant, langue)) ?? (await this.choisirNiveau(apprenant, langue, null));
  }

  // ---------------------------------------------------------------- traductions
  /** Traduction utilisable d'un exercice dans la langue connue : corpus, alignement FLORES, validée, ou consensus à 3. */
  private cacheReglages: { t: number; motSeul: boolean } | null = null;
  /** Réglage provisoire (question 1 du §10) : montrer la traduction d'un mot seul quand elle existe. */
  private async traductionMotSeul(): Promise<boolean> {
    if (this.cacheReglages && Date.now() - this.cacheReglages.t < 60_000) return this.cacheReglages.motSeul;
    const r = (await this.db.collection("reglages").document("atelier", { graceful: true })) as { traductionMotSeul?: boolean } | null;
    this.cacheReglages = { t: Date.now(), motSeul: r?.traductionMotSeul !== false };
    return this.cacheReglages.motSeul;
  }

  async traduction(exercice: Exercice, connue: string): Promise<{ texte: string; statut: string; par?: string } | null> {
    if (!connue || connue === exercice.langue) return null;
    if (exercice.type === "mot-seul" && !(await this.traductionMotSeul())) return null;
    const c = await this.db.query(aql`
      LET ex = ${exercice}
      LET directe = FIRST(
        FOR t IN traductions
          FILTER (ex.phrase != null AND t.phrase == ex.phrase) OR t.exercice == ex._key
          FILTER t.langue == ${connue} AND t.statut IN ["source", "validee"]
          SORT t.statut == "validee" DESC
          RETURN { texte: t.texte, statut: t.statut, par: t.par })
      LET ph = ex.phrase == null ? null : DOCUMENT("phrases", ex.phrase)
      LET alignee = ph == null || ph.alignement == null ? null : FIRST(
        FOR p IN phrases FILTER p.alignement == ph.alignement AND p.langue == ${connue}
          RETURN { texte: p.texte, statut: "source", par: p.source })
      LET consensus = FIRST(
        FOR t IN traductions
          FILTER (ex.phrase != null AND t.phrase == ex.phrase) OR (ex.phrase == null AND t.exercice == ex._key)
          FILTER t.langue == ${connue} AND t.statut == "proposee"
          COLLECT cle = t.cle INTO g
          LET auteurs = LENGTH(UNIQUE(g[*].t.auteur))
          FILTER auteurs >= 3 SORT auteurs DESC
          RETURN { texte: FIRST(g[*].t.texte), statut: "consensus", par: "apprenants" })
      RETURN directe || alignee || consensus`);
    return ((await c.next()) as { texte: string; statut: string; par?: string } | null) ?? null;
  }

  // ---------------------------------------------------------------- tirage et émission
  private async candidats(langue: string, ideal: number, debutant: boolean) {
    const c = await this.db.query(aql`
      LET proches = (FOR e IN exercices FILTER e.langue == ${langue} AND e.statut == "actif"
          AND e.score >= ${ideal - 350} AND e.score <= ${ideal + 350}
          SORT RAND() LIMIT 300 RETURN { id: e._key, type: e.type, score: e.score, rd: e.rd })
      LET lettres = ${debutant} ? (FOR e IN exercices FILTER e.langue == ${langue} AND e.statut == "actif"
          AND e.type IN ["lettres", "mot-seul"] SORT ABS(e.score - ${ideal}) LIMIT 120 RETURN { id: e._key, type: e.type, score: e.score, rd: e.rd }) : []
      LET secours = LENGTH(proches) >= 30 ? [] : (FOR e IN exercices FILTER e.langue == ${langue} AND e.statut == "actif"
          SORT ABS(e.score - ${ideal}) LIMIT 200 RETURN { id: e._key, type: e.type, score: e.score, rd: e.rd })
      RETURN UNION_DISTINCT(proches, lettres, secours)`);
    return ((await c.next()) as { id: string; type: string; score: number; rd: number }[]) ?? [];
  }

  /** Règle la partie en attente laissée sans second essai : elle est perdue (barème v8). */
  private async reglerAttente(n: Niveau): Promise<void> {
    if (!n.attente) return;
    const { emission, exercice } = n.attente;
    n.attente = null;
    const ex = (await this.db.collection("exercices").document(exercice, { graceful: true })) as Exercice | null;
    if (ex) await this.compter(n, ex, decideAbandon(), { emission, essai: "abandon", saisie: "", aide: null, dureeMs: 0 });
    await this.db.collection("emissions").update(emission, { etat: "close" }).catch(() => undefined);
  }

  private async emission(cle: string): Promise<{ _key: string; apprenant: string; exercice: string; langue: string; connue: string; date: string; etat: string; aide: string | null }> {
    const e = await this.db.collection("emissions").document(cle, { graceful: true });
    if (!e) throw new ErreurApi(404, "exercice non émis par le serveur, ou expiré");
    return e as never;
  }

  async exerciceSuivant(apprenant: string, langue: string, connue: string, condition?: string) {
    const n = await this.niveauOuCree(apprenant, langue);
    // absence : le RD remonte
    if (n.derniereActivite) {
      const jours = (Date.now() - Date.parse(n.derniereActivite)) / 86_400_000;
      n.rd = rdApresAbsence(n.rd, jours);
    }
    await this.reglerAttente(n);
    const debutant = n.x < 1000;
    const cands = await this.candidats(langue, n.x - 191, debutant);
    const types = new Map(cands.map((c) => [c.id, c.type]));
    for (const v of n.vues) types.set(v.i, v.t);
    const choisi = choisir({ x: n.x, rd: n.rd, vues: n.vues.map((v) => v.i) }, cands, (id) => types.get(id));
    await this.db.collection("niveaux").update(n._key, { rd: n.rd, attente: null });
    if (!choisi) return null;
    const ex = (await this.db.collection("exercices").document(choisi.id)) as Exercice;
    const emissionKey = randomBytes(12).toString("base64url");
    await this.db.collection("emissions").save({
      _key: emissionKey, apprenant, langue, connue, exercice: ex._key, versionExercice: ex.version, date: new Date().toISOString(),
      expire: Math.floor(Date.now() / 1000) + 86_400, etat: "emise", aide: null, condition: condition ?? null,
    });
    const tr = await this.traduction(ex, connue);
    const src = (await this.db.collection("sources").document(ex.source, { graceful: true })) as { nom: string; licence: string } | null;
    const ph = ex.phrase ? ((await this.db.collection("phrases").document(ex.phrase, { graceful: true })) as { passage?: string } | null) : null;
    const lettres = ex.type === "lettres" || ex.type === "mot-seul";
    const g = graphemes(ex.reponses[0] ?? "");
    const notes = await this.notesPour(ex);
    return {
      emission: emissionKey,
      id: ex._key,
      langue: ex.langue,
      type: ex.type,
      avant: ex.avant,
      apres: ex.apres,
      indice: lettres ? "" : ex.indice,
      reste: lettres ? g.length : Math.max(0, g.length - 1),
      long: ex.type === "passage",
      aRelire: !!ex.aRelire || ex.source === "corpus-v9",
      source: src ? { nom: src.nom, licence: src.licence, lien: ph?.passage && /^https:\/\//.test(ph.passage) ? ph.passage : "" } : null,
      aTraduction: !!tr,
      aNotes: notes > 0,
      score: { x: rond(ex.score), rd: rond(ex.rd), n: ex.n },
      apprenant: { x: rond(n.x), rd: rond(n.rd), n: n.n },
    };
  }

  // ---------------------------------------------------------------- partie comptée
  private async compter(
    n: Niveau,
    ex: Exercice,
    dec: Decision,
    ctx: { emission: string; essai: number | string; saisie: string; aide: string | null; dureeMs: number },
  ): Promise<{ details: Details | null; partie: string }> {
    const date = new Date().toISOString();
    const base = {
      apprenant: n.apprenant, langue: n.langue, exercice: ex._key, versionExercice: ex.version, emission: ctx.emission, date,
      essai: ctx.essai, saisie: String(ctx.saisie).slice(0, 200), aide: ctx.aide, dureeMs: ctx.dureeMs, versionAlgorithme: VERSION_ALGORITHME,
    };
    const pertinence = "pertinence" in dec ? dec.pertinence : 0;
    if (dec.action === "nulle") {
      const meta = await this.db.collection("parties").save({ ...base, evenement: "nulle", r: null, pertinence });
      await this.db.query(aql`UPDATE ${ex._key} WITH { pertinence: ${ex.pertinence + pertinence}, stats: MERGE(${ex.stats ?? { g: 0, p: 0, d: 0 }}, { nulles: ${(ex.stats as { nulles?: number } | undefined)?.nulles ?? 0} + 1 }) } IN exercices`);
      n.nulles++;
      n.derniereActivite = date;
      await this.db.collection("niveaux").update(n._key, { nulles: n.nulles, derniereActivite: date, attente: null });
      return { details: null, partie: meta._key };
    }
    if (dec.action !== "compter" && dec.action !== "perdu-attente") throw new Error("décision non comptable : " + dec.action);
    const r = dec.r;
    const p = jouer({ x: n.x, rd: n.rd }, { x: ex.score, rd: ex.rd }, r);
    const { poids, raisons } = poidsPartie({ dureeMs: ctx.dureeMs, type: ex.type, historique: n.recentes });
    const exApres = {
      x: ex.score + poids * p.exercice.ecart,
      rd: ex.rd - poids * (ex.rd - p.exercice.apres.rd),
    };
    // remontée du RD si les résultats s'écartent nettement de la prédiction
    const suivi = suivreEcart(n.ecartLisse, r, p.ePredit, p.apprenant.apres.rd, n.n + 1);
    const details: Details = {
      issue: r === 1 ? "gagne" : r === 0.5 ? "demi" : dec.action === "perdu-attente" ? "perdu-attente" : "perdu",
      r, ePredit: p.ePredit, eElo: p.eElo,
      apprenant: { avant: p.apprenant.avant, apres: { x: p.apprenant.apres.x, rd: suivi.rd }, kEffectif: p.apprenant.kEffectif, ecart: p.apprenant.ecart },
      exercice: { avant: p.exercice.avant, apres: exApres, kEffectif: p.exercice.kEffectif * poids, ecart: poids * p.exercice.ecart },
      surprise: p.surprise, baisseRd: p.apprenant.avant.rd - suivi.rd, poids, version: VERSION_ALGORITHME,
    };
    const trx = await this.db.beginTransaction({ write: ["parties", "niveaux", "exercices"] });
    try {
      const meta = await trx.step(() =>
        this.db.collection("parties").save({
          ...base, evenement: details.issue, r, pertinence, ePredit: p.ePredit, eElo: p.eElo,
          apprenantAvant: details.apprenant.avant, apprenantApres: details.apprenant.apres,
          exerciceAvant: details.exercice.avant, exerciceApres: details.exercice.apres,
          kApprenant: details.apprenant.kEffectif, kExercice: details.exercice.kEffectif,
          ecartApprenant: details.apprenant.ecart, ecartExercice: details.exercice.ecart,
          surprise: p.surprise, baisseRd: details.baisseRd, poids, raisonsPoids: raisons, rdRemonte: suivi.remonte,
        }),
      );
      const j = aujourdHui();
      n.x = details.apprenant.apres.x;
      n.rd = suivi.rd;
      n.ecartLisse = suivi.ecartLisse;
      n.n++;
      n.histo = [...n.histo, r].slice(-20);
      n.courbe = [...n.courbe, rond(n.x)].slice(-200);
      n.serie = r === 1 ? n.serie + 1 : r > 0 ? n.serie : 0;
      if (!n.jours.includes(j)) n.jours = [...n.jours, j];
      n.derniereActivite = base.date;
      n.recentes = [...n.recentes, { r, e: p.ePredit }].slice(-40);
      n.attente = null;
      n.rendable =
        dec.action === "compter" && dec.rendable
          ? { partie: meta._key, exercice: ex._key, ecartApprenant: details.apprenant.ecart, baisseRd: details.baisseRd, ecartExercice: details.exercice.ecart, hausseRdExercice: ex.rd - exApres.rd }
          : null;
      await trx.step(() => this.db.collection("niveaux").replace(n._key, n));
      const st = ex.stats ?? { g: 0, p: 0, d: 0 };
      await trx.step(() =>
        this.db.collection("exercices").update(ex._key, {
          score: exApres.x, rd: exApres.rd, n: ex.n + 1, pertinence: ex.pertinence + pertinence,
          stats: { ...st, g: st.g + (r === 1 ? 1 : 0), d: st.d + (r === 0.5 ? 1 : 0), p: st.p + (r === 0 ? 1 : 0) },
        }),
      );
      await trx.commit();
      return { details, partie: meta._key };
    } catch (e) {
      await trx.abort();
      throw e;
    }
  }

  // ---------------------------------------------------------------- réponses
  async repondre(apprenant: string, emissionKey: string, saisie: string, essai: 1 | 2, aide: string | null) {
    const em = await this.emission(emissionKey);
    if (em.apprenant !== apprenant) throw new ErreurApi(403, "cet exercice a été émis pour un autre apprenant");
    if (!(em.etat === "emise" || (em.etat === "presque" && essai === 2))) throw new ErreurApi(409, `réponse déjà enregistrée (${em.etat})`);
    const ex = (await this.db.collection("exercices").document(em.exercice)) as Exercice;
    const n = await this.niveauOuCree(apprenant, em.langue);
    const lettres = ex.type === "lettres" || ex.type === "mot-seul";
    const cmp = comparer(saisie, ex.reponses, ex.langue, lettres);
    const tr = await this.traduction(ex, em.connue);
    const dec = decidePremierEssai({ juste: cmp.juste, presque: cmp.presque, essai, aide: !!aide, traductionExiste: !!tr });
    const dureeMs = Date.now() - Date.parse(em.date);
    const mot = ex.reponses[0] ?? "";
    if (dec.action !== "presque") n.vues = [...n.vues, { i: ex._key, t: ex.type }].slice(-160);
    await this.db.collection("niveaux").update(n._key, { vues: n.vues });
    if (dec.action === "presque") {
      await this.db.collection("emissions").update(em._key, { etat: "presque" });
      return { presque: true, mot };
    }
    if (dec.action === "attente") {
      await this.db.collection("emissions").update(em._key, { etat: "attente", aide });
      await this.db.collection("niveaux").update(n._key, { attente: { emission: em._key, exercice: ex._key, date: new Date().toISOString() } });
      return { juste: false, r: null, enAttente: true, mot, elo: rond(n.x), delta: 0, traduction: tr?.texte ?? null };
    }
    const avant = n.x;
    const { details } = await this.compter(n, ex, dec, { emission: em._key, essai, saisie, aide, dureeMs });
    await this.db.collection("emissions").update(em._key, { etat: "close" });
    return {
      juste: cmp.juste, r: dec.action === "compter" ? dec.r : 0, mot, elo: rond(n.x), delta: rond(n.x - avant),
      rendable: dec.action === "compter" && dec.rendable, details,
    };
  }

  async secondEssai(apprenant: string, emissionKey: string, saisie: string) {
    const em = await this.emission(emissionKey);
    if (em.apprenant !== apprenant) throw new ErreurApi(403, "cet exercice a été émis pour un autre apprenant");
    if (em.etat !== "attente") throw new ErreurApi(409, "pas de partie en attente pour cet exercice");
    const ex = (await this.db.collection("exercices").document(em.exercice)) as Exercice;
    const n = await this.niveauOuCree(apprenant, em.langue);
    const lettres = ex.type === "lettres" || ex.type === "mot-seul";
    const c = comparer(saisie, ex.reponses, ex.langue, lettres);
    const trouve = c.juste || (c.presque && !lettres); // une coquille près, le mot est trouvé
    const avant = n.x;
    const { details } = await this.compter(n, ex, decideSecondEssai(trouve), { emission: em._key, essai: "traduction", saisie, aide: em.aide, dureeMs: Date.now() - Date.parse(em.date) });
    await this.db.collection("emissions").update(em._key, { etat: "close" });
    return { juste: trouve, elo: rond(n.x), delta: rond(n.x - avant), sansPerte: trouve, details };
  }

  async traductionTexte(apprenant: string, emissionKey: string): Promise<string | null> {
    const em = await this.emission(emissionKey);
    if (em.apprenant !== apprenant) throw new ErreurApi(403, "cet exercice a été émis pour un autre apprenant");
    const ex = (await this.db.collection("exercices").document(em.exercice)) as Exercice;
    return (await this.traduction(ex, em.connue))?.texte ?? null;
  }

  /**
   * Proposition de traduction par un apprenant (palier 1 ou 2) : elle attend trois propositions identiques et indépendantes.
   * Après un échec sans traduction, elle rend les points (barème v8) ; dans tous les cas après un échec, pertinence −1.
   * `valide` : l'auteur est un DID validé (§11) → écrite directement comme traduction validée.
   */
  async proposerTraduction(apprenant: string | null, exerciceKey: string, langue: string, texte: string, apresEchec: boolean, did: string | null, valide: boolean) {
    texte = String(texte).trim().slice(0, 2000);
    if (!texte) throw new ErreurApi(400, "traduction vide");
    const ex = (await this.db.collection("exercices").document(exerciceKey, { graceful: true })) as Exercice | null;
    if (!ex) throw new ErreurApi(404, "exercice inconnu");
    await this.db.collection("traductions").save({
      phrase: ex.phrase, exercice: ex.phrase ? null : ex._key, langue, texte, cle: norm(texte, langue).replace(/[\s.,!?;:…«»"“”„()\-–—]+/gu, " ").trim(),
      par: valide ? "locuteur" : "apprenant", auteur: did ?? apprenant, did, statut: valide ? "validee" : "proposee", apresEchec, date: new Date().toISOString(),
    });
    let rendu = 0;
    let elo: number | null = null;
    if (apresEchec && apprenant) {
      await this.db.query(aql`UPDATE ${ex._key} WITH { pertinence: DOCUMENT("exercices", ${ex._key}).pertinence - 1 } IN exercices`);
      const n = await this.niveau(apprenant, ex.langue);
      const rd = n?.rendable;
      if (n && rd && rd.exercice === ex._key) {
        // points rendus : on annule la partie perdue (écarts retirés, RD rendus), sans effacer le journal
        const exNow = (await this.db.collection("exercices").document(ex._key)) as Exercice;
        n.x -= rd.ecartApprenant;
        n.rd = Math.min(REGLAGES.rdMax, n.rd + rd.baisseRd);
        n.n = Math.max(0, n.n - 1);
        n.nulles++;
        n.histo = n.histo.slice(0, -1);
        n.courbe = [...n.courbe, rond(n.x)].slice(-200);
        n.recentes = n.recentes.slice(0, -1);
        n.rendable = null;
        const st = exNow.stats ?? { g: 0, p: 0, d: 0 };
        await this.db.collection("niveaux").replace(n._key, n);
        await this.db.collection("exercices").update(ex._key, {
          score: exNow.score - rd.ecartExercice, rd: Math.min(REGLAGES.rdMax, exNow.rd + rd.hausseRdExercice), n: Math.max(0, exNow.n - 1),
          stats: { ...st, p: Math.max(0, st.p - 1) },
        });
        await this.db.collection("parties").save({
          apprenant, langue: ex.langue, exercice: ex._key, date: new Date().toISOString(), evenement: "rendue", annule: rd.partie,
          ecartApprenant: -rd.ecartApprenant, ecartExercice: -rd.ecartExercice, versionAlgorithme: VERSION_ALGORITHME,
        });
        rendu = rond(-rd.ecartApprenant);
        elo = rond(n.x);
      }
    }
    return { ok: true, rendu, elo, statut: valide ? "validee" : "proposee" };
  }

  // ---------------------------------------------------------------- notes, manquantes, percentiles, signalements
  private async notesDe(ex: Exercice, limite: number): Promise<Record<string, unknown>[]> {
    const mots = [ex.mot, ex.reponses[0]].filter(Boolean).map((m) => String(m).toLowerCase());
    const c = await this.db.query(aql`
      FOR nt IN notes FILTER nt.langue == ${ex.langue}
        AND (LENGTH(INTERSECTION(nt.formes[* RETURN LOWER(CURRENT)], ${mots})) > 0 OR LOWER(nt.lemme) IN ${mots})
      LIMIT ${limite} RETURN UNSET(nt, "_id", "_rev")`);
    return (await c.all()) as Record<string, unknown>[];
  }

  async notesPour(ex: Exercice): Promise<number> {
    return (await this.notesDe(ex, 3)).length;
  }

  async notes(exerciceKey: string): Promise<Record<string, unknown>[]> {
    const ex = (await this.db.collection("exercices").document(exerciceKey, { graceful: true })) as Exercice | null;
    if (!ex) throw new ErreurApi(404, "exercice inconnu");
    return this.notesDe(ex, 3);
  }

  async manquantes(apprenant: string, langue: string, connue: string) {
    const n = await this.niveau(apprenant, langue);
    if (!n) return [];
    const ids = [...new Set(n.vues.map((v) => v.i).reverse())].slice(0, 60);
    const out = [];
    for (const id of ids) {
      const ex = (await this.db.collection("exercices").document(id, { graceful: true })) as Exercice | null;
      if (!ex || !ex.phrase || (await this.traduction(ex, connue))) continue;
      const c = await this.db.query(aql`
        LET g = (FOR t IN traductions FILTER t.phrase == ${ex.phrase} AND t.langue == ${connue} AND t.statut == "proposee"
          COLLECT cle = t.cle INTO x RETURN LENGTH(UNIQUE(x[*].t.auteur)))
        LET mien = LAST(FOR t IN traductions FILTER t.phrase == ${ex.phrase} AND t.langue == ${connue} AND t.auteur == ${apprenant} RETURN t.texte)
        RETURN { votes: MAX(APPEND(g, [0])), mien }`);
      const r = (await c.next()) as { votes: number; mien: string | null };
      out.push({ id: ex._key, langue: ex.langue, texte: ex.avant + (ex.reponses[0] ?? "") + ex.apres, votes: r.votes, seuil: 3, mien: r.mien ?? "" });
      if (out.length >= 20) break;
    }
    return out;
  }

  async percentiles(langue: string, apprenant: string | null) {
    const c = await this.db.query(aql`
      LET xs = (FOR n IN niveaux FILTER n.langue == ${langue} AND n.n >= 10 SORT n.x RETURN n.x)
      RETURN { n: LENGTH(xs), xs }`);
    const r = (await c.next()) as { n: number; xs: number[] };
    const pct = (p: number) => (r.n ? r.xs[Math.min(r.n - 1, Math.floor((p / 100) * r.n))] : null);
    let rang: number | null = null;
    if (apprenant) {
      const moi = await this.niveau(apprenant, langue);
      if (moi && r.n) rang = Math.round((100 * r.xs.filter((x) => x < moi.x).length) / r.n);
    }
    return { langue, apprenants: r.n, p10: pct(10), p25: pct(25), p50: pct(50), p75: pct(75), p90: pct(90), percentile: rang };
  }

  async signaler(apprenant: string, exercice: string, type: string, correction: string, texte: string) {
    await this.db.collection("signalements").save({
      apprenant, exercice, type: String(type).slice(0, 40), correction: String(correction ?? "").slice(0, 1000),
      texte: String(texte ?? "").slice(0, 2000), date: new Date().toISOString(), statut: "ouvert",
    });
    return { ok: true };
  }

  // ---------------------------------------------------------------- palier 2 et 3
  async exporter(apprenant: string) {
    const a = await this.db.collection("apprenants").document(apprenant);
    delete (a as Record<string, unknown>).secretHash;
    const parties = await (await this.db.query(aql`FOR p IN parties FILTER p.apprenant == ${apprenant} SORT p.date RETURN UNSET(p, "_id", "_rev")`)).all();
    const traductions = await (await this.db.query(aql`FOR t IN traductions FILTER t.auteur == ${apprenant} RETURN UNSET(t, "_id", "_rev")`)).all();
    return { version: 1, exporte: new Date().toISOString(), apprenant: a, niveaux: await this.tousNiveaux(apprenant), parties, traductions };
  }

  async rattacher(apprenant: string, did: string) {
    await this.db.collection("apprenants").update(apprenant, { did, rattache: new Date().toISOString() });
    return { ok: true, did };
  }

  async majReglagesApprenant(apprenant: string, reglages: Record<string, unknown>) {
    const propres = Object.fromEntries(Object.entries(reglages ?? {}).filter(([k]) => /^[a-zA-Z]{1,30}$/.test(k)).slice(0, 20));
    await this.db.collection("apprenants").update(apprenant, { reglages: propres }, { mergeObjects: true });
    return { ok: true };
  }
}

export { cleNiveau };
