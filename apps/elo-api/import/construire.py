#!/usr/bin/env python3
"""Import du corpus de l'exercice à trous vers des fichiers JSONL prêts à charger dans ArangoDB (base `elo`).

Sources :
  1. Belebele complet (Meta AI, CC BY-SA 4.0) : 122 variantes, 488 passages FLORES-200 chacune.
  2. Le corpus du prototype hors ligne (<sources>/corpus-v9.json), sauf ses phrases Belebele (remplacées par l'import complet).
  3. fluens (méthode de breton d'Alan Kersaudy) : <sources>/fluens-phrases.jsonl.
  4. Les données ukrainiennes synthétiques (<sources>/ukrainien : phrases autour de 1500, mots seuls, notes).
<sources> : --sources, sinon la variable ELO_SOURCES, sinon data/elo/sources à la racine du dépôt.

Règles :
  - trou d'une phrase : règle de v7/construire.py (ni le premier mot, ni un nom propre, ni un des 80 mots-outils,
    4 à 14 graphèmes (3 dans les écritures à syllabes), vu au moins deux fois ; le plus fréquent, puis le plus long) ;
  - difficulté de départ de toutes les phrases : base = 900 + 200 × rang de l'heuristique de la v9 dans sa langue,
    puis ± 100, arrondi à 5, borné à 800–1200 ; tirée une fois, ici, avec une graine fixe ;
  - mots seuls à une lettre manquante : 400 ± 100, arrondi à 5 ; jamais la première lettre ; seulement les places où
    une seule complétion existe dans le lexique de la langue ; pas de mot de moins de 3 graphèmes ;
  - arêtes `alignee` : chaque phrase Belebele vers la phrase anglaise de même place (pivot), quand le découpage
    du passage donne le même nombre de phrases que l'anglais ; la clé d'alignement est gardée sur chaque phrase.

Usage (les données téléchargées restent hors du code ; lancer avec -I) :
  python3 -I apps/elo-api/import/construire.py --belebele /chemin/Belebele --sortie data/elo/import [--sources DIR] [--langues ukr_Cyrl,fra_Latn]
"""
import argparse, hashlib, json, os, random, re, sys, unicodedata
from collections import Counter, defaultdict

GRAINE = 20261219
LICENCE_BB = "CC BY-SA 4.0"

# ---------- codes de langue ----------
# FLORES-200 (ISO 639-3 + écriture) → code court. ISO 639-1 quand il existe ; sinon le code ISO 639-3.
ISO1 = {
    "afr": "af", "als": "sq", "amh": "am", "arb": "ar", "asm": "as", "azj": "az", "bam": "bm", "ben": "bn", "bod": "bo",
    "bul": "bg", "cat": "ca", "ces": "cs", "ckb": "ckb", "dan": "da", "deu": "de", "ell": "el", "eng": "en", "est": "et",
    "eus": "eu", "fin": "fi", "fra": "fr", "fuv": "ff", "gaz": "om", "grn": "gn", "guj": "gu", "hat": "ht", "hau": "ha",
    "heb": "he", "hin": "hi", "hrv": "hr", "hun": "hu", "hye": "hy", "ibo": "ig", "ind": "id", "isl": "is", "ita": "it",
    "jav": "jv", "jpn": "ja", "kan": "kn", "kat": "ka", "kaz": "kk", "khk": "mn", "khm": "km", "kin": "rw", "kir": "ky",
    "kor": "ko", "lao": "lo", "lin": "ln", "lit": "lt", "lug": "lg", "lvs": "lv", "mal": "ml", "mar": "mr", "mkd": "mk",
    "mlt": "mt", "mri": "mi", "mya": "my", "nld": "nl", "nob": "nb", "npi": "ne", "nya": "ny", "ory": "or", "pan": "pa",
    "pbt": "ps", "pes": "fa", "plt": "mg", "pol": "pl", "por": "pt", "ron": "ro", "rus": "ru", "sin": "si", "slk": "sk",
    "slv": "sl", "sna": "sn", "snd": "sd", "som": "so", "sot": "st", "spa": "es", "srp": "sr", "ssw": "ss", "sun": "su",
    "swe": "sv", "swh": "sw", "tam": "ta", "tel": "te", "tgk": "tg", "tgl": "tl", "tha": "th", "tir": "ti", "tsn": "tn",
    "tso": "ts", "tur": "tr", "ukr": "uk", "urd": "ur", "uzn": "uz", "vie": "vi", "wol": "wo", "xho": "xh", "yor": "yo",
    "zho": "zh", "zsm": "ms", "zul": "zu",
}
# Écriture par défaut quand une langue a deux variantes dans Belebele (l'autre reçoit le suffixe d'écriture).
ECRITURE_DEFAUT = {"arb": "Arab", "ben": "Beng", "hin": "Deva", "npi": "Deva", "sin": "Sinh", "urd": "Arab", "zho": "Hans"}
SANS_ESPACES = {"jpn_Jpan", "zho_Hans", "zho_Hant", "tha_Thai", "lao_Laoo", "khm_Khmr", "mya_Mymr", "shn_Mymr", "bod_Tibt"}
SYLLABIQUES = {"Taml", "Deva", "Beng", "Telu", "Knda", "Mlym", "Gujr", "Guru", "Orya", "Sinh", "Ethi", "Mymr", "Khmr", "Thai", "Laoo", "Tibt"}


