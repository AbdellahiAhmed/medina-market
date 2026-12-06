"""Espace client : POST /api/commandes, GET /api/moi/commandes.
Les requêtes MongoDB sont dans requetes/commandes.py."""
import math
from datetime import datetime, timezone

from flask import Blueprint, current_app, g, jsonify, request

from outils.prix import arrondi, prix_actuel
from requetes import commandes
from outils.sessions import exiger
from outils.validation import ErreurHttp, choix, identifiant, nombre, objet_json, pagination

MODES_PAIEMENT = ["carte_bancaire", "e-dinar", "virement", "paiement_a_la_livraison"]
TRANSPORTEURS = ["Aramex", "First Delivery", "Intigo", "Rapid-Poste"]
TAILLES = ["XS", "S", "M", "L", "XL", "XXL"]
SEUIL_LIVRAISON_OFFERTE = 150  # règle observée dans les commandes existantes
FRAIS_LIVRAISON = 8
MAX_LIGNES = 10

bp = Blueprint("commandes", __name__)


def lire_lignes(valeur):
    if not isinstance(valeur, list) or not 0 < len(valeur) <= MAX_LIGNES:
        raise ErreurHttp(400, f"lignes doit être un tableau de 1 à {MAX_LIGNES} éléments")
    vues = set()
    lignes = []
    for i, ligne in enumerate(valeur):
        if not isinstance(ligne, dict):
            raise ErreurHttp(400, f"lignes[{i}] doit être un objet")
        lue = {
            "produit_id": identifiant(ligne.get("produit_id"), f"lignes[{i}].produit_id"),
            "quantite": nombre(ligne.get("quantite"), f"lignes[{i}].quantite", min=1, max=20, entier=True),
            "taille": choix(ligne.get("taille"), f"lignes[{i}].taille", TAILLES),
        }
        if lue["quantite"] is None:
            raise ErreurHttp(400, f"lignes[{i}].quantite est obligatoire")
        cle = (lue["produit_id"], lue["taille"])
        if cle in vues:
            raise ErreurHttp(400, "un même produit (et une même taille) ne peut apparaître qu'une fois")
        vues.add(cle)
        lignes.append(lue)
    return lignes


@bp.post("/commandes")
@exiger("client")
def passer_commande():
    db = current_app.db
    corps = objet_json(request.get_json())
    client_id = g.session["client_id"]  # le client vient de la session, jamais du corps
    mode_paiement = choix(corps.get("mode_paiement"), "mode_paiement", MODES_PAIEMENT)
    transporteur = choix(corps.get("transporteur"), "transporteur", TRANSPORTEURS, "Aramex")
    if not mode_paiement:
        raise ErreurHttp(400, "mode_paiement est obligatoire")
    lignes = lire_lignes(corps.get("lignes"))

    client = commandes.adresses_du_client(db, client_id)
    if not client:
        raise ErreurHttp(404, "Client introuvable")

    # Contrôles qui ne dépendent pas du stock : produit actif, taille cohérente.
    par_id = {p["_id"]: p for p in commandes.produits_commandes(db, [l["produit_id"] for l in lignes])}
    for ligne in lignes:
        produit = par_id.get(ligne["produit_id"])
        if not produit or not produit.get("actif"):
            raise ErreurHttp(404, f"Produit {ligne['produit_id']} introuvable ou retiré de la vente")
        tailles = [v.get("taille") for v in produit.get("variantes") or []]
        if tailles and not ligne["taille"]:
            raise ErreurHttp(400, f"Choisissez une taille pour « {produit['nom']} »")
        if ligne["taille"] and ligne["taille"] not in tailles:
            raise ErreurHttp(400, f"La taille {ligne['taille']} n'existe pas pour « {produit['nom']} »")

    # Réservation du stock, ligne par ligne (U6). En cas d'échec, on rend ce qui a été pris.
    reservees = []
    try:
        lignes_commande = []
        for ligne in lignes:
            produit = commandes.reserver_stock(db, ligne["produit_id"], ligne["quantite"], ligne["taille"])
            if not produit:
                taille = f" en taille {ligne['taille']}" if ligne["taille"] else ""
                raise ErreurHttp(409, f"Stock insuffisant pour « {par_id[ligne['produit_id']]['nom']} »{taille}")
            reservees.append(ligne)
            lignes_commande.append({
                "produit_id": produit["_id"], "sku": produit["sku"], "nom": produit["nom"],
                "categorie": produit["categorie"], "vendeur_id": produit["vendeur_id"],
                **({"taille": ligne["taille"]} if ligne["taille"] else {}),
                "quantite": ligne["quantite"], "prix_unitaire": prix_actuel(produit),
            })

        maintenant = datetime.now(timezone.utc)
        sous_total = arrondi(sum(l["prix_unitaire"] * l["quantite"] for l in lignes_commande))
        frais = 0 if sous_total >= SEUIL_LIVRAISON_OFFERTE else FRAIS_LIVRAISON
        adresse = next((a for a in client["adresses"] if a.get("par_defaut")), client["adresses"][0])
        commande = {
            "numero": commandes.prochain_numero(db, maintenant),
            "client_id": client_id,
            "date_commande": maintenant,
            "lignes": lignes_commande,
            "sous_total": sous_total,
            "frais_livraison": frais,
            "montant_total": arrondi(sous_total + frais),
            "statut": "en_attente",
            "historique_statuts": [{"statut": "en_attente", "date": maintenant}],
            "paiement": {"mode": mode_paiement},
            "livraison": {
                "adresse": {k: adresse.get(k) for k in ("rue", "ville", "gouvernorat", "code_postal")},
                "transporteur": transporteur,
            },
        }
        commande["_id"] = commandes.inserer_commande(db, commande)
    except Exception:
        for ligne in reservees:
            commandes.rendre_stock(db, ligne["produit_id"], ligne["quantite"], ligne["taille"])
        raise

    reponse = jsonify(commande)
    reponse.status_code = 201
    reponse.headers["Location"] = "/api/moi/commandes"
    return reponse


@bp.get("/moi/commandes")
@exiger("client")
def mes_commandes():
    page, limite, saut = pagination(request.args, limite_par_defaut=10, limite_max=50)
    liste, total = commandes.commandes_du_client(current_app.db, g.session["client_id"], saut, limite)
    return jsonify(commandes=liste, page=page, limite=limite, total=total, pages=math.ceil(total / limite))
