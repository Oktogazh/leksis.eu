/**
 * Atelier des locuteurs.
 *
 * - Vue : tous les exercices d'une langue, filtrables et triables (type, difficulté, RD, pertinence, source, statut,
 *   signalements, taux de réussite), avec la phrase complète et la traduction.
 * - Accès :
 *     · DID validé (liste tenue par Alan, collection `contributeurs`) : toute la langue, écriture directe (§11) ;
 *     · accès automatique (apprenant anonyme) : les exercices dont le score est sous le sien d'au moins `ecartAccesAuto`
 *       (400 par défaut, réglable) ; ses corrections attendent un second relecteur si `secondRelecteur` est vrai.
 * - Versions, sur le modèle de Leksis : une correction mineure hors du trou garde score et RD ; un changement du trou
 *   ou de la réponse crée un nouvel exercice (arête `remplace`), qui part du score de l'ancien avec un RD remonté ;
 *   l'ancienne version est archivée, jamais effacée.
 * Les seuils ne sont pas définitifs : ils vivent dans la collection `reglages` (document « atelier »).
 */
import { aql, type Database } from "arangojs";
import { departMotSeul, departPhrase, graphemes } from "@leksis/glicko";
import { REGLAGES_ATELIER_DEFAUT } from "./schema.js";
import { ErreurApi, type Exercice } from "./service.js";

export type ReglagesAtelier = typeof REGLAGES_ATELIER_DEFAUT;

export interface Acces {
  mode: "locuteur" | "admin" | "auto";
  did: string | null;
  apprenant: string | null;
  /** Score maximal des exercices visibles (accès automatique) ; null = toute la langue. */
  plafond: number | null;
  directe: boolean;
}

const TRI: Record<string, string> = { score: "e.score", rd: "e.rd", pertinence: "e.pertinence", n: "e.n", signalements: "sig", reussite: "taux" };

export class Atelier {
  constructor(private db: Database) {}

  async reglages(): Promise<ReglagesAtelier> {
    const r = await this.db.collection("reglages").document("atelier", { graceful: true });
    return { ...REGLAGES_ATELIER_DEFAUT, ...(r ?? {}) } as ReglagesAtelier;
  }

  async majReglages(maj: Partial<ReglagesAtelier>): Promise<ReglagesAtelier> {
    const propre: Record<string, unknown> = {};
    if (typeof maj.ecartAccesAuto === "number" && maj.ecartAccesAuto >= 0 && maj.ecartAccesAuto <= 2000) propre.ecartAccesAuto = maj.ecartAccesAuto;
    if (typeof maj.secondRelecteur === "boolean") propre.secondRelecteur = maj.secondRelecteur;
    if (typeof maj.rdNouvelleVersion === "number" && maj.rdNouvelleVersion >= 40 && maj.rdNouvelleVersion <= 350) propre.rdNouvelleVersion = maj.rdNouvelleVersion;
    if (typeof maj.traductionMotSeul === "boolean") propre.traductionMotSeul = maj.traductionMotSeul;
    await this.db.collection("reglages").update("atelier", propre);
    return this.reglages();
  }

  async contributeur(did: string | null): Promise<{ role: string; langues: string[] } | null> {
    if (!did) return null;
    const c = await this.db.query(aql`FOR k IN contributeurs FILTER k.did == ${did} LIMIT 1 RETURN k`);
    return ((await c.next()) as { role: string; langues: string[] } | undefined) ?? null;
  }

  /** Droits sur une langue : DID validé (directs), sinon accès automatique par le niveau, sinon refus. */
  async acces(langue: string, did: string | null, apprenant: string | null): Promise<Acces> {
    const k = await this.contributeur(did);
    if (k && (k.langues.includes("*") || k.langues.includes(langue)))
      return { mode: k.role === "admin" ? "admin" : "locuteur", did, apprenant, plafond: null, directe: true };
    if (apprenant) {
      const R = await this.reglages();
      const c = await this.db.query(aql`FOR n IN niveaux FILTER n.apprenant == ${apprenant} AND n.langue == ${langue} RETURN n`);
      const n = (await c.next()) as { x: number; n: number } | undefined;
      if (n && n.n >= 1) return { mode: "auto", did, apprenant, plafond: n.x - R.ecartAccesAuto, directe: !R.secondRelecteur };
    }
    throw new ErreurApi(403, "accès à l'atelier : DID validé, ou niveau suffisant dans cette langue");
  }

