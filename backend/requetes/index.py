"""Index utilisés par l'application. create_indexes est idempotent : appelé au
démarrage du serveur, et lançable seul : python -m requetes.index"""
from pymongo import IndexModel

INDEX = {
    "produits": [
        # Catalogue (R1) : égalité sur actif et categorie, puis tri ou intervalle sur prix.
        IndexModel([("actif", 1), ("categorie", 1), ("prix", 1)], name="catalogue_categorie_prix"),
        # Catalogue (R3) : filtre par tag (index multiclé sur le tableau tags).
        IndexModel([("tags", 1), ("prix", 1)], name="catalogue_tag_prix"),
        # Recherche plein texte, le nom pèse plus que la description.
        IndexModel([("nom", "text"), ("description", "text"), ("tags", "text")], name="recherche_texte",
                   weights={"nom": 10, "tags": 4, "description": 1}, default_language="french"),
        IndexModel([("sku", 1)], name="sku_unique", unique=True),
        # Espace vendeur : produits d'un vendeur.
        IndexModel([("vendeur_id", 1)], name="produits_vendeur"),
    ],
    "avis": [
        # Fiche produit : avis du plus récent au plus ancien, paginés.
        IndexModel([("produit_id", 1), ("date", -1)], name="avis_produit_date"),
    ],
    "commandes": [
        # Mes commandes : historique d'un client, trié par date.
        IndexModel([("client_id", 1), ("date_commande", -1)], name="commandes_client_date"),
        # Tableau de bord (A2) : statut + intervalle de dates.
        IndexModel([("statut", 1), ("date_commande", 1)], name="commandes_statut_date"),
        # Un numéro de commande n'est jamais attribué deux fois.
        IndexModel([("numero", 1)], name="numero_unique", unique=True),
        # Espace vendeur : commandes contenant ses lignes (index multiclé).
        IndexModel([("lignes.vendeur_id", 1), ("date_commande", -1)], name="commandes_vendeur_date"),
    ],
    "vendeurs": [
        IndexModel([("contact.email", 1)], name="vendeur_email_unique", unique=True),
    ],
    "sessions": [
        # TTL : MongoDB supprime la session dès que expire_le est dépassée.
        IndexModel([("expire_le", 1)], name="sessions_expiration", expireAfterSeconds=0),
    ],
    "clients": [
        IndexModel([("email", 1)], name="email_1", unique=True),
    ],
}


def creer_index(db):
    for collection, index in INDEX.items():
        db[collection].create_indexes(index)


if __name__ == "__main__":
    from db import connecter

    client, db = connecter()
    try:
        creer_index(db)
        for collection in INDEX:
            for index in db[collection].list_indexes():
                print(collection, index["name"])
    finally:
        client.close()
