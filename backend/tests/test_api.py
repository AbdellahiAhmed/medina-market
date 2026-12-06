"""Tests de l'API sur une base jetable (medina_test_<horodatage>), supprimée à la fin.
Prérequis : un serveur MongoDB accessible via MONGODB_URI (localhost par défaut).
Lancement : cd backend && pytest"""
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import pytest
from bson import ObjectId
from pymongo import MongoClient

from app import creer_app
from requetes.commandes import preparer_compteur_commandes
from requetes.index import creer_index

IDS = {nom: ObjectId() for nom in ("tapis", "huile", "foulard", "retire", "autre")}


@pytest.fixture(scope="module")
def db():
    client = MongoClient(os.environ.get("MONGODB_URI", "mongodb://localhost:27017"), tz_aware=True)
    base = client[f"medina_test_{int(time.time() * 1000)}"]
    base.vendeurs.insert_many([
        {"_id": "V001", "nom_boutique": "Atelier test", "taux_commission": 0.1, "contact": {"email": "atelier@test.tn"}},
        {"_id": "V002", "nom_boutique": "Autre boutique", "taux_commission": 0.08, "contact": {"email": "autre@test.tn"}},
    ])
    base.clients.insert_one({
        "_id": "C00001", "prenom": "Imen", "nom": "Bouzid", "email": "IMEN@test.tn",
        "adresses": [{"rue": "1 rue de Rome", "ville": "Tunis", "gouvernorat": "Tunis", "code_postal": "1000", "par_defaut": True}],
        "fidelite": {"niveau": "or", "points": 10},
    })
    commun = {"vendeur_id": "V001", "actif": True, "tags": [], "evaluation": {"moyenne": None, "nb_avis": 0}}
    base.produits.insert_many([
        {**commun, "_id": IDS["tapis"], "sku": "ART-1", "nom": "Tapis kilim rouge", "description": "Kilim tissé main à Kairouan",
         "categorie": "Artisanat", "prix": 400, "stock": 2, "tags": ["fait main"], "caracteristiques": {"matiere": "laine"},
         "evaluation": {"moyenne": 4.5, "nb_avis": 2}},
        {**commun, "_id": IDS["huile"], "sku": "ALI-1", "nom": "Huile d'olive bio", "description": "Huile de Sfax",
         "categorie": "Alimentation", "prix": 30, "stock": 100,
         "promotion": {"pourcentage": 10, "date_fin": datetime(2099, 1, 1, tzinfo=timezone.utc)}},
        {**commun, "_id": IDS["foulard"], "sku": "MOD-1", "nom": "Foulard en lin", "description": "Foulard léger",
         "categorie": "Mode", "prix": 60, "stock": 5, "variantes": [{"taille": "M", "stock": 2}, {"taille": "L", "stock": 3}]},
        {**commun, "_id": IDS["retire"], "sku": "MAI-1", "nom": "Lampe retirée", "description": "Hors catalogue",
         "categorie": "Maison", "prix": 80, "stock": 9, "actif": False},
        {**commun, "_id": IDS["autre"], "vendeur_id": "V002", "sku": "MAI-2", "nom": "Plat de Nabeul", "description": "Céramique",
         "categorie": "Maison", "prix": 45, "stock": 7},
    ])
    base.avis.insert_many([
        {"produit_id": IDS["tapis"], "client_id": "C00001", "note": 5, "titre": "Superbe", "date": datetime(2025, 3, 1, tzinfo=timezone.utc)},
        {"produit_id": IDS["tapis"], "client_id": "C00001", "note": 4, "titre": "Bien", "date": datetime(2025, 5, 1, tzinfo=timezone.utc)},
    ])
    creer_index(base)
    preparer_compteur_commandes(base)
    yield base
    client.drop_database(base.name)
    client.close()


@pytest.fixture(scope="module")
def app(db):
    return creer_app(db)


# Chaque « navigateur » garde son propre cookie de session.
@pytest.fixture(scope="module")
def visiteur(app):
    return app.test_client()


@pytest.fixture(scope="module")
def imen(app):
    return app.test_client()


@pytest.fixture(scope="module")
def atelier(app):
    return app.test_client()


def connexion(navigateur, email, espace):
    return navigateur.post("/api/auth/connexion", json={"email": email, "espace": espace})


def commander(navigateur, lignes):
    return navigateur.post("/api/commandes", json={"mode_paiement": "e-dinar", "lignes": lignes})


# Authentification

def test_refuse_email_inconnu_et_operateur(visiteur):
    assert connexion(visiteur, "personne@test.tn", "client").status_code == 401
    assert connexion(visiteur, {"$ne": None}, "client").status_code == 400
    assert connexion(visiteur, "pas-un-email", "client").status_code == 400
    assert visiteur.get("/api/auth/moi").json["utilisateur"] is None