  async liste(langue: string, acces: Acces, f: { type?: string; min?: number; max?: number; source?: string; statut?: string; q?: string; tri?: string; ordre?: string; page?: number; connue?: string }) {
    const tri = TRI[f.tri ?? "score"] ?? "e.score";
    const ordre = f.ordre === "desc" ? "DESC" : "ASC";
    const page = Math.max(0, Math.floor(f.page ?? 0));
    const max = acces.plafond === null ? (f.max ?? 99999) : Math.min(f.max ?? 99999, acces.plafond);
    const q = (f.q ?? "").trim().toLowerCase();
    const query = `
      FOR e IN exercices
        FILTER e.langue == @langue AND e.score >= @min AND e.score <= @max
        FILTER @type == "" OR e.type == @type
        FILTER @source == "" OR e.source == @source
        FILTER @statut == "" ? e.statut != "archive" : e.statut == @statut
        LET ph = e.phrase == null ? null : DOCUMENT("phrases", e.phrase)
        FILTER @q == "" OR CONTAINS(LOWER(e.mot), @q) OR (ph != null AND CONTAINS(LOWER(ph.texte), @q))
        LET sig = LENGTH(FOR s IN signalements FILTER s.exercice == e._key AND s.statut == "ouvert" RETURN 1)
        LET st = e.stats || { g: 0, p: 0, d: 0 }
        LET tot = st.g + st.p + st.d
        LET taux = tot == 0 ? null : (st.g + 0.5 * st.d) / tot
        SORT ${tri} ${ordre}, e._key
        LIMIT @debut, 50
        LET trad = @connue == "" ? null : FIRST(
          FOR t IN traductions FILTER ((e.phrase != null AND t.phrase == e.phrase) OR t.exercice == e._key) AND t.langue == @connue AND t.statut IN ["source", "validee"] RETURN t.texte)
        LET alig = trad != null || @connue == "" || ph == null || ph.alignement == null ? null : FIRST(
          FOR p IN phrases FILTER p.alignement == ph.alignement AND p.langue == @connue RETURN p.texte)
        RETURN { id: e._key, type: e.type, avant: e.avant, mot: e.mot, reponses: e.reponses, apres: e.apres, phrase: ph.texte,
                 score: e.score, rd: e.rd, n: e.n, pertinence: e.pertinence, source: e.source, statut: e.statut, version: e.version,
                 signalements: sig, reussite: taux, traduction: trad || alig, aRelire: e.aRelire == true, etiquettes: e.etiquettes }`;
    const c = await this.db.query(query, {
      langue, min: f.min ?? -99999, max, type: f.type ?? "", source: f.source ?? "", statut: f.statut ?? "", q, debut: page * 50, connue: f.connue ?? "",
    });
    return { langue, acces: { mode: acces.mode, plafond: acces.plafond, directe: acces.directe }, page, exercices: await c.all() };
  }

  /**
   * Correction d'un exercice. Champs :
   *  - avant / apres : orthographe hors du trou (mineure : score et RD gardés) ;
   *  - reponsesAjoutees : variantes acceptées (mineure) ;
   *  - trou : { avant, mot, apres } : déplacer le trou ou changer la réponse (nouvelle version) ;
   *  - etiquettes : étiquettes de rédaction (jamais utilisées pour noter) ;
   *  - signalement : phrase fausse (l'exercice passe en statut « signale »).
   */
  async corriger(acces: Acces, exerciceKey: string, c: { avant?: string; apres?: string; reponsesAjoutees?: string[]; trou?: { avant: string; mot: string; apres: string }; etiquettes?: string[]; signalement?: string; commentaire?: string }) {
    const ex = (await this.db.collection("exercices").document(exerciceKey, { graceful: true })) as Exercice | null;
    if (!ex) throw new ErreurApi(404, "exercice inconnu");
    if (acces.plafond !== null && ex.score > acces.plafond) throw new ErreurApi(403, "exercice au-dessus de votre accès automatique");
    const majeure = !!c.trou;
    const doc = {
      exercice: ex._key, langue: ex.langue, auteur: acces.did ?? acces.apprenant, did: acces.did, mode: acces.mode, date: new Date().toISOString(),
      nature: majeure ? "majeure" : c.signalement ? "signalement" : "mineure", changement: c, avant: { avant: ex.avant, apres: ex.apres, reponses: ex.reponses, version: ex.version },
      statut: acces.directe ? "appliquee" : "proposee", relecteurs: [] as string[],
    };
    const meta = await this.db.collection("corrections").save(doc);
    if (!acces.directe) return { ok: true, correction: meta._key, statut: "proposee" };
    const res = await this.appliquer(meta._key);
    return { ok: true, correction: meta._key, statut: "appliquee", ...res };
  }

