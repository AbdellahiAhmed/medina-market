"""Requêtes de connexion et de session (pages /connexion et /admin/connexion).

Pas de mot de passe dans la base fournie : on se connecte avec l'email.
"""

# Comparaison sans casse ni accents : certains emails de la base sont en majuscules.
# ponytail: la collation n'utilise pas l'index email_1 (parcours de ~2 000 clients) ;
# créer un index avec la même collation si la collection grossit.
SANS_CASSE = {"locale": "fr", "strength": 2}


def client_par_email(db, email):
    return db.clients.find_one({"email": email}, {"_id": 1}, collation=SANS_CASSE)


def vendeur_par_email(db, email):
    return db.vendeurs.find_one({"contact.email": email}, {"_id": 1}, collation=SANS_CASSE)


def profil_client(db, client_id):
    return db.clients.find_one({"_id": client_id}, {"prenom": 1, "nom": 1, "fidelite": 1})


def profil_vendeur(db, vendeur_id):
    return db.vendeurs.find_one({"_id": vendeur_id}, {"nom_boutique": 1})


# Sessions : la base ne garde que l'empreinte SHA-256 du jeton ; l'index TTL
# sessions_expiration supprime les sessions expirées.
def creer_session(db, session):
    db.sessions.insert_one(session)


def lire_session(db, empreinte, maintenant):
    return db.sessions.find_one({"_id": empreinte, "expire_le": {"$gt": maintenant}})


def supprimer_session(db, empreinte):
    db.sessions.delete_one({"_id": empreinte})