def test_connexion_client_sans_casse_cookie_httponly_session_par_empreinte(imen, db):
    reponse = connexion(imen, "imen@test.tn", "client")
    assert reponse.status_code == 200
    assert reponse.json["utilisateur"]["role"] == "client"
    cookie = reponse.headers["Set-Cookie"]
    assert re.search("HttpOnly", cookie, re.I) and re.search("SameSite=Lax", cookie, re.I)
    jeton = cookie.split(";")[0].split("=", 1)[1]
    assert db.sessions.count_documents({"_id": jeton}) == 0
    assert db.sessions.count_documents({"client_id": "C00001"}) == 1


def test_connexion_vendeur_par_email_de_contact(atelier):
    reponse = connexion(atelier, "atelier@test.tn", "vendeur")
    assert reponse.status_code == 200
    assert [reponse.json["utilisateur"]["role"], reponse.json["utilisateur"]["nom"]] == ["vendeur", "Atelier test"]


def test_chaque_espace_n_accepte_que_ses_emails(visiteur):
    assert connexion(visiteur, "atelier@test.tn", "client").status_code == 401
    assert connexion(visiteur, "imen@test.tn", "vendeur").status_code == 401
    assert connexion(visiteur, "imen@test.tn", "admin").status_code == 400


def test_l_inscription_n_existe_pas(visiteur):
    assert visiteur.post("/api/auth/inscription", json={"email": "sami@test.tn"}).status_code == 404


def test_trop_d_echecs_de_connexion_429(app):
    intrus = app.test_client()
    environ = {"REMOTE_ADDR": "10.0.0.99"}
    statuts = [intrus.post("/api/auth/connexion", json={"email": f"inconnu{i}@test.tn", "espace": "client"},
                           environ_base=environ).status_code for i in range(11)]
    assert statuts[-1] == 429


# Catalogue public

def test_filtre_trie_et_masque_les_produits_retires(visiteur):
    reponse = visiteur.get("/api/produits?categorie=Artisanat&prixMin=50&tri=prix_desc")
    assert reponse.status_code == 200
    assert [p["sku"] for p in reponse.json["produits"]] == ["ART-1"]
    tous = visiteur.get("/api/produits?limite=2&tri=prix_asc").json
    assert tous["total"] == 4
    assert tous["produits"][0]["prix_actuel"] == 27


def test_recherche_par_nom_et_parametres_invalides(visiteur):
    assert visiteur.get("/api/produits?q=KIL").json["produits"][0]["sku"] == "ART-1"
    assert visiteur.get("/api/produits?q=(").json["total"] == 0
    assert visiteur.get("/api/produits?categorie=Mode&categorie=Maison").status_code == 400
    assert visiteur.get("/api/produits?prixMin=abc").status_code == 400


def test_fiche_produit_et_avis_pagines(visiteur):
    assert visiteur.get(f"/api/produits/{IDS['tapis']}").json["caracteristiques"]["matiere"] == "laine"
    assert visiteur.get("/api/produits/abc").status_code == 400
    assert visiteur.get(f"/api/produits/{ObjectId()}").status_code == 404
    corps = visiteur.get(f"/api/produits/{IDS['tapis']}/avis?limite=1").json
    assert [corps["total"], corps["avis"][0]["titre"], corps["avis"][0]["auteur"]] == [2, "Bien", "Imen"]


# Espace client

def test_visiteur_et_vendeur_ne_peuvent_pas_commander(visiteur, atelier):
    assert commander(visiteur, []).status_code == 401
    assert commander(atelier, []).status_code == 403


def test_commande_pour_le_client_connecte_meme_si_le_corps_en_designe_un_autre(imen, db):
    reponse = imen.post("/api/commandes", json={
        "client_id": "C99999", "mode_paiement": "e-dinar", "lignes": [{"produit_id": str(IDS["huile"]), "quantite": 2}],
    })
    assert reponse.status_code == 201
    assert reponse.json["client_id"] == "C00001"
    assert re.fullmatch(r"CMD-\d{4}-000001", reponse.json["numero"])
    assert [reponse.json["sous_total"], reponse.json["frais_livraison"]] == [54, 8]
    assert db.produits.find_one({"_id": IDS["huile"]})["stock"] == 98


def test_decremente_la_variante_choisie(imen, db):
    assert commander(imen, [{"produit_id": str(IDS["foulard"]), "quantite": 1, "taille": "M"}]).status_code == 201
    foulard = db.produits.find_one({"_id": IDS["foulard"]})
    assert [foulard["stock"], foulard["variantes"][0]["stock"]] == [4, 1]


def test_aucune_survente_sur_les_dernieres_pieces(app, imen, db):
    cookie = imen.get_cookie("medina_session").value

    def une_commande(_):
        navigateur = app.test_client()
        navigateur.set_cookie("medina_session", cookie)
        return commander(navigateur, [{"produit_id": str(IDS["tapis"]), "quantite": 1}]).status_code

    with ThreadPoolExecutor(max_workers=5) as pool:
        statuts = sorted(pool.map(une_commande, range(5)))
    assert statuts == [201, 201, 409, 409, 409]
    assert db.produits.find_one({"_id": IDS["tapis"]})["stock"] == 0


