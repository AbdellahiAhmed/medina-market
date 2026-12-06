"""Requêtes du catalogue public : liste des produits, filtres, fiche produit, avis.

Écrans : page d'accueil (catalogue), page d'un produit.
"""

TRIS = {
    "prix_asc": [("prix", 1), ("_id", 1)],
    "prix_desc": [("prix", -1), ("_id", 1)],
    "note": [("evaluation.moyenne", -1), ("evaluation.nb_avis", -1), ("_id", 1)],
    "recent": [("date_ajout", -1), ("_id", 1)],
    "pertinence": [("score", {"$meta": "textScore"}), ("_id", 1)],
}

CARTE_PRODUIT = {
    "sku": 1, "nom": 1, "categorie": 1, "sous_categorie": 1, "prix": 1, "stock": 1,
    "tags": 1, "promotion": 1, "evaluation": 1,
}


# R1 + R3 (requetes.js) : produits actifs filtrés par catégorie, tag, fourchette de prix
# et stock, triés par prix. Les valeurs sont déjà validées par routes/catalogue.py.
def filtre_catalogue(categorie=None, tag=None, prix_min=None, prix_max=None, en_stock=False, q=None):
    filtre = {"actif": True}
    if categorie:
        filtre["categorie"] = categorie                 # R1 : { "categorie": "Artisanat", "actif": true }
    if tag:
        filtre["tags"] = tag                            # R3 : { "tags": "fait main" }
    if prix_min is not None or prix_max is not None:
        filtre["prix"] = {}                             # R3 : { "prix": { $gte: 50, $lte: 150 } }
        if prix_min is not None:
            filtre["prix"]["$gte"] = prix_min
        if prix_max is not None:
            filtre["prix"]["$lte"] = prix_max
    if en_stock:
        filtre["stock"] = {"$gt": 0}                    # R3 : { "stock": { $gt: 0 } }
    if q:
        filtre["$text"] = {"$search": q}                # recherche plein texte (index recherche_texte)
    return filtre


def lister_produits(db, filtre, tri, saut, limite):
    projection = {**CARTE_PRODUIT, "score": {"$meta": "textScore"}} if "$text" in filtre else CARTE_PRODUIT
    produits = list(db.produits.find(filtre, projection).sort(TRIS[tri]).skip(saut).limit(limite))
    total = db.produits.count_documents(filtre)
    return produits, total


# A1 (requetes.js) : nombre de produits par catégorie (ici seulement les produits actifs).
def compter_par_categorie(db):
    return list(db.produits.aggregate([
        {"$match": {"actif": True}},
        {"$group": {"_id": "$categorie", "produits": {"$sum": 1}}},
    ]))


# Tags proposés dans les filtres.
def tags_actifs(db):
    return db.produits.distinct("tags", {"actif": True})


# Fiche produit : le document complet, puis la boutique qui le vend.
def fiche_produit(db, produit_id):
    return db.produits.find_one({"_id": produit_id})


def boutique_du_produit(db, vendeur_id):
    return db.vendeurs.find_one({"_id": vendeur_id}, {"nom_boutique": 1, "certifie": 1, "adresse.ville": 1})


def produit_existe(db, produit_id):
    return db.produits.count_documents({"_id": produit_id}, limit=1) > 0


# Avis d'un produit, du plus récent au plus ancien (index avis_produit_date).
# Le $lookup vers clients vient après la pagination : au plus `limite` lectures.
def avis_du_produit(db, produit_id, saut, limite):
    avis = list(db.avis.aggregate([
        {"$match": {"produit_id": produit_id}},
        {"$sort": {"date": -1, "_id": 1}},
        {"$skip": saut},
        {"$limit": limite},
        {"$lookup": {"from": "clients", "localField": "client_id", "foreignField": "_id", "as": "client"}},
        {"$project": {
            "note": 1, "titre": 1, "commentaire": 1, "date": 1, "achat_verifie": 1, "votes_utiles": 1,
            "reponse_vendeur": 1, "auteur": {"$first": "$client.prenom"},
        }},
    ]))
    total = db.avis.count_documents({"produit_id": produit_id})
    return avis, total
