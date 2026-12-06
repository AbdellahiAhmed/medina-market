"""Requêtes de l'espace vendeur (/admin) : tableau de bord, produits, stock, commandes reçues.

Le vendeur_id vient toujours de la session et figure dans chaque filtre :
un vendeur ne peut ni lire ni modifier les données d'un autre.
"""
from datetime import datetime, timezone

from pymongo import ReturnDocument

MONTANT_LIGNE = {"$multiply": ["$lignes.prix_unitaire", "$lignes.quantite"]}  # même calcul que A4


def _periode(annee):
    return {"$gte": datetime(annee, 1, 1, tzinfo=timezone.utc), "$lt": datetime(annee + 1, 1, 1, tzinfo=timezone.utc)}


def _ses_lignes(vendeur_id):
    return [
        {"$match": {"lignes.vendeur_id": vendeur_id}},
        {"$unwind": "$lignes"},
        {"$match": {"lignes.vendeur_id": vendeur_id}},
    ]


# A4 (requetes.js) : la boutique et son taux de commission. La commission est
# ensuite calculée comme dans A4 : chiffre d'affaires × taux_commission.
def boutique(db, vendeur_id):
    return db.vendeurs.find_one(
        {"_id": vendeur_id}, {"nom_boutique": 1, "taux_commission": 1, "certifie": 1, "adresse.ville": 1},
    )


# A2 (requetes.js) : chiffre d'affaires mensuel des commandes livrées de l'année,
# limité aux lignes de ce vendeur.
def chiffre_affaires_mensuel(db, vendeur_id, annee):
    return list(db.commandes.aggregate([
        {"$match": {"statut": "livree", "date_commande": _periode(annee)}},
        *_ses_lignes(vendeur_id),
        {"$group": {"_id": {"$month": "$date_commande"}, "chiffreAffaires": {"$sum": MONTANT_LIGNE},
                    "commandes": {"$addToSet": "$_id"}}},
        {"$project": {"_id": 0, "mois": "$_id", "chiffreAffaires": {"$round": ["$chiffreAffaires", 2]},
                      "commandes": {"$size": "$commandes"}}},
    ]))


# A3 (requetes.js) : les 10 produits les plus vendus en quantité (hors annulées et retournées).
def meilleures_ventes(db, vendeur_id, annee):
    return list(db.commandes.aggregate([
        {"$match": {"statut": {"$nin": ["annulee", "retournee"]}, "date_commande": _periode(annee)}},
        *_ses_lignes(vendeur_id),
        {"$group": {
            "_id": "$lignes.produit_id",
            "nom": {"$first": "$lignes.nom"},
            "categorie": {"$first": "$lignes.categorie"},
            "quantite": {"$sum": "$lignes.quantite"},
            "chiffreAffaires": {"$sum": MONTANT_LIGNE},
        }},
        {"$sort": {"quantite": -1, "chiffreAffaires": -1}},
        {"$limit": 10},
        {"$set": {"chiffreAffaires": {"$round": ["$chiffreAffaires", 2]}}},
    ]))


# Note moyenne par catégorie, pondérée par le nombre d'avis, lue dans le champ
# dénormalisé produits.evaluation (A12 de requetes.js vérifie que ce champ est juste).
def notes_par_categorie(db, vendeur_id):
    return list(db.produits.aggregate([
        {"$match": {"vendeur_id": vendeur_id, "evaluation.nb_avis": {"$gt": 0}}},
        {"$group": {
            "_id": "$categorie",
            "points": {"$sum": {"$multiply": ["$evaluation.moyenne", "$evaluation.nb_avis"]}},
            "avis": {"$sum": "$evaluation.nb_avis"},
        }},
        {"$project": {"_id": 0, "categorie": "$_id", "avis": 1, "points": 1,
                      "note": {"$round": [{"$divide": ["$points", "$avis"]}, 2]}}},
        {"$sort": {"note": -1}},
    ]))


