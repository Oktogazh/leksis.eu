/* Écrans ajoutés à l'interface de la v9 :
 *  - le panneau « détails » sous chaque partie (E prédit, RD, K effectif, écarts, surprise en bits) ;
 *  - « Comment ça marche » : la documentation de l'algorithme (algorithme.html, construit depuis docs/elo/ALGORITHME.md)
 *    et un simulateur Glicko qui utilise le même module que le serveur (glicko.js, construit depuis packages/glicko) ;
 *  - l'atelier des locuteurs : tableau filtrable des exercices d'une langue, corrections, créations, versions.
 * Ces écrans sont en français (première version) ; l'atelier sert d'abord aux locuteurs.
 */
import * as G from './glicko.js';

const f0 = x => String(Math.round(x));
const f2 = x => (Math.round(x * 100) / 100).toLocaleString('fr-FR');
const pct = x => Math.round(x * 100) + ' %';
const signe = x => (x >= 0 ? '+' : '−') + Math.abs(Math.round(x));

function mk(tag, attrs, ...enfants) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of enfants.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
}

const ISSUES = { gagne: 'gagnée (r = 1)', demi: 'demi-point (r = 0,5)', perdu: 'perdue (r = 0)', 'perdu-attente': 'perdue malgré la traduction (r = 0)', nulle: 'nulle : rien ne bouge' };

