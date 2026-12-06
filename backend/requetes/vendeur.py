# Requêtes de l'espace vendeur (/admin) : tableau de bord, produits, stock, commandes reçues.
# Le vendeur_id vient de la session et figure dans chaque filtre :
# un vendeur ne voit et ne modifie que ses propres données.

from datetime import datetime, timezone

from pymongo import ReturnDocument

from requetes.catalogue import recherche_par_nom


# A4 : la boutique et son taux de commission.
# La commission est calculée ensuite comme dans A4 : chiffre d'affaires × taux_commission.
def boutique(db, vendeur_id):
    return db.vendeurs.find_one(
        {"_id": vendeur_id},
        {"nom_boutique": 1, "taux_commission": 1, "certifie": 1, "adresse.ville": 1},
    )


# A2 : le chiffre d'affaires de chaque mois de l'année (commandes livrées),
# en ne comptant que les lignes de ce vendeur.
def chiffre_affaires_mensuel(db, vendeur_id, annee):
    debut = datetime(annee, 1, 1, tzinfo=timezone.utc)
    fin = datetime(annee + 1, 1, 1, tzinfo=timezone.utc)
    return list(db.commandes.aggregate([
        {"$match": {"statut": "livree", "date_commande": {"$gte": debut, "$lt": fin}, "lignes.vendeur_id": vendeur_id}},
        {"$unwind": "$lignes"},
        {"$match": {"lignes.vendeur_id": vendeur_id}},
        {"$group": {
            "_id": {"$month": "$date_commande"},
            "chiffreAffaires": {"$sum": {"$multiply": ["$lignes.prix_unitaire", "$lignes.quantite"]}},
            "commandes": {"$addToSet": "$_id"},
        }},
        {"$project": {
            "_id": 0,
            "mois": "$_id",
            "chiffreAffaires": {"$round": ["$chiffreAffaires", 2]},
            "commandes": {"$size": "$commandes"},
        }},
    ]))


# A3 : les 10 produits du vendeur les plus vendus dans l'année, en quantité
# (sans les commandes annulées ou retournées).
def meilleures_ventes(db, vendeur_id, annee):
    debut = datetime(annee, 1, 1, tzinfo=timezone.utc)
    fin = datetime(annee + 1, 1, 1, tzinfo=timezone.utc)
    return list(db.commandes.aggregate([
        {"$match": {"statut": {"$nin": ["annulee", "retournee"]}, "date_commande": {"$gte": debut, "$lt": fin},
                    "lignes.vendeur_id": vendeur_id}},
        {"$unwind": "$lignes"},
        {"$match": {"lignes.vendeur_id": vendeur_id}},
        {"$group": {
            "_id": "$lignes.produit_id",
            "nom": {"$first": "$lignes.nom"},
            "categorie": {"$first": "$lignes.categorie"},
            "quantite": {"$sum": "$lignes.quantite"},
            "chiffreAffaires": {"$sum": {"$multiply": ["$lignes.prix_unitaire", "$lignes.quantite"]}},
        }},
        {"$sort": {"quantite": -1, "chiffreAffaires": -1}},  # à quantité égale, le plus gros chiffre d'affaires d'abord
        {"$limit": 10},
        {"$set": {"chiffreAffaires": {"$round": ["$chiffreAffaires", 2]}}},
    ]))


# La note moyenne par catégorie, pondérée par le nombre d'avis de chaque produit.
# Elle utilise le champ produits.evaluation (A12 vérifie que ce champ est juste).
def notes_par_categorie(db, vendeur_id):
    return list(db.produits.aggregate([
        {"$match": {"vendeur_id": vendeur_id, "evaluation.nb_avis": {"$gt": 0}}},
        {"$group": {
            "_id": "$categorie",
            "points": {"$sum": {"$multiply": ["$evaluation.moyenne", "$evaluation.nb_avis"]}},
            "avis": {"$sum": "$evaluation.nb_avis"},
        }},
        {"$project": {
            "_id": 0,
            "categorie": "$_id",
            "avis": 1,
            "points": 1,
            "note": {"$round": [{"$divide": ["$points", "$avis"]}, 2]},
        }},
        {"$sort": {"note": -1}},
    ]))