def test_rend_le_stock_deja_reserve_si_une_ligne_echoue(imen, db):
    reponse = commander(imen, [
        {"produit_id": str(IDS["huile"]), "quantite": 1},
        {"produit_id": str(IDS["foulard"]), "quantite": 3, "taille": "L"},
        {"produit_id": str(IDS["foulard"]), "quantite": 5, "taille": "M"},
    ])
    assert reponse.status_code == 409
    foulard = db.produits.find_one({"_id": IDS["foulard"]})
    assert db.produits.find_one({"_id": IDS["huile"]})["stock"] == 98
    assert [foulard["stock"], foulard["variantes"][1]["stock"]] == [4, 3]


def test_valide_les_lignes_de_commande(imen):
    assert commander(imen, [{"produit_id": str(IDS["foulard"]), "quantite": 1}]).status_code == 400
    assert commander(imen, [{"produit_id": str(IDS["huile"]), "quantite": 0}]).status_code == 400
    assert commander(imen, [{"produit_id": {"$ne": None}, "quantite": 1}]).status_code == 400
    assert commander(imen, [{"produit_id": str(IDS["retire"]), "quantite": 1}]).status_code == 404


def test_le_client_ne_voit_que_ses_commandes_la_plus_recente_d_abord(visiteur, imen):
    assert visiteur.get("/api/moi/commandes").status_code == 401
    reponse = imen.get("/api/moi/commandes")
    assert reponse.status_code == 200
    assert reponse.json["total"] == 4
    dates = [c["date_commande"] for c in reponse.json["commandes"]]
    assert dates == sorted(dates, reverse=True)


# Espace vendeur

def test_reserve_aux_vendeurs(visiteur, imen):
    assert visiteur.get("/api/vendeur/tableau-de-bord").status_code == 401
    assert imen.get("/api/vendeur/tableau-de-bord").status_code == 403


def test_tableau_de_bord_du_vendeur_connecte(atelier):
    reponse = atelier.get(f"/api/vendeur/tableau-de-bord?annee={datetime.now(timezone.utc).year}")
    assert reponse.status_code == 200
    corps = reponse.json
    assert corps["vendeur"]["_id"] == "V001"
    assert len(corps["chiffreAffairesMensuel"]) == 12
    assert [v["nom"] for v in corps["meilleuresVentes"][:2]] == ["Tapis kilim rouge", "Huile d'olive bio"]
    assert corps["indicateurs"]["noteMoyenne"] == 4.5
    assert corps["catalogue"]["produits"] == 4


def test_ne_liste_que_ses_produits(atelier):
    corps = atelier.get("/api/vendeur/produits").json
    assert corps["total"] == 4
    assert all(p["sku"] != "MAI-2" for p in corps["produits"])


def test_modifie_le_stock_d_un_produit_simple_refuse_celui_d_un_autre(atelier, db):
    ok = atelier.patch(f"/api/vendeur/produits/{IDS['huile']}/stock", json={"stock": 150})
    assert [ok.status_code, ok.json["stock"]] == [200, 150]
    assert atelier.patch(f"/api/vendeur/produits/{IDS['autre']}/stock", json={"stock": 0}).status_code == 404
    assert db.produits.find_one({"_id": IDS["autre"]})["stock"] == 7
    assert atelier.patch(f"/api/vendeur/produits/{IDS['huile']}/stock", json={"stock": -3}).status_code == 400


def test_modifie_une_taille_et_recalcule_le_stock_total(atelier):
    reponse = atelier.patch(f"/api/vendeur/produits/{IDS['foulard']}/stock", json={"taille": "L", "stock": 10})
    assert reponse.status_code == 200
    assert [reponse.json["stock"], reponse.json["variantes"][1]["stock"]] == [11, 10]
    assert atelier.patch(f"/api/vendeur/produits/{IDS['foulard']}/stock", json={"stock": 3}).status_code == 400


def test_commandes_recues_uniquement_ses_lignes(atelier):
    reponse = atelier.get("/api/vendeur/commandes")
    assert reponse.status_code == 200
    assert reponse.json["total"] >= 4
    assert all(l["vendeur_id"] == "V001" for c in reponse.json["commandes"] for l in c["lignes"])


# Sessions

def test_la_deconnexion_supprime_la_session(imen, db):
    assert imen.post("/api/auth/deconnexion").status_code == 204
    assert db.sessions.count_documents({"client_id": "C00001"}) == 0
    assert imen.get("/api/moi/commandes").status_code == 401


def test_index_ttl_sur_la_date_d_expiration(db):
    index = next(i for i in db.sessions.list_indexes() if i["name"] == "sessions_expiration")
    assert index["expireAfterSeconds"] == 0
