/* Client HTTP de l'API (remplace l'objet `api` simulé de la v9 ; mêmes méthodes, mêmes formes de réponse).
 *
 * Paliers d'usage :
 *  1. essai : identifiant anonyme tiré par le serveur (POST /sessions) ; toutes les parties sont gardées côté serveur ;
 *  2. mémoire du navigateur : le secret de session, le profil, les derniers états et une réserve d'exercices restent dans
 *     localStorage (IndexedDB n'apporte rien à ce volume) ; navigator.storage.persist() ; export et import d'un fichier ;
 *     hors ligne, les réponses attendent dans une file et partent au retour du réseau.
 *  3. compte ATProto : plus tard (POST /rattacher, authentification simulée pour l'instant).
 */
const BASE = (window.ELO_API || '/api').replace(/\/$/, '');
const CLE = 'elo.leksis.eu.v1';
const RESERVE_MAX = 3, RESERVE_AGE_MAX = 23 * 3600e3;

const vide = () => ({ secret: null, apprenant: null, profil: null, etats: {}, file: [], reserve: {}, did: '', derniereSync: null });
let S;
try { S = Object.assign(vide(), JSON.parse(localStorage.getItem(CLE) || '{}')); } catch (e) { S = vide(); }
const garder = () => { try { localStorage.setItem(CLE, JSON.stringify(S)); } catch (e) { /* stockage plein : tant pis */ } };
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(ok => { S.persistant = ok; garder(); }).catch(() => {});

export class HorsLigne extends Error {}
export class ErreurHttp extends Error { constructor(statut, msg) { super(msg); this.statut = statut; } }

