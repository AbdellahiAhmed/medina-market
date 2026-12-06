# Requêtes du catalogue public : page d'accueil et page d'un produit.

import re

# Tris proposés dans le catalogue. Le second critère (_id) départage les ex aequo :
# sans lui, un produit au même prix pourrait apparaître sur deux pages.
TRIS = {
    "prix_asc":   [("prix", 1), ("_id", 1)],
    "prix_desc":  [("prix", -1), ("_id", 1)],
    "note":       [("evaluation.moyenne", -1), ("_id", 1)],
    "recent":     [("date_ajout", -1), ("_id", 1)],
}


# R1 + R3 + R8 : les produits actifs, filtrés par catégorie, tag, prix, stock et nom.
# Exemple : { "actif": true, "categorie": "Artisanat", "prix": { $gte: 50, $lte: 150 } }
def filtre_catalogue(categorie=None, tag=None, prix_min=None, prix_max=None, en_stock=False, recherche=None):
    filtre = {"actif": True}
    if categorie:
        filtre["categorie"] = categorie
    if tag:
        filtre["tags"] = tag
    if prix_min is not None and prix_max is not None:
        filtre["prix"] = {"$gte": prix_min, "$lte": prix_max}
    elif prix_min is not None:
        filtre["prix"] = {"$gte": prix_min}
    elif prix_max is not None:
        filtre["prix"] = {"$lte": prix_max}
    if en_stock:
        filtre["stock"] = {"$gt": 0}
    if recherche:
        filtre["nom"] = recherche_par_nom(recherche)
    return filtre


# R8 : le nom contient le texte tapé, sans tenir compte des majuscules.
# Exemple : "kilim" donne { "nom": { $regex: "kilim", $options: "i" } }
# re.escape fait que les caractères spéciaux tapés, comme ( . *, sont cherchés comme du texte normal.
def recherche_par_nom(texte):
    return {"$regex": re.escape(texte), "$options": "i"}


# R1 : la page du catalogue, triée et paginée, et le nombre total de produits.
def lister_produits(db, filtre, tri, saut, limite):
    produits = db.produits.find(
        filtre,
        {"sku": 1, "nom": 1, "categorie": 1, "sous_categorie": 1, "prix": 1, "stock": 1,
         "tags": 1, "promotion": 1, "evaluation": 1},
    ).sort(TRIS[tri]).skip(saut).limit(limite)
    return list(produits), db.produits.count_documents(filtre)


# A1 : le nombre de produits actifs par catégorie.
def compter_par_categorie(db):
    return list(db.produits.aggregate([
        {"$match": {"actif": True}},
        {"$group": {"_id": "$categorie", "produits": {"$sum": 1}}},
    ]))


# Les tags des produits actifs (liste du filtre « Tag »).
def tags_actifs(db):
    return db.produits.distinct("tags", {"actif": True})


# La fiche d'un produit.
def fiche_produit(db, produit_id):
    return db.produits.find_one({"_id": produit_id})


# La boutique qui vend le produit.
def boutique_du_produit(db, vendeur_id):
    return db.vendeurs.find_one({"_id": vendeur_id}, {"nom_boutique": 1, "certifie": 1, "adresse.ville": 1})


def produit_existe(db, produit_id):
    return db.produits.count_documents({"_id": produit_id}) > 0


# Les avis d'un produit, du plus récent au plus ancien, avec le prénom de l'auteur.
def avis_du_produit(db, produit_id, saut, limite):
    avis = db.avis.aggregate([
        {"$match": {"produit_id": produit_id}},
        {"$sort": {"date": -1}},
        {"$skip": saut},
        {"$limit": limite},
        {"$lookup": {"from": "clients", "localField": "client_id", "foreignField": "_id", "as": "client"}},
        {"$project": {"note": 1, "titre": 1, "commentaire": 1, "date": 1, "achat_verifie": 1,
                      "votes_utiles": 1, "reponse_vendeur": 1, "auteur": {"$first": "$client.prenom"}}},
    ])
    return list(avis), db.avis.count_documents({"produit_id": produit_id})
