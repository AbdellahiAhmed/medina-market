"""Catalogue public : GET /api/produits, /api/meta, /api/produits/<id>, /api/produits/<id>/avis.
Les requêtes MongoDB sont dans requetes/catalogue.py."""
import math
import unicodedata

from flask import Blueprint, current_app, jsonify, request

from prix import avec_prix_actuel
from requetes import catalogue
from validation import ErreurHttp, booleen, choix, identifiant, nombre, pagination, parametre, texte

CATEGORIES = ["Alimentation", "Artisanat", "Beauté", "Maison", "Mode", "Électronique"]

bp = Blueprint("catalogue", __name__)


def _ordre_francais(mot):
    """Ordre alphabétique sans tenir compte des accents ni de la casse (« été » avec les e)."""
    sans_accents = unicodedata.normalize("NFD", mot).encode("ascii", "ignore").decode()
    return sans_accents.casefold(), mot


@bp.get("/produits")
def lister():
    args = request.args
    q = texte(parametre(args, "q"), "q", max=80)
    categorie = choix(parametre(args, "categorie"), "categorie", CATEGORIES)
    tag = texte(parametre(args, "tag"), "tag", max=40)
    prix_min = nombre(parametre(args, "prixMin"), "prixMin", min=0, max=1e6)
    prix_max = nombre(parametre(args, "prixMax"), "prixMax", min=0, max=1e6)
    en_stock = booleen(parametre(args, "enStock"), "enStock")
    tri = choix(parametre(args, "tri"), "tri", list(catalogue.TRIS), "pertinence" if q else "prix_asc")
    page, limite, saut = pagination(args)
    if tri == "pertinence" and not q:
        raise ErreurHttp(400, "le tri par pertinence demande une recherche (q)")
    if prix_min is not None and prix_max is not None and prix_min > prix_max:
        raise ErreurHttp(400, "prixMin doit être inférieur ou égal à prixMax")

    filtre = catalogue.filtre_catalogue(categorie, tag, prix_min, prix_max, en_stock, q)
    produits, total = catalogue.lister_produits(current_app.db, filtre, tri, saut, limite)
    return jsonify(produits=[avec_prix_actuel(p) for p in produits], page=page, limite=limite,
                   total=total, pages=math.ceil(total / limite), tri=tri)


@bp.get("/meta")
def meta():
    db = current_app.db
    comptes = {c["_id"]: c["produits"] for c in catalogue.compter_par_categorie(db)}
    return jsonify(
        categories=[{"nom": nom, "produits": comptes.get(nom, 0)} for nom in CATEGORIES],
        tags=sorted(catalogue.tags_actifs(db), key=_ordre_francais),
    )


@bp.get("/produits/<produit_id>")
def fiche(produit_id):
    _id = identifiant(produit_id, "id")
    produit = catalogue.fiche_produit(current_app.db, _id)
    if not produit:
        raise ErreurHttp(404, "Produit introuvable")
    vendeur = catalogue.boutique_du_produit(current_app.db, produit.get("vendeur_id"))
    return jsonify({**avec_prix_actuel(produit), "vendeur": vendeur})


@bp.get("/produits/<produit_id>/avis")
def avis(produit_id):
    _id = identifiant(produit_id, "id")
    page, limite, saut = pagination(request.args, limite_par_defaut=5, limite_max=20)
    if not catalogue.produit_existe(current_app.db, _id):
        raise ErreurHttp(404, "Produit introuvable")
    liste, total = catalogue.avis_du_produit(current_app.db, _id, saut, limite)
    return jsonify(avis=liste, page=page, limite=limite, total=total, pages=math.ceil(total / limite))