  /** Second relecteur : valide une correction proposée par un accès automatique. */
  async valider(acces: Acces, correctionKey: string) {
    const c = (await this.db.collection("corrections").document(correctionKey, { graceful: true })) as { statut: string; auteur: string; langue: string; relecteurs: string[] } | null;
    if (!c) throw new ErreurApi(404, "correction inconnue");
    if (c.statut !== "proposee") throw new ErreurApi(409, "correction déjà traitée");
    const moi = acces.did ?? acces.apprenant;
    if (moi === c.auteur) throw new ErreurApi(403, "le second relecteur doit être une autre personne");
    await this.db.collection("corrections").update(correctionKey, { relecteurs: [...c.relecteurs, moi] });
    return { ok: true, ...(await this.appliquer(correctionKey)) };
  }

  private async appliquer(correctionKey: string) {
    const corr = (await this.db.collection("corrections").document(correctionKey)) as { exercice: string; changement: Parameters<Atelier["corriger"]>[2]; auteur: string };
    const ex = (await this.db.collection("exercices").document(corr.exercice)) as Exercice & { etiquettes?: string[] };
    const ch = corr.changement;
    const R = await this.reglages();
    let nouvel: string | null = null;
    if (ch.signalement) {
      await this.db.collection("exercices").update(ex._key, { statut: "signale" });
    } else if (ch.trou) {
      const t = ch.trou;
      if (!t.mot?.trim()) throw new ErreurApi(400, "trou vide");
      nouvel = `${ex._key.replace(/-v\d+$/, "")}-v${ex.version + 1}`;
      await this.db.collection("exercices").save({
        ...ex, _key: nouvel, _id: undefined, _rev: undefined, avant: t.avant, mot: t.mot, apres: t.apres, reponses: [t.mot, ...(ch.reponsesAjoutees ?? [])],
        indice: ex.type === "mot" || ex.type === "passage" ? graphemes(t.mot)[0] : "", rd: Math.max(ex.rd, R.rdNouvelleVersion), n: 0, stats: { g: 0, p: 0, d: 0 },
        version: ex.version + 1, auteur: corr.auteur, statut: "actif", relu: true,
      });
      await this.db.collection("exercices").update(ex._key, { statut: "archive", remplacePar: nouvel });
      await this.db.collection("remplace").save({ _from: `exercices/${nouvel}`, _to: `exercices/${ex._key}`, correction: correctionKey });
    } else {
      const maj: Record<string, unknown> = { version: ex.version + 1, relu: true };
      if (typeof ch.avant === "string") maj.avant = ch.avant;
      if (typeof ch.apres === "string") maj.apres = ch.apres;
      if (ch.reponsesAjoutees?.length) maj.reponses = [...new Set([...ex.reponses, ...ch.reponsesAjoutees.map((s) => s.trim()).filter(Boolean)])];
      if (ch.etiquettes) maj.etiquettes = ch.etiquettes.map((s) => String(s).slice(0, 60)).slice(0, 10);
      await this.db.collection("exercices").update(ex._key, maj);
      if (ex.phrase && (typeof ch.avant === "string" || typeof ch.apres === "string")) {
        const texte = String(maj.avant ?? ex.avant) + (ex.type === "mot" || ex.type === "passage" ? (ex.reponses[0] ?? "") : ex.mot) + String(maj.apres ?? ex.apres);
        if (ex.type === "mot" || ex.type === "passage") await this.db.collection("phrases").update(ex.phrase, { texte, version: ex.version + 1, relu: true });
      }
    }
    await this.db.collection("corrections").update(correctionKey, { statut: "appliquee", appliquee: new Date().toISOString(), nouvelExercice: nouvel });
    return { nouvelExercice: nouvel };
  }

