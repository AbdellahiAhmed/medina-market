"""Requêtes de l'espace client : passer une commande, historique des commandes.

Écrans : panier / bouton « Commander » de la fiche produit, page « Mes commandes ».
"""
from pymongo import ReturnDocument

PROJECTION_LIGNE = {"sku": 1, "nom": 1, "categorie": 1, "vendeur_id": 1, "prix": 1, "promotion": 1}


def adresses_du_client(db, client_id):
    return db.clients.find_one({"_id": client_id}, {"adresses": 1})


# Contrôles avant réservation : produit actif, tailles disponibles.
def produits_commandes(db, produit_ids):
    return list(db.produits.find({"_id": {"$in": produit_ids}}, {"actif": 1, "nom": 1, "variantes": 1}))


# U6 (requetes.js) : retirer du stock total et de la variante en une seule requête atomique.
# Le filtre exige stock >= quantité : deux commandes simultanées ne peuvent pas
# prendre toutes les deux la dernière pièce. Renvoie None si le stock est insuffisant.
def reserver_stock(db, produit_id, quantite, taille=None):
    filtre = {"_id": produit_id, "actif": True, "stock": {"$gte": quantite}}
    inc = {"stock": -quantite}
    if taille:
        filtre["variantes"] = {"$elemMatch": {"taille": taille, "stock": {"$gte": quantite}}}
        inc["variantes.$.stock"] = -quantite
    return db.produits.find_one_and_update(
        filtre, {"$inc": inc}, projection=PROJECTION_LIGNE, return_document=ReturnDocument.AFTER,
    )


# Annule une réservation si la commande échoue plus loin (pas de transaction :
# le serveur de démonstration n'est pas un replica set).
def rendre_stock(db, produit_id, quantite, taille=None):
    inc = {"stock": quantite}
    options = {}
    if taille:
        inc["variantes.$[v].stock"] = quantite
        options["array_filters"] = [{"v.taille": taille}]
    db.produits.update_one({"_id": produit_id}, {"$inc": inc}, **options)


# U4 (requetes.js) : upsert. Au démarrage, le compteur est créé s'il n'existe pas
# et calé sur le plus grand numéro déjà en base ($max ne le fait jamais reculer).
def preparer_compteur_commandes(db):
    derniere = db.commandes.find_one({}, {"numero": 1}, sort=[("numero", -1)])
    valeur = 0
    if derniere:
        try:
            valeur = int(derniere["numero"][-6:])
        except ValueError:
            valeur = 0
    db.compteurs.update_one({"_id": "commandes"}, {"$max": {"seq": valeur}}, upsert=True)


# U4 (requetes.js) : upsert + $inc atomique, chaque commande reçoit un numéro unique.
def prochain_numero(db, date):
    compteur = db.compteurs.find_one_and_update(
        {"_id": "commandes"}, {"$inc": {"seq": 1}}, upsert=True, return_document=ReturnDocument.AFTER,
    )
    return f"CMD-{date.year}-{compteur['seq']:06d}"


def inserer_commande(db, commande):
    return db.commandes.insert_one(commande).inserted_id


# Historique du client connecté, du plus récent au plus ancien (index commandes_client_date).
def commandes_du_client(db, client_id, saut, limite):
    projection = {
        "numero": 1, "date_commande": 1, "statut": 1, "montant_total": 1, "sous_total": 1, "frais_livraison": 1,
        "remise": 1, "historique_statuts": 1, "lignes.produit_id": 1, "lignes.nom": 1, "lignes.quantite": 1,
        "lignes.prix_unitaire": 1, "lignes.taille": 1, "livraison.transporteur": 1, "livraison.date_livraison": 1,
        "livraison.adresse.ville": 1, "paiement.mode": 1,
    }
    commandes = list(db.commandes.find({"client_id": client_id}, projection)
                     .sort("date_commande", -1).skip(saut).limit(limite))
    total = db.commandes.count_documents({"client_id": client_id})
    return commandes, total
