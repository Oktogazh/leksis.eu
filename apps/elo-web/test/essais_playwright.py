#!/usr/bin/env python3
"""Essais Playwright du front en ligne, contre un serveur de développement qui tourne déjà :
    ELO_AUTH_SIMULEE=1 ELO_SERVIR_WEB=1 npm run dev        (API + front sur http://localhost:8787, base ArangoDB `elo` chargée)
    python3 apps/elo-web/test/essais_playwright.py [--url http://localhost:8787] [--captures dossier]

Deux formats : mobile 390×844 et bureau 1280×800, Chrome (/usr/bin/google-chrome --no-sandbox).
Parcours : accueil (langue, langue apprise, niveau très débutant) → une partie → mode détails → « Comment ça marche » (simulateur)
→ atelier (DID administrateur simulé : liste, correction mineure) → export → hors ligne (réponse mise en file puis envoyée).
"""
import argparse, json, os, sys, time, urllib.request
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--url", default=os.environ.get("ELO_URL", "http://localhost:8787"))
ap.add_argument("--captures", default="")
ap.add_argument("--did-admin", default=os.environ.get("ELO_DID_ADMIN", ""))
a = ap.parse_args()
echecs = []


def verifier(cond, msg):
    print(("ok   " if cond else "ÉCHEC ") + msg)
    if not cond:
        echecs.append(msg)


def capture(page, nom):
    if a.captures:
        os.makedirs(a.captures, exist_ok=True)
        page.screenshot(path=os.path.join(a.captures, nom + ".png"), full_page=False)


def repondre(page):
    """Répond faux à l'exercice affiché, puis encore faux au second temps éventuel (« presque » ou traduction), jusqu'à « Continuer »."""
    page.wait_for_selector("#saisie", timeout=15000)
    for _ in range(4):
        avant = page.eval_on_selector("#retour", "e=>e.textContent")
        if page.query_selector("#saisie"):
            page.fill("#saisie", "ъ")
        page.click("#valider")
        page.wait_for_function("a=>document.querySelector('#retour').textContent!==a", arg=avant, timeout=15000)
        page.wait_for_timeout(300)
        if page.eval_on_selector("#valider", "b=>b.dataset.k") == "suivante":
            break
    return page.eval_on_selector("#valider", "b=>b.dataset.k")