async function brut(methode, chemin, corps, avecSession = true) {
  const h = { 'content-type': 'application/json' };
  if (avecSession && S.secret) h['x-elo-session'] = S.secret;
  if (S.did) h['x-elo-did'] = S.did;
  let r;
  try { r = await fetch(BASE + chemin, { method: methode, headers: h, body: corps === undefined ? undefined : JSON.stringify(corps) }); }
  catch (e) { throw new HorsLigne('réseau injoignable'); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new ErreurHttp(r.status, (j && j.erreur) || r.statusText);
  return j;
}
async function session() {
  if (S.secret) return;
  const s = await brut('POST', '/sessions', undefined, false);
  S.secret = s.secret; S.apprenant = s.apprenant; garder();
}
/* Appel authentifié ; si le serveur ne connaît plus la session (base remise à zéro), on en ouvre une autre. */
async function http(methode, chemin, corps) {
  await session();
  try { return await brut(methode, chemin, corps); }
  catch (e) {
    if (e instanceof ErreurHttp && e.statut === 401 && /session inconnue/.test(e.message)) { S.secret = null; await session(); return brut(methode, chemin, corps); }
    /* limite de débit (garde-fou du serveur) : on attend un peu et on réessaie une fois */
    if (e instanceof ErreurHttp && e.statut === 429) { const s = Number((/(\d+) s/.exec(e.message) || [])[1] || 1); if (s <= 5) { await new Promise(r => setTimeout(r, s * 1000)); return brut(methode, chemin, corps); } }
    throw e;
  }
}
const enLigne = () => navigator.onLine !== false;
const versEtat = n => n && ({ elo: Math.round(n.x), x: n.x, rd: n.rd, n: n.n, histo: n.histo || [], courbe: (n.courbe || []).map(Math.round), serie: n.serie || 0, jours: n.jours || [], niveauChoisi: n.niveauChoisi });

/* ---- file d'attente hors ligne ---- */
let syncEnCours = null;
export async function synchroniser() {
  if (syncEnCours || !S.file.length || !enLigne()) return syncEnCours;
  syncEnCours = (async () => {
    while (S.file.length) {
      const q = S.file[0];
      try {
        const r = await http('POST', '/reponse', { emission: q.emission, saisie: q.saisie, essai: 1, aide: q.aide || null });
        if (r && r.enAttente) await http('POST', '/second-essai', { emission: q.emission, saisie: q.saisie });
        if (r && r.presque) await http('POST', '/reponse', { emission: q.emission, saisie: q.saisie, essai: 2 });
      } catch (e) {
        if (e instanceof HorsLigne) break;
        if (e instanceof ErreurHttp && e.statut === 429) break;
        /* 404 (émission expirée), 409 (déjà comptée) : la réponse est abandonnée */
      }
      S.file.shift(); S.derniereSync = new Date().toISOString(); garder();
    }
    syncEnCours = null;
  })();
  return syncEnCours;
}
addEventListener('online', () => synchroniser());

async function remplirReserve(connue, c) {
  if (!enLigne()) return;
  const R = (S.reserve[c] || []).filter(x => Date.now() - x.recu < RESERVE_AGE_MAX && x.connue === connue);
  if (R.length >= RESERVE_MAX - 1) return;
  for (let i = R.length; i < RESERVE_MAX; i++) {
    try { const ex = await http('GET', `/exercice-suivant?langue=${encodeURIComponent(c)}&connue=${encodeURIComponent(connue)}`); if (!ex) break; if (!R.some(x => x.id === ex.id)) R.push(Object.assign(ex, { recu: Date.now(), connue })); }
    catch (e) { break; }
  }
  S.reserve[c] = R; garder();
}

export const api = {
  etatLocal: () => S,
  async langues() {
    try { const l = await brut('GET', '/langues', undefined, false); S.langues = l; garder(); }
    catch (e) { if (!S.langues) throw e; }
    return { interface: ['fr', 'en', 'uk', 'br', 'ta'], apprises: S.langues.apprises.map(x => x.code), detail: S.langues.apprises };
  },
  async profil() { return S.profil; },
  async majProfil(p) {
    S.profil = Object.assign(S.profil || {}, p); garder();
    if (enLigne()) http('POST', '/moi/reglages', S.profil).catch(() => {});
    return S.profil;
  },
  async etat(c) {
    if (!c) return null;
    try { const n = await http('GET', `/niveau/${encodeURIComponent(c)}`); S.etats[c] = versEtat(n); garder(); }
    catch (e) { if (!(e instanceof HorsLigne)) throw e; }
    return S.etats[c] || null;
  },
  async tousEtats() {
    try { const m = await http('GET', '/moi'); S.etats = {}; m.niveaux.forEach(n => { S.etats[n.langue] = versEtat(n); }); garder(); }
    catch (e) { if (!(e instanceof HorsLigne)) throw e; }
    return S.etats;
  },
  async choisirNiveau(c, i) { const n = await http('POST', `/niveau/${encodeURIComponent(c)}/choix`, { niveau: i }); S.etats[c] = versEtat(n); garder(); return S.etats[c]; },
  async phraseSuivante(connue, c) {
    await synchroniser();
    if (enLigne()) {
      try { const ex = await http('GET', `/exercice-suivant?langue=${encodeURIComponent(c)}&connue=${encodeURIComponent(connue)}${S.profil && S.profil.condition ? '&condition=' + S.profil.condition : ''}`); if (ex) ex.connue = connue; return ex; }
      catch (e) { if (!(e instanceof HorsLigne)) throw e; }
    }
    const R = (S.reserve[c] || []).filter(x => Date.now() - x.recu < RESERVE_AGE_MAX);
    const ex = R.shift(); S.reserve[c] = R; garder();
    return ex ? Object.assign(ex, { horsLigne: true }) : null;
  },
  /** Après une partie close, on garde quelques exercices d'avance pour jouer hors ligne. */
  preparerReserve(connue, c) { setTimeout(() => remplirReserve(connue, c), 300); },
  async repondre(connue, c, ex, saisie, essai = 1, aide) {
    if (ex.horsLigne || !enLigne()) { S.file.push({ emission: ex.emission, saisie, aide: aide || null, date: new Date().toISOString() }); garder(); return { horsLigne: true }; }
    try { return await http('POST', '/reponse', { emission: ex.emission, saisie, essai, aide: aide || null }); }
    catch (e) { if (e instanceof HorsLigne) { S.file.push({ emission: ex.emission, saisie, aide: aide || null, date: new Date().toISOString() }); garder(); return { horsLigne: true }; } throw e; }
  },
  async traduction(connue, ex) {
    if (!ex || !ex.emission) return null;
    try { return (await http('GET', `/traduction?emission=${encodeURIComponent(ex.emission)}`)).texte; } catch (e) { return null; }
  },
  async secondEssai(ex, saisie) { return http('POST', '/second-essai', { emission: ex.emission, saisie }); },
  async proposerTraduction(id, langue, texte, apresEchec) { return http('POST', '/traduction', { exercice: id, langue, texte, apresEchec: !!apresEchec }); },
  async manquantes(connue, c) { try { return await http('GET', `/manquantes?langue=${encodeURIComponent(c)}&connue=${encodeURIComponent(connue)}`); } catch (e) { return []; } },
  async percentiles(c) { try { return await http('GET', `/percentiles/${encodeURIComponent(c)}`); } catch (e) { return null; } },
  async notes(id) { try { return await brut('GET', `/notes/${encodeURIComponent(id)}`, undefined, false); } catch (e) { return []; } },
  async signaler(id, type, correction, texte) { return http('POST', '/signalement', { exercice: id, type, correction, texte }); },
  async exporter() {
    let serveur = null;
    try { serveur = await http('GET', '/export'); } catch (e) { /* hors ligne : on exporte au moins l'état local */ }
    return { format: 'elo.leksis.eu/export', version: 1, date: new Date().toISOString(), local: S, serveur };
  },
  /** Import d'un fichier exporté : reprend l'identifiant (le secret de session), le profil et la file d'attente. */
  async importer(json) {
    if (!json || json.format !== 'elo.leksis.eu/export' || !json.local || !json.local.secret) throw new Error('fichier non reconnu');
    S = Object.assign(vide(), json.local); garder(); return { ok: true };
  },
  async effacer() { S = vide(); garder(); return { ok: true }; },
  /* ---- atelier ---- */
  did: () => S.did,
  setDid(d) { S.did = (d || '').trim(); garder(); },
  atelier: (lg, q) => http('GET', `/atelier/${encodeURIComponent(lg)}?${new URLSearchParams(q)}`),
  atelierCorriger: (langue, exercice, changement) => http('POST', '/atelier/correction', { langue, exercice, changement }),
  atelierCreer: corps => http('POST', '/atelier/exercice', corps),
  atelierPropositions: lg => http('GET', `/atelier/${encodeURIComponent(lg)}/propositions`),
  atelierValider: (langue, id) => http('POST', `/atelier/valider/${encodeURIComponent(id)}`, { langue }),
  atelierReglages: () => brut('GET', '/atelier/reglages', undefined, false),
  atelierMajReglages: r => http('POST', '/atelier/reglages', r),
  atelierHistorique: id => brut('GET', `/atelier/historique/${encodeURIComponent(id)}`, undefined, false),
};
synchroniser();