def code_court(flores):
    l3, ecr = flores.split("_")
    base = ISO1.get(l3, l3)
    if l3 in ECRITURE_DEFAUT and ECRITURE_DEFAUT[l3] != ecr:
        return f"{base}-{ecr}"
    if flores == "zho_Hant":
        return "zh-Hant"
    return base


# ---------- texte ----------
def graphemes(s):
    out = []
    for ch in unicodedata.normalize("NFC", s):
        if out and (unicodedata.category(ch) in ("Mn", "Mc", "Me") or ch in "\u200d\u200c"):
            out[-1] += ch
        else:
            out.append(ch)
    return out


PONCT = ".,;:!?«»\"“”„()[]—–-…'’‘·،؛؟।॥።፣፤፥。、！？：；"


def nu(tok):
    return tok.strip(PONCT)


def est_mot(c):
    return bool(c) and all(unicodedata.category(ch)[0] in "LM" for ch in c)


def mots(t):
    return [m.group(0) for m in re.finditer(r"\S+", t)]


FIN = r"[.!?…।॥።።۔؟。！？]"


def phrases_de(t, flores):
    t = re.sub(r"\s+", " ", t).strip()
    if flores in ("jpn_Jpan", "zho_Hans", "zho_Hant"):
        return [x for x in re.split(r"(?<=[。！？])", t) if x.strip()]
    parts = re.split(r"(?<=" + FIN + r")[\"”»)]?\s+(?=\S)", t)
    return [x.strip() for x in parts if x.strip()]


def cle_sure(s):
    return re.sub(r"[^A-Za-z0-9_\-:.@()+,=;$!*'%]", "_", s)


def h8(s):
    return hashlib.sha1(s.encode()).hexdigest()[:10]


arr5 = lambda x: int(round(x / 5) * 5)


def depart_phrase(base, rng):
    return min(1200, max(800, arr5(base + rng.uniform(-100, 100))))


def depart_mot_seul(rng):
    return arr5(400 + rng.uniform(-100, 100))