# L'état du catalogue : nombre de produits, actifs, en rupture, en stock faible (moins de 5).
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
    if resultat:
        return resultat[0]
    return {"produits": 0, "actifs": 0, "ruptures": 0, "stockFaible": 0}


# Les produits du vendeur, les ruptures de stock en premier.
# La recherche par nom est la même que dans le catalogue (R8).
def produits_du_vendeur(db, vendeur_id, recherche, saut, limite):
    filtre = {"vendeur_id": vendeur_id}
    if recherche:
        filtre["nom"] = recherche_par_nom(recherche)
    produits = db.produits.find(
        filtre,
        {"sku": 1, "nom": 1, "categorie": 1, "sous_categorie": 1, "prix": 1, "promotion": 1,
         "stock": 1, "actif": 1, "variantes": 1, "evaluation": 1},
    ).sort([("stock", 1), ("nom", 1)]).skip(saut).limit(limite)
    return list(produits), db.produits.count_documents(filtre)


# Modifier le stock d'un produit. Renvoie None si le produit n'est pas à ce vendeur
# ou si la taille ne correspond pas.
def modifier_stock(db, vendeur_id, produit_id, stock, taille=None):
    projection = {"sku": 1, "nom": 1, "stock": 1, "variantes": 1}

    if taille:
        # Produit avec tailles : on change le stock de la taille, puis le stock total
        # devient la somme des tailles. Les deux étapes se font dans la même requête.
        return db.produits.find_one_and_update(
            {"_id": produit_id, "vendeur_id": vendeur_id, "variantes.taille": taille},
            [
                {"$set": {"variantes": {"$map": {
                    "input": "$variantes",
                    "as": "v",
                    "in": {"$cond": [
                        {"$eq": ["$$v.taille", taille]},
                        {"$mergeObjects": ["$$v", {"stock": stock}]},
                        "$$v",
                    ]},
                }}}},
                {"$set": {"stock": {"$sum": "$variantes.stock"}}},
            ],
            projection=projection,
            return_document=ReturnDocument.AFTER,
        )

    # Produit simple (sans tailles) : on remplace le stock.
    return db.produits.find_one_and_update(
        {"_id": produit_id, "vendeur_id": vendeur_id, "variantes.taille": {"$exists": False}},
        {"$set": {"stock": stock}},
        projection=projection,
        return_document=ReturnDocument.AFTER,
    )


def produit_du_vendeur_existe(db, vendeur_id, produit_id):
    return db.produits.count_documents({"_id": produit_id, "vendeur_id": vendeur_id}) > 0


# Les commandes qui contiennent au moins un produit du vendeur.
# $filter ne garde que ses lignes : il ne voit pas les articles des autres boutiques.
def commandes_recues(db, vendeur_id, saut, limite):
    commandes = db.commandes.aggregate([
        {"$match": {"lignes.vendeur_id": vendeur_id}},
        {"$sort": {"date_commande": -1}},
        {"$skip": saut},
        {"$limit": limite},
        {"$project": {
            "numero": 1,
            "date_commande": 1,
            "statut": 1,
            "historique_statuts": 1,
            "livraison.adresse.ville": 1,
            "livraison.transporteur": 1,
            "lignes": {"$filter": {"input": "$lignes", "as": "l", "cond": {"$eq": ["$$l.vendeur_id", vendeur_id]}}},
        }},
        {"$set": {"montantVendeur": {"$round": [
            {"$sum": {"$map": {"input": "$lignes", "as": "l", "in": {"$multiply": ["$$l.prix_unitaire", "$$l.quantite"]}}}},
            3,
        ]}}},
    ])
    return list(commandes), db.commandes.count_documents({"lignes.vendeur_id": vendeur_id})
