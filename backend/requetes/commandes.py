# Requêtes de l'espace client : passer une commande, voir ses commandes.

from pymongo import ReturnDocument


# Les adresses du client (la commande est livrée à son adresse par défaut).
def adresses_du_client(db, client_id):
    return db.clients.find_one({"_id": client_id}, {"adresses": 1})


# Les produits du panier, pour vérifier qu'ils sont en vente et que la taille existe.
def produits_commandes(db, produit_ids):
    return list(db.produits.find({"_id": {"$in": produit_ids}}, {"actif": 1, "nom": 1, "variantes": 1}))


# U6 : retirer la quantité du stock total, et de la taille choisie, en une seule requête.
# Le filtre vérifie qu'il reste assez de stock : si deux clients achètent la dernière
# pièce en même temps, un seul réussit. Renvoie None si le stock est insuffisant.
def reserver_stock(db, produit_id, quantite, taille=None):
    if taille:
        filtre = {"_id": produit_id, "actif": True, "stock": {"$gte": quantite},
                  "variantes": {"$elemMatch": {"taille": taille, "stock": {"$gte": quantite}}}}
        mise_a_jour = {"$inc": {"stock": -quantite, "variantes.$.stock": -quantite}}
    else:
        filtre = {"_id": produit_id, "actif": True, "stock": {"$gte": quantite}}
        mise_a_jour = {"$inc": {"stock": -quantite}}
    return db.produits.find_one_and_update(
        filtre, mise_a_jour,
        projection={"sku": 1, "nom": 1, "categorie": 1, "vendeur_id": 1, "prix": 1, "promotion": 1},
        return_document=ReturnDocument.AFTER,
    )


# Remettre en stock ce qui a été réservé, si la commande échoue en cours de route.
def rendre_stock(db, produit_id, quantite, taille=None):
    if taille:
        db.produits.update_one(
            {"_id": produit_id},
            {"$inc": {"stock": quantite, "variantes.$[v].stock": quantite}},
            array_filters=[{"v.taille": taille}],
        )
    else:
        db.produits.update_one({"_id": produit_id}, {"$inc": {"stock": quantite}})


# U4 (au démarrage) : créer le compteur des commandes s'il n'existe pas,
# et le placer sur le dernier numéro déjà en base. $max ne le fait jamais reculer.
def preparer_compteur_commandes(db):
    derniere = db.commandes.find_one({}, {"numero": 1}, sort=[("numero", -1)])
    dernier_numero = 0
    if derniere:
        # "CMD-2026-009964" : les 6 derniers chiffres sont le numéro
        dernier_numero = int(derniere["numero"][-6:])
    db.compteurs.update_one({"_id": "commandes"}, {"$max": {"seq": dernier_numero}}, upsert=True)


# U4 : ajouter 1 au compteur et lire la nouvelle valeur, en une seule requête.
# Deux commandes ne peuvent donc pas recevoir le même numéro.
def prochain_numero(db, date):
    compteur = db.compteurs.find_one_and_update(
        {"_id": "commandes"},
        {"$inc": {"seq": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return f"CMD-{date.year}-{compteur['seq']:06d}"


def inserer_commande(db, commande):
    return db.commandes.insert_one(commande).inserted_id


# Les commandes du client connecté, de la plus récente à la plus ancienne.
def commandes_du_client(db, client_id, saut, limite):
    commandes = db.commandes.find(
        {"client_id": client_id},
        {"numero": 1, "date_commande": 1, "statut": 1, "montant_total": 1, "sous_total": 1,
         "frais_livraison": 1, "remise": 1, "historique_statuts": 1, "lignes": 1,
         "livraison.transporteur": 1, "livraison.date_livraison": 1, "livraison.adresse.ville": 1,
         "paiement.mode": 1},
    ).sort("date_commande", -1).skip(saut).limit(limite)
    return list(commandes), db.commandes.count_documents({"client_id": client_id})