class Langue:
    """Fréquences et mots-outils d'une langue, pour le choix du trou."""

    def __init__(self, textes, syllabique=False):
        self.freq = Counter(nu(w).lower() for t in textes for w in mots(t))
        self.outils = {w for w, _ in self.freq.most_common(80)}
        self.gmin = 3 if syllabique else 4
        self.maj = Counter()
        for t in textes:
            for i, w in enumerate(mots(t)):
                c = nu(w)
                if i and c and c[0].isupper():
                    self.maj[c.lower()] += 1

    def trou(self, t):
        """Règle de v7/construire.py. Renvoie (avant, mot, après, fréquence) ou None."""
        toks = mots(t)
        best = None
        for i, w in enumerate(toks):
            c = nu(w)
            if i == 0 or not est_mot(c) or c[0].isupper():
                continue
            g = len(graphemes(c))
            if g < self.gmin or g > 14:
                continue
            n = self.freq[c.lower()]
            if n < 2 or c.lower() in self.outils:
                continue
            note = min(n, 12) + g / 2
            if best is None or note > best[0]:
                best = (note, i, c, n)
        if not best:
            return None
        _, i, c, n = best
        w = toks[i]
        k = w.index(c)
        avant = " ".join(toks[:i]) + " " + w[:k]
        apres = w[k + len(c):] + ((" " + " ".join(toks[i + 1:])) if toks[i + 1:] else "")
        return avant, c, apres, n


def d0_v9(nb_mots, n, passage=False):
    """Heuristique de la v9 pour une phrase Belebele (v7 puis étirement v9) ; sert seulement à ranger les phrases."""
    if passage:
        return 2050 + 2 * nb_mots
    d = 1350 + 11 * min(nb_mots, 35) + (40 if n <= 3 else 0) - (30 if n > 15 else 0)
    return 1500 + (d - 1385) * 500 / 315


class Sortie:
    def __init__(self, dossier):
        os.makedirs(dossier, exist_ok=True)
        self.dossier = dossier
        self.f = {}
        self.compte = Counter()

    def ecrire(self, coll, doc):
        if coll not in self.f:
            self.f[coll] = open(os.path.join(self.dossier, coll + ".jsonl"), "w", encoding="utf-8")
        self.f[coll].write(json.dumps(doc, ensure_ascii=False) + "\n")
        self.compte[coll] += 1

    def fermer(self):
        for f in self.f.values():
            f.close()


def exercice_mot(cle, langue, phrase_cle, trou, source, typ="mot", extra=None):
    avant, mot, apres, _ = trou
    g = graphemes(mot)
    d = {"_key": cle, "type": typ, "langue": langue, "phrase": phrase_cle, "avant": avant, "apres": apres,
         "mot": mot, "reponses": [mot], "indice": g[0] if typ in ("mot", "passage") else "",
         "rd": 350, "n": 0, "pertinence": 0, "surpriseTrou": None, "version": 1, "auteur": "import",
         "source": source, "statut": "actif", "etiquettes": [], "relu": False}
    if extra:
        d.update(extra)
    return d


