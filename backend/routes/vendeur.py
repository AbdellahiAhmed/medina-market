"""Espace vendeur (/admin dans l'interface) : tableau de bord, produits, stock, commandes reçues.
Les requêtes MongoDB sont dans requetes/vendeur.py."""
import math

from flask import Blueprint, current_app, g, jsonify, request

from outils.prix import avec_prix_actuel
from requetes import vendeur as requetes_vendeur
from outils.sessions import exiger
from outils.validation import ErreurHttp, identifiant, nombre, pagination, parametre, texte

TAILLES = ["XS", "S", "M", "L", "XL", "XXL"]

bp = Blueprint("vendeur", __name__, url_prefix="/vendeur")


@bp.before_request
@exiger("vendeur")
def reserve_aux_vendeurs():
    return None


def _arrondi2(n):
    return math.floor(n * 100 + 0.5) / 100


@bp.get("/tableau-de-bord")
def tableau_de_bord():
    db = current_app.db
    vendeur_id = g.session["vendeur_id"]
    annee = nombre(parametre(request.args, "annee"), "annee", min=2020, max=2100, entier=True, defaut=2025)

    boutique = requetes_vendeur.boutique(db, vendeur_id)
    if not boutique:
        raise ErreurHttp(404, "Vendeur introuvable")
    mensuel = requetes_vendeur.chiffre_affaires_mensuel(db, vendeur_id, annee)              # A2
    meilleures_ventes = requetes_vendeur.meilleures_ventes(db, vendeur_id, annee)           # A3
    notes = requetes_vendeur.notes_par_categorie(db, vendeur_id)
    catalogue = requetes_vendeur.etat_catalogue(db, vendeur_id)

    par_mois = {m["mois"]: m for m in mensuel}
    ca_mensuel = [par_mois.get(mois, {"mois": mois, "chiffreAffaires": 0, "commandes": 0}) for mois in range(1, 13)]
    chiffre_affaires = sum(m["chiffreAffaires"] for m in ca_mensuel)
    nb_commandes = sum(m["commandes"] for m in ca_mensuel)
    total_avis = sum(n["avis"] for n in notes)
    total_points = sum(n["points"] for n in notes)

    return jsonify(
        annee=annee,
        vendeur=boutique,
        indicateurs={
            "chiffreAffaires": _arrondi2(chiffre_affaires),
            "commandesLivrees": nb_commandes,
            "panierMoyen": _arrondi2(chiffre_affaires / nb_commandes) if nb_commandes else 0,
            "commission": _arrondi2(chiffre_affaires * boutique["taux_commission"]),        # A4
            "noteMoyenne": _arrondi2(total_points / total_avis) if total_avis else None,
            "nombreAvis": total_avis,
        },
        catalogue=catalogue,
        chiffreAffairesMensuel=ca_mensuel,
        meilleuresVentes=meilleures_ventes,
        notesParCategorie=[{k: v for k, v in n.items() if k != "points"} for n in notes],
    )


@bp.get("/produits")
def produits():
    recherche = texte(parametre(request.args, "q"), "q", max=80)
    page, limite, saut = pagination(request.args, limite_par_defaut=20, limite_max=50)
    liste, total = requetes_vendeur.produits_du_vendeur(current_app.db, g.session["vendeur_id"], recherche, saut, limite)
    return jsonify(produits=[avec_prix_actuel(p) for p in liste], page=page, limite=limite,
                   total=total, pages=math.ceil(total / limite))


@bp.patch("/produits/<produit_id>/stock")
def modifier_stock(produit_id):
    _id = identifiant(produit_id, "id")
    corps = request.get_json(silent=True) or {}
    if not isinstance(corps, dict):
        raise ErreurHttp(400, "le corps de la requête doit être un objet JSON")
    stock = nombre(corps.get("stock"), "stock", min=0, max=100000, entier=True)
    if stock is None:
        raise ErreurHttp(400, "stock est obligatoire")
    taille = texte(corps.get("taille"), "taille", max=4) if "taille" in corps else None
    if taille is not None and taille not in TAILLES:
        raise ErreurHttp(400, f"taille doit valoir : {', '.join(TAILLES)}")

    vendeur_id = g.session["vendeur_id"]
    produit = requetes_vendeur.modifier_stock(current_app.db, vendeur_id, _id, stock, taille)
    if not produit:
        if not requetes_vendeur.produit_du_vendeur_existe(current_app.db, vendeur_id, _id):
            raise ErreurHttp(404, "Produit introuvable dans votre catalogue")
        raise ErreurHttp(400, f"La taille {taille} n'existe pas pour ce produit" if taille
                         else "Ce produit a des tailles : indiquez la taille à modifier")
    return jsonify(produit)


@bp.get("/commandes")
def commandes_recues():
    page, limite, saut = pagination(request.args, limite_par_defaut=15, limite_max=50)
    liste, total = requetes_vendeur.commandes_recues(current_app.db, g.session["vendeur_id"], saut, limite)
    return jsonify(commandes=liste, page=page, limite=limite, total=total, pages=math.ceil(total / limite))