/** Panneau « détails » d'une partie comptée (réponse de POST /reponse ou /second-essai). */
export function panneauDetails(d) {
  const a = d.apprenant, x = d.exercice;
  const ligne = (nom, v1, v2) => mk('tr', null, mk('th', null, nom), mk('td', null, v1), mk('td', null, v2));
  return mk('details', { class: 'details-partie', open: true },
    mk('summary', null, 'Détails de la partie'),
    mk('p', { class: 'petit' }, `Issue comptée : ${ISSUES[d.issue] || d.issue}. Réussite prédite : ${pct(d.ePredit)} (Elo brut : ${pct(d.eElo)}). Surprise : ${f2(d.surprise)} bit.`),
    mk('table', null,
      mk('tr', null, mk('th'), mk('th', null, 'toi'), mk('th', null, 'exercice')),
      ligne('score avant → après', `${f0(a.avant.x)} → ${f0(a.apres.x)}`, `${f0(x.avant.x)} → ${f0(x.apres.x)}`),
      ligne('écart', signe(a.ecart), signe(x.ecart)),
      ligne('incertitude (RD)', `${f0(a.avant.rd)} → ${f0(a.apres.rd)}`, `${f0(x.avant.rd)} → ${f0(x.apres.rd)}`),
      ligne('K effectif', f0(a.kEffectif), f0(x.kEffectif))),
    mk('p', { class: 'petit' }, `Ce que le système a appris sur toi : RD −${f2(d.baisseRd)}. ${d.poids < 1 ? `Poids de la partie pour l'exercice : ${f2(d.poids)} (garde-fou).` : ''} Algorithme ${d.version}.`));
}

/* ------------------------------------------------------------------ Comment ça marche */
function simulateur() {
  const champ = (id, val, min, max, pas) => mk('input', { type: 'number', id, value: val, min, max, step: pas, inputmode: 'numeric' });
  const sortie = mk('div', { class: 'sim-sortie', 'aria-live': 'polite' });
  const issue = mk('select', { id: 'sim-r' }, mk('option', { value: '1' }, 'réussite (1)'), mk('option', { value: '0.5' }, 'demi-point (0,5)'), mk('option', { value: '0' }, 'échec (0)'));
  const calc = () => {
    const v = id => Number(document.getElementById(id).value);
    const p = G.jouer({ x: v('sim-ax'), rd: Math.max(1, v('sim-ard')) }, { x: v('sim-ex'), rd: Math.max(1, v('sim-erd')) }, Number(issue.value));
    sortie.replaceChildren(panneauDetails({
      issue: { 1: 'gagne', 0.5: 'demi', 0: 'perdu' }[issue.value], ePredit: p.ePredit, eElo: p.eElo, surprise: p.surprise, baisseRd: p.baisseRdApprenant, poids: 1, version: p.version,
      apprenant: { avant: p.apprenant.avant, apres: p.apprenant.apres, kEffectif: p.apprenant.kEffectif, ecart: p.apprenant.ecart },
      exercice: { avant: p.exercice.avant, apres: p.exercice.apres, kEffectif: p.exercice.kEffectif, ecart: p.exercice.ecart },
    }), mk('p', { class: 'petit' }, `Surprise moyenne attendue pour cette partie (entropie) : ${f2(G.entropieBits(p.ePredit))} bit.`));
  };
  const form = mk('form', { class: 'simulateur', oninput: calc, onsubmit: e => e.preventDefault() },
    mk('fieldset', null, mk('legend', null, 'Apprenant'), mk('label', null, 'score ', champ('sim-ax', 700, 0, 3000, 5)), mk('label', null, 'RD ', champ('sim-ard', 60, 1, 350, 1))),
    mk('fieldset', null, mk('legend', null, 'Exercice'), mk('label', null, 'score ', champ('sim-ex', 1000, 0, 3000, 5)), mk('label', null, 'RD ', champ('sim-erd', 350, 1, 350, 1))),
    mk('label', null, 'issue ', issue));
  setTimeout(calc, 0);
  return mk('section', { class: 'groupe', id: 'simulateur' }, mk('h2', null, 'Simulateur'),
    mk('p', { class: 'petit' }, "Deux scores, deux incertitudes, une issue : voici les deux mises à jour que fait le serveur, avec le même code. L'exemple de départ est celui du plan : apprenant à 700 (RD 60), exercice nouveau à 1000 (RD 350), réussite."),
    form, sortie);
}

async function ecranComment(ctx) {
  const E = ctx.$('e-comment');
  if (E.dataset.fait) return;
  E.dataset.fait = '1';
  E.replaceChildren(mk('h1', { class: 'titre' }, 'Comment ça marche'), simulateur(), mk('div', { class: 'doc', id: 'doc-algo' }, mk('p', { class: 'petit' }, 'Chargement…')));
  let h = null;
  try { h = await (await fetch('algorithme.html')).text(); localStorage.setItem('elo.algorithme', h); } catch (e) { h = localStorage.getItem('elo.algorithme'); }
  const doc = ctx.$('doc-algo');
  if (h) doc.innerHTML = h; else doc.textContent = 'Documentation indisponible hors ligne.';
}

/* ------------------------------------------------------------------ Atelier */
const TYPES = { '': 'tous', 'mot-seul': 'mot seul', lettres: 'lettres', mot: 'mot entier', passage: 'passage' };

function ecranAtelier(ctx) {
  const { api, U, $ } = ctx;
  const E = $('e-atelier');
  const q = Object.assign({ langue: U.cible || 'uk', type: '', min: '', max: '', source: '', statut: '', q: '', tri: 'score', ordre: 'asc', page: 0, connue: U.ui }, ctx.filtres || {});
  ctx.filtres = q;
  const etat = mk('p', { class: 'petit', id: 'at-etat', 'aria-live': 'polite' });
  const liste = mk('div', { id: 'at-liste' });
  const sel = (nom, options) => mk('select', { name: nom }, Object.entries(options).map(([v, l]) => mk('option', { value: v, selected: q[nom] === v }, l)));
  const inp = (nom, ph, type = 'text') => mk('input', { name: nom, placeholder: ph, type, value: q[nom] });
  const filtres = mk('form', { class: 'at-filtres', onsubmit: e => { e.preventDefault(); lire(); q.page = 0; charger(); } },
    mk('label', null, 'langue ', inp('langue', 'uk')),
    mk('label', null, 'type ', sel('type', TYPES)),
    mk('label', null, 'score ', inp('min', 'min', 'number'), ' – ', inp('max', 'max', 'number')),
    mk('label', null, 'source ', sel('source', { '': 'toutes', belebele: 'Belebele', fluens: 'fluens', 'corpus-v9': 'corpus v9', 'synthetique-claude': 'synthétique (Claude)', locuteur: 'locuteurs' })),
    mk('label', null, 'statut ', sel('statut', { '': 'actifs et signalés', actif: 'actifs', signale: 'signalés', archive: 'archivés' })),
    mk('label', null, 'tri ', sel('tri', { score: 'difficulté', rd: 'incertitude', pertinence: 'pertinence', n: 'parties', signalements: 'signalements', reussite: 'réussite' }), sel('ordre', { asc: '↑', desc: '↓' })),
    mk('label', { class: 'large' }, 'chercher ', inp('q', 'mot ou phrase')),
    mk('button', { class: 'bt prim petit', type: 'submit' }, 'Filtrer'));
  const lire = () => { for (const el of filtres.elements) if (el.name) q[el.name] = el.value.trim(); };
  const did = mk('input', { id: 'at-did', placeholder: 'did:plc:…', value: api.did(), size: 30 });
  const ident = mk('details', { class: 'groupe' }, mk('summary', null, 'Identité ATProto (authentification simulée)'),
    mk('p', { class: 'petit' }, "Pour l'instant, la connexion ATProto est simulée : le serveur de développement accepte le DID tapé ici (en-tête X-Elo-Did). Les DID validés par Alan écrivent directement ; sinon, l'accès vient de ton niveau (exercices au moins 400 points sous ton score), et tes corrections attendent un second relecteur."),
    did, ' ', mk('button', { class: 'bt sec petit', type: 'button', onclick: () => { api.setDid(did.value); charger(); } }, 'Utiliser ce DID'));
  const pied = mk('div', { class: 'actions-langue' },
    mk('button', { class: 'bt sec petit', type: 'button', onclick: () => { if (q.page > 0) { q.page--; charger(); } } }, '← page précédente'),
    mk('button', { class: 'bt sec petit', type: 'button', onclick: () => { q.page++; charger(); } }, 'page suivante →'),
    mk('button', { class: 'bt prim petit', type: 'button', onclick: () => creer() }, 'Créer un exercice'),
    mk('button', { class: 'bt sec petit', type: 'button', onclick: () => propositions() }, 'Propositions en attente'),
    mk('button', { class: 'bt sec petit', type: 'button', onclick: () => reglages() }, 'Réglages'));
  const zone = mk('div', { id: 'at-zone' });
  E.replaceChildren(mk('h1', { class: 'titre' }, 'Atelier des locuteurs'),
    mk('p', { class: 'petit' }, 'Tous les exercices d\'une langue : relire, corriger, ajouter une réponse acceptée, déplacer le trou, signaler, créer. Une correction hors du trou garde le score de l\'exercice ; changer le trou crée une nouvelle version (l\'ancienne est archivée, jamais effacée).'),
    ident, filtres, etat, zone, liste, pied);

  async function charger() {
    etat.textContent = 'Chargement…';
    try {
      const params = Object.fromEntries(Object.entries(q).filter(([k, v]) => k !== 'langue' && v !== ''));
      const r = await api.atelier(q.langue, params);
      const modes = { admin: 'administrateur (DID validé)', locuteur: 'locuteur (DID validé) : écriture directe', auto: `accès par ton niveau : exercices jusqu'à ${Math.round(r.acces.plafond)} ; corrections ${r.acces.directe ? 'directes' : 'soumises à un second relecteur'}` };
      etat.textContent = `${ctx.nomLangue(q.langue)} · page ${r.page + 1} · ${r.exercices.length} exercices · ${modes[r.acces.mode]}`;
      liste.replaceChildren(tableau(r.exercices));
    } catch (e) { etat.textContent = 'Accès refusé ou erreur : ' + e.message; liste.replaceChildren(); }
  }
  const trou = ex => mk('span', { lang: q.langue }, ex.avant, mk('mark', null, ex.type === 'mot' || ex.type === 'passage' ? ex.reponses[0] : ex.reponses[0]), ex.apres);
  function tableau(L) {
    return mk('div', { class: 'at-table' }, mk('table', null,
      mk('tr', null, ['exercice', 'type', 'score', 'RD', 'parties', 'réussite', 'pertinence', 'sign.', 'source', ''].map(h => mk('th', null, h))),
      L.map(ex => mk('tr', { class: ex.statut !== 'actif' ? 'inactif' : '' },
        mk('td', { class: 'at-ex' }, trou(ex), ex.reponses.length > 1 ? mk('span', { class: 'petit' }, ' · aussi : ' + ex.reponses.slice(1).join(', ')) : null,
          ex.traduction ? mk('div', { class: 'petit' }, ex.traduction) : null, ex.aRelire ? mk('div', { class: 'relire-note' }, 'synthétique, à relire') : null),
        mk('td', null, TYPES[ex.type] || ex.type), mk('td', null, f0(ex.score)), mk('td', null, f0(ex.rd)), mk('td', null, ex.n),
        mk('td', null, ex.reussite == null ? '—' : pct(ex.reussite)), mk('td', null, ex.pertinence), mk('td', null, ex.signalements || ''),
        mk('td', null, ex.source + (ex.version > 1 ? ` · v${ex.version}` : '')),
        mk('td', null, mk('button', { class: 'bt sec petit', type: 'button', onclick: () => corriger(ex) }, 'Corriger'))))));
  }
  const message = (txt, ok = true) => zone.replaceChildren(mk('p', { class: ok ? 'merci' : 'erreur' }, txt));
  function corriger(ex) {
    const f = mk('form', { class: 'at-form' },
      mk('h2', null, 'Corriger ', mk('code', null, ex.id)),
      mk('p', { class: 'petit' }, trou(ex)),
      mk('fieldset', null, mk('legend', null, 'Orthographe hors du trou (garde le score)'),
        mk('label', null, 'avant le trou ', mk('input', { name: 'avant', value: ex.avant })), mk('label', null, 'après le trou ', mk('input', { name: 'apres', value: ex.apres }))),
      mk('label', null, 'réponses acceptées à ajouter (séparées par des virgules) ', mk('input', { name: 'reps' })),
      mk('label', null, 'étiquettes de rédaction (jamais utilisées pour noter) ', mk('input', { name: 'etiq', value: (ex.etiquettes || []).join(', ') })),
      mk('fieldset', null, mk('legend', null, 'Déplacer le trou ou changer la réponse (nouvelle version)'),
        mk('label', null, 'avant ', mk('input', { name: 'tav' })), mk('label', null, 'mot ', mk('input', { name: 'tmot' })), mk('label', null, 'après ', mk('input', { name: 'tap' }))),
      mk('label', null, 'signaler une phrase fausse (explication) ', mk('input', { name: 'sig' })),
      mk('div', { class: 'boutons' }, mk('button', { class: 'bt sec', type: 'button', onclick: () => zone.replaceChildren() }, 'Annuler'), mk('button', { class: 'bt prim', type: 'submit' }, 'Enregistrer')),
      mk('div', { id: 'at-hist', class: 'petit' }));
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const v = n => f.elements[n].value.trim();
      const ch = {};
      if (v('sig')) ch.signalement = v('sig');
      else if (v('tmot')) ch.trou = { avant: f.elements.tav.value, mot: v('tmot'), apres: f.elements.tap.value };
      else {
        if (f.elements.avant.value !== ex.avant) ch.avant = f.elements.avant.value;
        if (f.elements.apres.value !== ex.apres) ch.apres = f.elements.apres.value;
        if (v('reps')) ch.reponsesAjoutees = v('reps').split(',').map(s => s.trim()).filter(Boolean);
        if (v('etiq') !== (ex.etiquettes || []).join(', ')) ch.etiquettes = v('etiq').split(',').map(s => s.trim()).filter(Boolean);
      }
      if (!Object.keys(ch).length) return message('Rien à enregistrer.', false);
      try { const r = await api.atelierCorriger(q.langue, ex.id, ch); message(r.statut === 'appliquee' ? `Correction appliquée${r.nouvelExercice ? ' : nouvelle version ' + r.nouvelExercice : ''}.` : 'Correction proposée : elle attend un second relecteur.'); charger(); }
      catch (err) { message('Refusé : ' + err.message, false); }
    });
    zone.replaceChildren(f);
    api.atelierHistorique(ex.id).then(h => { if (h && (h.versions.length || h.corrections.length)) document.getElementById('at-hist').textContent = `Versions précédentes : ${h.versions.map(x => x.id).join(', ') || '—'} · corrections : ${h.corrections.length}`; }).catch(() => {});
    f.scrollIntoView({ block: 'nearest' });
  }
  function creer() {
    const f = mk('form', { class: 'at-form' }, mk('h2', null, 'Créer un exercice'),
      mk('p', { class: 'petit' }, 'Mets le trou entre crochets : « Ми [живемо] тут. » ; pour un mot seul à une lettre manquante : « ха[т]а ». Plusieurs réponses : [живемо|мешкаємо]. Réservé aux DID validés.'),
      mk('label', null, 'texte ', mk('input', { name: 'texte', required: true })),
      mk('label', null, 'traduction (facultatif) ', mk('input', { name: 'tr' })), mk('label', null, 'langue de la traduction ', mk('input', { name: 'trl', value: U.ui, size: 4 })),
      mk('label', null, 'étiquettes de rédaction ', mk('input', { name: 'etiq', placeholder: 'génitif pluriel, mutation…' })),
      mk('div', { class: 'boutons' }, mk('button', { class: 'bt sec', type: 'button', onclick: () => zone.replaceChildren() }, 'Annuler'), mk('button', { class: 'bt prim', type: 'submit' }, 'Créer')));
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const v = n => f.elements[n].value.trim();
      try {
        const r = await api.atelierCreer({ langue: q.langue, texte: v('texte'), traduction: v('tr') ? { langue: v('trl'), texte: v('tr') } : undefined, etiquettes: v('etiq') ? v('etiq').split(',').map(s => s.trim()) : [] });
        message(`Exercice créé (${r.exercice}), difficulté de départ ${r.score}.`); charger();
      } catch (err) { message('Refusé : ' + err.message, false); }
    });
    zone.replaceChildren(f);
  }
  async function propositions() {
    try {
      const L = await api.atelierPropositions(q.langue);
      zone.replaceChildren(mk('h2', null, `Propositions en attente (${L.length})`), L.length ? mk('ul', null, L.map(c => mk('li', null,
        mk('code', null, c.exercice), ' · ', JSON.stringify(c.changement), ' · ', new Date(c.date).toLocaleString(),
        ' ', mk('button', { class: 'bt sec petit', type: 'button', onclick: async () => { try { await api.atelierValider(q.langue, c._key); propositions(); charger(); } catch (e) { message(e.message, false); } } }, 'Valider')))) : mk('p', { class: 'petit' }, 'Aucune.'));
    } catch (e) { message(e.message, false); }
  }
  async function reglages() {
    const R = await api.atelierReglages();
    const f = mk('form', { class: 'at-form' }, mk('h2', null, 'Réglages de l\'atelier (provisoires)'),
      mk('p', { class: 'petit' }, 'Rien n\'est définitif : on fixera les seuils quand on aura des données sur les niveaux réels. Modifiable par un administrateur.'),
      mk('label', null, 'accès automatique : score de l\'apprenant ≥ exercice + ', mk('input', { name: 'ecart', type: 'number', value: R.ecartAccesAuto })),
      mk('label', null, mk('input', { name: 'second', type: 'checkbox', checked: R.secondRelecteur }), ' un second relecteur pour les corrections venues de l\'accès automatique'),
      mk('label', null, 'RD d\'une nouvelle version ', mk('input', { name: 'rd', type: 'number', value: R.rdNouvelleVersion })),
      mk('label', null, mk('input', { name: 'trms', type: 'checkbox', checked: R.traductionMotSeul }), ' montrer la traduction d\'un mot seul quand elle existe'),
      mk('div', { class: 'boutons' }, mk('button', { class: 'bt prim', type: 'submit' }, 'Enregistrer')));
    f.addEventListener('submit', async e => {
      e.preventDefault();
      try { await api.atelierMajReglages({ ecartAccesAuto: Number(f.elements.ecart.value), secondRelecteur: f.elements.second.checked, rdNouvelleVersion: Number(f.elements.rd.value), traductionMotSeul: f.elements.trms.checked }); message('Réglages enregistrés.'); }
      catch (err) { message('Refusé : ' + err.message, false); }
    });
    zone.replaceChildren(f);
  }
  charger();
}

export function installerPlus(ctx) {
  addEventListener('elo:ecran', e => { if (e.detail === 'comment') ecranComment(ctx); else ecranAtelier(ctx); });
}

/** Notes après un exercice : lemme, traduction, mini-cours, mini-texte, autres phrases réelles. */
export async function afficherNotes(api, ex, conteneur) {
  if (!ex || !ex.aNotes) return;
  const L = await api.notes(ex.id);
  for (const n of L) {
    conteneur.append(mk('details', { class: 'details-partie note-mot' },
      mk('summary', null, `Note : ${n.lemme} — ${n.traduction}`),
      n.aRelire ? mk('p', { class: 'relire-note' }, 'synthétique, à relire') : null,
      mk('p', { class: 'petit' }, n.cours),
      n.texte ? mk('p', { lang: ex.langue }, mk('i', null, n.texte), n.texteFr ? ' — ' + n.texteFr : '') : null,
      (n.phrases || []).length ? mk('ul', { class: 'petit' }, n.phrases.map(p => mk('li', { lang: ex.langue }, p.texte))) : null));
  }
}