def mots_seuls(langue_code, lg, lexique, rng, nombre, liste=None, source="belebele", prefixe="ms"):
    """Mots courants seuls, une lettre manquante (jamais la première), complétion unique dans le lexique.
    `liste` : mots imposés, dans l'ordre (progression ukrainienne) ; sinon les plus fréquents du corpus."""
    formes = defaultdict(set)
    for w in lexique:
        g = graphemes(w)
        for i in range(1, len(g)):
            formes[(tuple(g[:i]), tuple(g[i + 1:]))].add(w)
    out = []
    suite = [(w, lg.freq[w] or 1) for w in liste] if liste else lg.freq.most_common()
    for w, n in suite:
        if len(out) >= nombre:
            break
        if not est_mot(w) or len(graphemes(w)) < 3 or (not liste and lg.maj[w] > n / 2):
            continue
        g = graphemes(w)
        pos = [i for i in range(1, len(g)) if len(formes[(tuple(g[:i]), tuple(g[i + 1:]))]) <= 1]
        if not pos:
            continue
        i = rng.choice(pos)
        out.append((w, i, g))
    docs = []
    for k, (w, i, g) in enumerate(out, 1):
        docs.append({"_key": f"{cle_sure(langue_code)}-{prefixe}-{k:04d}", "type": "mot-seul", "langue": langue_code, "phrase": None,
                     "avant": "".join(g[:i]), "apres": "".join(g[i + 1:]), "mot": w, "reponses": [g[i]], "indice": "",
                     "score": depart_mot_seul(rng), "d0": 400, "rd": 350, "n": 0, "pertinence": 0, "surpriseTrou": None, "version": 1,
                     "auteur": "import", "source": source, "statut": "actif", "etiquettes": [], "relu": False,
                     "rangFrequence": k})
    return docs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--belebele", required=True)
    ici = os.path.dirname(os.path.abspath(__file__))
    racine = os.path.dirname(os.path.dirname(os.path.dirname(ici)))
    sources = os.environ.get("ELO_SOURCES") or os.path.join(racine, "data/elo/sources")
    for i, x in enumerate(sys.argv):
        if x == "--sources" and i + 1 < len(sys.argv): sources = sys.argv[i + 1]
    ap.add_argument("--sources", default=sources)
    ap.add_argument("--corpus-v9", default=os.path.join(sources, "corpus-v9.json"))
    ap.add_argument("--fluens", default=os.path.join(sources, "fluens-phrases.jsonl"))
    ap.add_argument("--ukrainien", default=os.path.join(sources, "ukrainien"))
    ap.add_argument("--sortie", required=True)
    ap.add_argument("--langues", default="")
    ap.add_argument("--mots-seuls", type=int, default=200)
    a = ap.parse_args()
    rng = random.Random(GRAINE)
    S = Sortie(a.sortie)
    stats = defaultdict(Counter)

    S.ecrire("sources", {"_key": "belebele", "nom": "Belebele (Meta AI), passages FLORES-200", "licence": LICENCE_BB,
                         "lien": "https://github.com/facebookresearch/belebele"})
    S.ecrire("sources", {"_key": "fluens", "nom": "fluens, méthode de breton d'Alan Kersaudy", "licence": "à préciser par Alan", "lien": ""})
    S.ecrire("sources", {"_key": "corpus-v9", "nom": "Corpus du prototype hors ligne (phrases écrites par Claude, à relire)", "licence": "—", "lien": ""})
    S.ecrire("sources", {"_key": "synthetique-claude", "nom": "Données synthétiques écrites par Claude (à relire)", "licence": "—", "lien": ""})

    # ---------- 1. Belebele ----------
    fichiers = sorted(f[:-6] for f in os.listdir(a.belebele) if f.endswith(".jsonl"))
    if a.langues:
        voulu = set(a.langues.split(","))
        fichiers = [f for f in fichiers if f in voulu or f == "eng_Latn"]
    passages = {}
    for fl in fichiers:
        P = {}
        for l in open(os.path.join(a.belebele, fl + ".jsonl"), encoding="utf-8"):
            r = json.loads(l)
            P.setdefault(r["link"], unicodedata.normalize("NFC", r["flores_passage"]))
        passages[fl] = P
    eng = {lien: phrases_de(t, "eng_Latn") for lien, t in passages["eng_Latn"].items()}
    pivot = {}  # (lien, i) → clé de la phrase anglaise
    ordre = ["eng_Latn"] + [f for f in fichiers if f != "eng_Latn"]
    exercices_par_langue = defaultdict(list)  # langue → [(doc, d0_v9)]
    lexiques = {}
    for fl in ordre:
        lc = code_court(fl)
        P = passages[fl]
        ecr = fl.split("_")[1]
        lg = Langue(list(P.values()), syllabique=ecr in SYLLABIQUES)
        lexiques[lc] = (lg, {w for w in lg.freq if est_mot(w)})
        for lien in sorted(P):
            ph = phrases_de(P[lien], fl)
            aligne = len(ph) == len(eng.get(lien, []))
            pid_passage = f"{cle_sure(lc)}-bb-{h8(lien)}"
            texte_passage = re.sub(r"\s+", " ", P[lien]).strip()
            S.ecrire("phrases", {"_key": pid_passage, "langue": lc, "flores": fl, "texte": texte_passage, "nature": "passage",
                                 "source": "belebele", "licence": LICENCE_BB, "passage": lien, "indice": None,
                                 "alignement": f"bb:{h8(lien)}", "version": 1, "statut": "active", "relu": True})
            stats[lc]["passages"] += 1
            if fl != "eng_Latn":
                S.ecrire("alignee", {"_from": f"phrases/{pid_passage}", "_to": f"phrases/en-bb-{h8(lien)}", "niveau": "passage"})
            for i, t in enumerate(ph):
                pid = f"{pid_passage}-{i}"
                cle_al = f"bb:{h8(lien)}:{i}" if aligne else None
                S.ecrire("phrases", {"_key": pid, "langue": lc, "flores": fl, "texte": t, "nature": "phrase", "source": "belebele",
                                     "licence": LICENCE_BB, "passage": lien, "indice": i, "alignement": cle_al,
                                     "version": 1, "statut": "active", "relu": True})
                stats[lc]["phrases"] += 1
                if fl == "eng_Latn":
                    if aligne:
                        pivot[(lien, i)] = pid
                elif aligne and (lien, i) in pivot:
                    S.ecrire("alignee", {"_from": f"phrases/{pid}", "_to": f"phrases/{pivot[(lien, i)]}", "niveau": "phrase"})
                    stats[lc]["alignees"] += 1
                if fl in SANS_ESPACES:
                    continue
                nm = len(mots(t))
                if not (5 <= nm <= 32):
                    continue
                tr = lg.trou(t)
                if not tr:
                    continue
                d = exercice_mot(f"{pid}-x", lc, pid, tr, "belebele")
                exercices_par_langue[lc].append((d, d0_v9(nm, tr[3])))
            if fl not in SANS_ESPACES:
                nm = len(mots(texte_passage))
                if 40 <= nm <= 120:
                    tr = lg.trou(texte_passage)
                    if tr:
                        d = exercice_mot(f"{pid_passage}-x", lc, pid_passage, tr, "belebele", typ="passage")
                        exercices_par_langue[lc].append((d, d0_v9(nm, tr[3], passage=True)))
        print(fl, lc, stats[lc]["phrases"], "phrases", file=sys.stderr)

    # ---------- 2. Corpus de la v9 (hors Belebele) ----------
    if not os.path.exists(a.corpus_v9):
        print(f"attention : {a.corpus_v9} absent, corpus du prototype sauté", file=sys.stderr)
    D = json.load(open(a.corpus_v9, encoding="utf-8")) if os.path.exists(a.corpus_v9) else {"phrases": [], "traductions": []}
    trad_v9 = defaultdict(list)
    for t in D["traductions"]:
        trad_v9[t["phrase"]].append(t)
    bb_ids = {p["id"] for p in D["phrases"] if p.get("source") == "belebele"}
    textes_v9 = set()
    for p in D["phrases"]:
        if p["id"] in bb_ids or p.get("base") in bb_ids:
            continue
        lc = p["langue"]
        m = re.match(r"^(.*)\[([^\]]+)\](.*)$", p["texte"], re.S)
        if not m:
            continue
        avant, trou, apres = m.group(1), m.group(2), m.group(3)
        reps = trou.split("|")
        plein = avant + reps[0] + apres
        textes_v9.add(plein)
        src = "fluens" if "fluens" in p["id"] else "corpus-v9"
        pid = "v9-" + p["id"]
        lettres = p.get("type") == "lettres"
        mot_seul = lettres and not p.get("base") and len(plein.split()) == 1
        S.ecrire("phrases", {"_key": pid, "langue": lc, "texte": plein, "nature": "mot" if mot_seul else "phrase", "source": src,
                             "passage": None, "indice": None, "alignement": None, "version": 1, "statut": "active",
                             "relu": src == "fluens", "idV9": p["id"]})
        stats[lc]["phrases"] += 1
        typ = "mot-seul" if mot_seul else ("lettres" if lettres else "mot")
        if lettres:
            # avant/après coupent dans le mot : on garde le mot entier pour l'atelier
            mm = re.search(r"(\S*)\[([^\]]+)\](\S*)", p["texte"])
            mot = (mm.group(1) + mm.group(2) + mm.group(3)).strip(PONCT) if mm else reps[0]
        else:
            mot = reps[0]
        d = {"_key": pid + "-x", "type": typ, "langue": lc, "phrase": pid, "avant": avant, "apres": apres, "mot": mot,
             "reponses": reps, "indice": "" if lettres else graphemes(reps[0])[0], "rd": 350, "n": 0, "pertinence": 0,
             "surpriseTrou": None, "version": 1, "auteur": "import", "source": src, "statut": "actif", "etiquettes": [],
             "relu": False, "idV9": p["id"]}
        if mot_seul:
            d["score"] = depart_mot_seul(rng)
            d["d0"] = 400
            S.ecrire("exercices", d)
            stats[lc]["mot-seul"] += 1
        else:
            exercices_par_langue[lc].append((d, p["d0"]))
        for t in trad_v9[p["id"]]:
            S.ecrire("traductions", {"phrase": pid, "langue": t["langue"], "texte": t["texte"], "par": t.get("par", "corpus"),
                                     "statut": "source", "relu": t.get("par") not in ("claude", "claude-non-relu")})
            stats[lc]["traductions"] += 1

    # ---------- 3. fluens (breton) ----------
    if not os.path.exists(a.fluens):
        print(f"attention : {a.fluens} absent, fluens sauté", file=sys.stderr)
    fl_phr = [json.loads(l) for l in open(a.fluens, encoding="utf-8")] if os.path.exists(a.fluens) else []
    br_textes = [x["texte"] for x in fl_phr]
    lg_br = Langue(br_textes)
    rangs = {x["id"]: k for k, x in enumerate(fl_phr)}
    for x in fl_phr:
        t = x["texte"].strip()
        if x.get("type") == "mot" or t in textes_v9:
            continue
        pid = "fluens-" + x["id"]
        S.ecrire("phrases", {"_key": pid, "langue": "br", "texte": t, "nature": "phrase", "source": "fluens", "lecon": x.get("lecon"),
                             "passage": None, "indice": None, "alignement": None, "version": 1, "statut": "active", "relu": True})
        stats["br"]["phrases"] += 1
        if len(mots(t)) < 3:
            continue
        tr = lg_br.trou(t)
        if not tr:
            continue
        d = exercice_mot(pid + "-x", "br", pid, tr, "fluens", extra={"lecon": x.get("lecon")})
        exercices_par_langue["br"].append((d, 950 + 850 * rangs[x["id"]] / len(fl_phr)))
    lexiques["br"] = (lg_br, {w for w in lg_br.freq if est_mot(w)} | (lexiques.get("br", (None, set()))[1]))

    # ---------- 4. Ukrainien synthétique ----------
    if a.ukrainien:
        f = os.path.join(a.ukrainien, "phrases-1500.json")
        if os.path.exists(f):
            for k, x in enumerate(json.load(open(f, encoding="utf-8")), 1):
                m = re.match(r"^(.*)\[([^\]]+)\](.*)$", x["texte"], re.S)
                if not m:
                    continue
                pid = f"uk-syn1500-{k:03d}"
                plein = m.group(1) + m.group(2).split("|")[0] + m.group(3)
                S.ecrire("phrases", {"_key": pid, "langue": "uk", "texte": plein, "nature": "phrase", "source": "synthetique-claude",
                                     "passage": None, "indice": None, "alignement": None, "version": 1, "statut": "active",
                                     "relu": False, "aRelire": True})
                reps = m.group(2).split("|")
                S.ecrire("exercices", {"_key": pid + "-x", "type": "mot", "langue": "uk", "phrase": pid, "avant": m.group(1), "apres": m.group(3),
                                       "mot": reps[0], "reponses": reps, "indice": graphemes(reps[0])[0],
                                       "score": arr5(1500 + rng.uniform(-100, 100)), "d0": 1500, "rd": 350, "n": 0, "pertinence": 0,
                                       "surpriseTrou": None, "version": 1, "auteur": "claude", "source": "synthetique-claude",
                                       "statut": "actif", "etiquettes": x.get("etiquettes", []), "relu": False, "aRelire": True})
                stats["uk"]["synthetique-1500"] += 1
                if x.get("fr"):
                    S.ecrire("traductions", {"phrase": pid, "langue": "fr", "texte": x["fr"], "par": "claude", "statut": "source", "relu": False})

    # ---------- 5. Difficultés de départ des phrases (rang → 900–1100, ± 100, borné à 800–1200) ----------
    for lc, L in exercices_par_langue.items():
        L.sort(key=lambda e: e[1])
        nmax = max(1, len(L) - 1)
        for k, (d, _) in enumerate(L):
            d["d0"] = round(900 + 200 * k / nmax)
            d["score"] = depart_phrase(d["d0"], rng)
            S.ecrire("exercices", d)
            stats[lc][d["type"]] += 1

    # ---------- 6. Mots seuls (niveau 400) ----------
    prog = {}
    if a.ukrainien and os.path.exists(os.path.join(a.ukrainien, "progression-mots.json")):
        prog = json.load(open(os.path.join(a.ukrainien, "progression-mots.json"), encoding="utf-8"))
    for lc, (lg, lexique) in lexiques.items():
        flores = next((f for f in fichiers if code_court(f) == lc), None)
        if flores in SANS_ESPACES or lc == "ta":   # le tamoul garde les mots seuls de la v9 (mots-ta.json, relus en partie)
            continue
        liste = None
        if lc == "uk" and prog.get("mots_seuls"):
            liste = [x["mot"] for x in prog["mots_seuls"]]
        docs = mots_seuls(lc, lg, lexique, rng, len(liste) if liste else a.mots_seuls, liste=liste,
                          source="synthetique-claude" if liste else ("belebele" if lc != "br" else "fluens"))
        fr = {x["mot"]: x for x in prog.get("mots_seuls", [])} if liste else {}
        for d in docs:
            if d["mot"] in fr:
                d["traductionFr"] = fr[d["mot"]].get("fr")
                d["palier"] = fr[d["mot"]].get("palier")
                S.ecrire("traductions", {"exercice": d["_key"], "langue": "fr", "texte": fr[d["mot"]]["fr"], "par": "claude",
                                         "statut": "source", "relu": False})
            S.ecrire("exercices", d)
            stats[lc]["mot-seul"] += 1
    if a.ukrainien:
        f = os.path.join(a.ukrainien, "notes.json")
        if os.path.exists(f):
            for k, n in enumerate(json.load(open(f, encoding="utf-8")), 1):
                n = dict(n)
                n["_key"] = f"uk-note-{k:03d}"
                n["langue"] = "uk"
                n["source"] = "synthetique-claude"
                n["aRelire"] = True
                S.ecrire("notes", n)
                S.ecrire("lemmes", {"_key": "uk-" + h8(n["lemme"]), "langue": "uk", "lemme": n["lemme"], "formes": n.get("formes", [])})
                S.ecrire("explique", {"_from": f"notes/{n['_key']}", "_to": "lemmes/uk-" + h8(n["lemme"])})
                stats["uk"]["notes"] += 1
    S.fermer()
    json.dump({"compte": S.compte, "langues": stats}, open(os.path.join(a.sortie, "stats.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1, sort_keys=True)
    print(json.dumps(S.compte, ensure_ascii=False), file=sys.stderr)


if __name__ == "__main__":
    main()
