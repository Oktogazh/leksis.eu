#!/usr/bin/env python3
"""Couverture du corpus de l'exercice à trous, langue par langue, à partir des JSONL de construire.py.

Produit, dans --sortie, les fichiers lus par le tableau de bord de suivi des données :
  langues.csv      une ligne par langue apprise : phrases, passages, alignements, exercices par type, traductions, notes, sources
  sources.csv      une ligne par source : licence, où elle vit (téléchargeable ou hors dépôt), phrases, exercices
  difficultes.csv  répartition des difficultés de départ (d0) par type d'exercice, par tranches de 50 points

Usage (lancer avec -I) :
  python3 -I apps/elo-api/import/couverture.py --import data/elo/import --sortie data/elo/couverture
"""
import argparse, collections, csv, json, os

OU = {
    "belebele": "téléchargeable (dl.fbaipublicfiles.com)",
    "fluens": "hors dépôt (sources privées)",
    "corpus-v9": "hors dépôt (sources privées)",
    "synthetique-claude": "hors dépôt (sources privées)",
}


def lignes(chemin):
    if not os.path.exists(chemin):
        return
    with open(chemin, encoding="utf-8") as f:
        for l in f:
            if l.strip():
                yield json.loads(l)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--import", dest="imp", required=True)
    ap.add_argument("--sortie", required=True)
    a = ap.parse_args()
    os.makedirs(a.sortie, exist_ok=True)

    L = collections.defaultdict(lambda: collections.Counter())
    variante, sources_l = {}, collections.defaultdict(set)
    passages = collections.defaultdict(set)
    src_phr, src_ex = collections.Counter(), collections.Counter()
    for p in lignes(os.path.join(a.imp, "phrases.jsonl")):
        lc = p["langue"]
        L[lc]["phrases"] += 1
        if p.get("flores"):
            variante[lc] = p["flores"]
        if p.get("passage"):
            passages[lc].add(p["passage"])
        if p.get("alignement") or p.get("cleAlignement"):
            L[lc]["alignees"] += 1
        sources_l[lc].add(p.get("source", "?"))
        src_phr[p.get("source", "?")] += 1
    for e in lignes(os.path.join(a.imp, "alignee.jsonl")):
        lc = (e.get("_from", "").split("/")[-1].split("-")[0])
        if lc:
            L[lc]["aretes"] += 1
    bins = collections.Counter()
    for x in lignes(os.path.join(a.imp, "exercices.jsonl")):
        lc = x["langue"]
        L[lc]["ex_" + x["type"].replace("-", "_")] += 1
        L[lc]["exercices"] += 1
        if x.get("relu"):
            L[lc]["relus"] += 1
        src_ex[x.get("source", "?")] += 1
        d0 = x.get("d0")
        if isinstance(d0, (int, float)):
            bins[(x["type"], int(d0 // 50 * 50))] += 1
    for t in lignes(os.path.join(a.imp, "traductions.jsonl")):
        L[t["langue"]]["traductions"] += 1
    for n in lignes(os.path.join(a.imp, "notes.jsonl")):
        L[n.get("langue", "uk")]["notes"] += 1

    champs = ["code", "variante", "ecriture", "phrases", "passages", "alignees", "ex_mot", "ex_mot_seul", "ex_lettres",
              "ex_passage", "exercices", "relus", "traductions", "notes", "sources", "sans_exercices"]
    with open(os.path.join(a.sortie, "langues.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=champs)
        w.writeheader()
        for lc in sorted(L, key=lambda k: (-L[k]["exercices"], k)):
            c, v = L[lc], variante.get(lc, "")
            w.writerow({"code": lc, "variante": v, "ecriture": v.split("_")[1] if "_" in v else "",
                        "phrases": c["phrases"], "passages": len(passages[lc]), "alignees": c["aretes"],
                        "ex_mot": c["ex_mot"], "ex_mot_seul": c["ex_mot_seul"], "ex_lettres": c["ex_lettres"],
                        "ex_passage": c["ex_passage"], "exercices": c["exercices"], "relus": c["relus"],
                        "traductions": c["traductions"], "notes": c["notes"],
                        "sources": ";".join(sorted(sources_l[lc])), "sans_exercices": "oui" if c["exercices"] == 0 else "non"})

    with open(os.path.join(a.sortie, "sources.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["source", "nom", "licence", "ou", "phrases", "exercices"])
        w.writeheader()
        for s in lignes(os.path.join(a.imp, "sources.jsonl")):
            k = s["_key"]
            w.writerow({"source": k, "nom": s.get("nom", ""), "licence": s.get("licence", ""), "ou": OU.get(k, ""),
                        "phrases": src_phr[k], "exercices": src_ex[k]})

    with open(os.path.join(a.sortie, "difficultes.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["type", "d0", "exercices"])
        for (t, b), n in sorted(bins.items()):
            w.writerow([t, b, n])
    print(json.dumps({"langues": len(L), "sources": len(src_phr)}))


if __name__ == "__main__":
    main()