# État du catalogue : produits, actifs, ruptures, stock faible (comptage avec $cond, comme A11).
def etat_catalogue(db, vendeur_id):
    resultat = list(db.produits.aggregate([
        {"$match": {"vendeur_id": vendeur_id}},
        {"$group": {
            "_id": None,
            "produits": {"$sum": 1},
            "actifs": {"$sum": {"$cond": ["$actif", 1, 0]}},
            "ruptures": {"$sum": {"$cond": [{"$lte": ["$stock", 0]}, 1, 0]}},
            "stockFaible": {"$sum": {"$cond": [{"$and": [{"$gt": ["$stock", 0]}, {"$lt": ["$stock", 5]}]}, 1, 0]}},
        }},
    ]))
    return resultat[0] if resultat else {"produits": 0, "actifs": 0, "ruptures": 0, "stockFaible": 0}


# Produits du vendeur, les ruptures et stocks faibles en premier.
def produits_du_vendeur(db, vendeur_id, q, saut, limite):
    filtre = {"vendeur_id": vendeur_id}
    if q:
        filtre["$text"] = {"$search": q}
    projection = {"sku": 1, "nom": 1, "categorie": 1, "sous_categorie": 1, "prix": 1, "promotion": 1,
                  "stock": 1, "actif": 1, "variantes": 1, "evaluation": 1}
    produits = list(db.produits.find(filtre, projection).sort([("stock", 1), ("nom", 1)]).skip(saut).limit(limite))
    return produits, db.produits.count_documents(filtre)


# Modifier le stock. Produit simple : $set. Une taille : pipeline de mise à jour qui
# remplace le stock de la variante puis recalcule le stock total, en une seule requête.
# Renvoie None si le produit n'est pas à ce vendeur ou si la taille ne correspond pas.
def modifier_stock(db, vendeur_id, produit_id, stock, taille=None):
    filtre = {"_id": produit_id, "vendeur_id": vendeur_id}
    if taille:
        filtre["variantes.taille"] = taille
        mise_a_jour = [
            {"$set": {"variantes": {"$map": {
                "input": "$variantes", "as": "v",
                "in": {"$cond": [{"$eq": ["$$v.taille", taille]}, {"$mergeObjects": ["$$v", {"stock": stock}]}, "$$v"]},
            }}}},
            {"$set": {"stock": {"$sum": "$variantes.stock"}}},
        ]
    else:
        # Un produit à variantes se règle taille par taille.
        filtre["variantes"] = {"$not": {"$elemMatch": {"taille": {"$exists": True}}}}
        mise_a_jour = {"$set": {"stock": stock}}
    return db.produits.find_one_and_update(
        filtre, mise_a_jour, projection={"sku": 1, "nom": 1, "stock": 1, "variantes": 1},
        return_document=ReturnDocument.AFTER,
    )


def produit_du_vendeur_existe(db, vendeur_id, produit_id):
    return db.produits.count_documents({"_id": produit_id, "vendeur_id": vendeur_id}, limit=1) > 0


# Commandes qui contiennent au moins un produit du vendeur ; $filter ne garde que
# ses lignes, pas celles des autres boutiques (index commandes_vendeur_date).
def commandes_recues(db, vendeur_id, saut, limite):
    filtre = {"lignes.vendeur_id": vendeur_id}
    commandes = list(db.commandes.aggregate([
        {"$match": filtre},
        {"$sort": {"date_commande": -1}},
        {"$skip": saut},
        {"$limit": limite},
        {"$project": {
            "numero": 1, "date_commande": 1, "statut": 1, "historique_statuts": 1,
            "livraison.adresse.ville": 1, "livraison.transporteur": 1,
            "lignes": {"$filter": {"input": "$lignes", "as": "l", "cond": {"$eq": ["$$l.vendeur_id", vendeur_id]}}},
        }},
        {"$set": {"montantVendeur": {"$round": [{"$sum": {"$map": {
            "input": "$lignes", "as": "l", "in": {"$multiply": ["$$l.prix_unitaire", "$$l.quantite"]},
        }}}, 3]}}},
    ]))
    return commandes, db.commandes.count_documents(filtre)