def parcours(p, nom, largeur, hauteur, mobile):
    nav = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = nav.new_context(viewport={"width": largeur, "height": hauteur}, is_mobile=mobile, has_touch=mobile, locale="fr-FR")
    page = ctx.new_page()
    erreurs = []
    page.on("pageerror", lambda e: erreurs.append(str(e)))
    page.on("console", lambda m: erreurs.append(m.text) if m.type == "error" and "ERR_INTERNET_DISCONNECTED" not in m.text else None)
    page.goto(a.url)
    # accueil : langue parlée, langue apprise, niveau
    page.wait_for_selector("#accueil:not([hidden]) .liste button")
    capture(page, f"{nom}-1-accueil")
    page.click("#accueil .liste button:has-text('Français')")
    page.wait_for_selector("#accueil .liste button:has-text('Українська')")
    # Le pli « autres langues » n'existe que si la base en contient au-delà des langues principales (import complet).
    n_langues = len(json.load(urllib.request.urlopen(a.url + "/api/langues"))["apprises"])
    if n_langues > 6:
        verifier(page.query_selector(".autres-langues") is not None, f"[{nom}] les langues de Belebele sont proposées (repliées)")
    else:
        print(f"saut [{nom}] pli des autres langues : seulement {n_langues} langues en base (import partiel)")
    page.click("#accueil .liste button:has-text('Українська')")
    page.wait_for_selector("#accueil .liste button:has-text('Très débutant')")
    capture(page, f"{nom}-2-niveaux")
    verifier(page.locator("#accueil .liste button").count() == 5, f"[{nom}] cinq niveaux, dont 400")
    page.click("#accueil .liste button:has-text('Très débutant')")
    page.wait_for_selector("#saisie", timeout=15000)
    capture(page, f"{nom}-3-mot-seul")
    verifier(page.eval_on_selector("#phrase", "e=>e.classList.contains('lettres')"), f"[{nom}] niveau 400 : un exercice de lettres ou un mot seul")
    verifier(page.is_visible("#clavier"), f"[{nom}] clavier virtuel ukrainien affiché")
    # mode détails
    page.click(".onglets button[data-ecran=reglages]")
    page.check("#mode-details")
    page.click(".onglets button[data-ecran=pratique]")
    fin = repondre(page)
    page.wait_for_selector(".details-partie", timeout=15000)
    capture(page, f"{nom}-4-details")
    txt = page.inner_text(".details-partie")
    verifier("Réussite prédite" in txt and "bit" in txt and "K effectif" in txt and "RD" in txt, f"[{nom}] mode détails : E prédit, RD, K effectif, surprise en bits")
    verifier(fin == "suivante", f"[{nom}] la partie se termine (bouton Continuer)")
    page.click("#valider")
    page.wait_for_selector("#saisie", timeout=15000)
    # comment ça marche
    page.click(".onglets button[data-ecran=comment]")
    page.wait_for_selector("#simulateur .details-partie")
    page.wait_for_selector("#doc-algo h2", timeout=10000)
    sim = page.inner_text("#simulateur .details-partie")
    verifier("1000 → 61" in sim, f"[{nom}] simulateur : exercice 1000 → ~613 dans l'exemple du plan")
    verifier("Shannon" in page.inner_text("#doc-algo") and "85 %" in page.inner_text("#doc-algo"), f"[{nom}] documentation : Shannon, règle des 85 %")
    capture(page, f"{nom}-5-comment")
    # atelier
    page.click(".onglets button[data-ecran=atelier]")
    page.wait_for_selector("#at-etat")
    if a.did_admin:
        page.click("#e-atelier details summary")
        page.fill("#at-did", a.did_admin)
        page.click("#e-atelier button:has-text('Utiliser ce DID')")
        page.wait_for_selector("#at-liste table tr:nth-child(2)", timeout=15000)
        verifier("administrateur" in page.inner_text("#at-etat"), f"[{nom}] atelier : accès administrateur par DID validé (simulé)")
        page.click("#at-liste table tr:nth-child(2) button")
        page.fill(".at-form input[name=reps]", "варіант-" + nom)
        page.click(".at-form button[type=submit]")
        page.wait_for_selector("#at-zone .merci", timeout=10000)
        verifier("appliquée" in page.inner_text("#at-zone"), f"[{nom}] atelier : correction mineure appliquée")
        capture(page, f"{nom}-6-atelier")
    else:
        page.wait_for_function("document.querySelector('#at-etat').textContent.length>0", timeout=10000)
        verifier(page.inner_text("#at-etat") != "", f"[{nom}] atelier : affiché (sans DID : accès par le niveau ou refus)")
    # export
    page.click(".onglets button[data-ecran=reglages]")
    with page.expect_download() as dl:
        page.click("#exporter")
    d = json.load(open(dl.value.path(), encoding="utf-8"))
    verifier(d.get("format") == "elo.leksis.eu/export" and d["local"]["secret"] and d["serveur"]["parties"], f"[{nom}] export : secret local et parties du serveur")
    # hors ligne : réponse mise en file, envoyée au retour du réseau
    page.click(".onglets button[data-ecran=pratique]")
    page.wait_for_selector("#saisie", timeout=15000)
    if page.eval_on_selector("#valider", "b=>b.dataset.k") == "suivante":
        page.click("#valider")
    page.wait_for_timeout(1500)  # la réserve se remplit après une partie close
    ctx.set_offline(True)
    page.evaluate("window.dispatchEvent(new Event('offline'))")
    if page.eval_on_selector("#valider", "b=>b.dataset.k") == "suivante":
        page.click("#valider")
    page.wait_for_selector("#saisie", timeout=15000)
    page.fill("#saisie", "ъ")
    page.click("#valider")
    page.wait_for_function("document.querySelector('#retour').textContent.length>0", timeout=10000)
    hl = page.inner_text("#retour")
    verifier("hors ligne" in hl.lower() or "gardée" in hl.lower(), f"[{nom}] hors ligne : réponse gardée dans la file")
    capture(page, f"{nom}-7-hors-ligne")
    n_file = page.evaluate("JSON.parse(localStorage.getItem('elo.leksis.eu.v1')).file.length")
    ctx.set_offline(False)
    page.evaluate("window.dispatchEvent(new Event('online'))")
    page.wait_for_timeout(2500)
    n_apres = page.evaluate("JSON.parse(localStorage.getItem('elo.leksis.eu.v1')).file.length")
    verifier(n_file >= 1 and n_apres == 0, f"[{nom}] file d'attente envoyée au retour du réseau ({n_file} → {n_apres})")
    verifier(not erreurs, f"[{nom}] aucune erreur JavaScript" + (f" : {erreurs[:3]}" if erreurs else ""))
    nav.close()


with sync_playwright() as p:
    parcours(p, "mobile", 390, 844, True)
    parcours(p, "bureau", 1280, 800, False)
print(f"\n{len(echecs)} échec(s)")
sys.exit(1 if echecs else 0)