  /**
   * Création d'un exercice par un locuteur : à partir d'une phrase (« … [mot] … ») ou d'un mot seul (« ma[i]son »).
   * Difficulté de départ selon les règles du §11 (phrase : 1000 ± 100 borné à 800–1200 ; mot seul : 400 ± 100).
   */
  async creer(acces: Acces, e: { langue: string; texte: string; type?: string; traduction?: { langue: string; texte: string }; etiquettes?: string[] }) {
    if (!acces.directe) throw new ErreurApi(403, "créer un exercice demande un DID validé");
    const m = /^(.*)\[([^\]]+)\](.*)$/su.exec(String(e.texte ?? ""));
    if (!m) throw new ErreurApi(400, "le texte doit contenir le trou entre crochets : « … [mot] … »");
    const [, avant = "", trou = "", apres = ""] = m;
    const reponses = trou.split("|").map((s) => s.trim()).filter(Boolean);
    const motSeul = !/\s/.test((avant + trou + apres).trim());
    const type = e.type === "lettres" ? "lettres" : motSeul ? "mot-seul" : "mot";
    const id = `${e.langue.replace(/[^A-Za-z0-9_-]/g, "_")}-loc-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const texte = avant + reponses[0] + apres;
    await this.db.collection("phrases").save({ _key: id, langue: e.langue, texte, nature: motSeul ? "mot" : "phrase", source: "locuteur", auteur: acces.did, version: 1, statut: "active", relu: true });
    const score = type === "mot-seul" ? departMotSeul() : departPhrase(1000);
    const mot = type === "mot" ? reponses[0]! : (avant.split(/\s/).pop() ?? "") + reponses[0] + (apres.split(/\s/)[0] ?? "");
    await this.db.collection("exercices").save({
      _key: id + "-x", type, langue: e.langue, phrase: id, avant, apres, mot, reponses, indice: type === "mot" ? graphemes(reponses[0]!)[0] : "",
      score, d0: type === "mot-seul" ? 400 : 1000, rd: 350, n: 0, pertinence: 0, version: 1, auteur: acces.did, source: "locuteur", statut: "actif",
      etiquettes: (e.etiquettes ?? []).slice(0, 10), relu: true,
    });
    if (e.traduction?.texte) {
      await this.db.collection("traductions").save({ phrase: id, langue: e.traduction.langue, texte: e.traduction.texte, par: "locuteur", auteur: acces.did, did: acces.did, statut: "validee", date: new Date().toISOString() });
    }
    const s = await this.db.collection("sources").documentExists("locuteur");
    if (!s) await this.db.collection("sources").save({ _key: "locuteur", nom: "Locuteurs (atelier)", licence: "à préciser", lien: "" });
    return { ok: true, exercice: id + "-x", score };
  }

  async ecrireNote(acces: Acces, n: { langue: string; lemme: string; formes?: string[]; traduction?: string; cours?: string; texte?: string }) {
    if (!acces.directe) throw new ErreurApi(403, "écrire une note demande un DID validé");
    if (!n.lemme?.trim()) throw new ErreurApi(400, "lemme manquant");
    const meta = await this.db.collection("notes").save({ ...n, formes: n.formes ?? [n.lemme], auteur: acces.did, source: "locuteur", date: new Date().toISOString() });
    return { ok: true, note: meta._key };
  }

  async propositions(langue: string) {
    return (await this.db.query(aql`FOR c IN corrections FILTER c.langue == ${langue} AND c.statut == "proposee" SORT c.date DESC LIMIT 100 RETURN UNSET(c, "_id", "_rev")`)).all();
  }

  async historique(exerciceKey: string) {
    return (await this.db.query(aql`
      LET versions = (FOR v, e IN 1..20 OUTBOUND ${"exercices/" + exerciceKey} remplace RETURN { id: v._key, version: v.version, statut: v.statut, reponses: v.reponses })
      LET corrections = (FOR c IN corrections FILTER c.exercice == ${exerciceKey} SORT c.date DESC RETURN UNSET(c, "_id", "_rev"))
      RETURN { versions, corrections }`)).next();
  }
}
