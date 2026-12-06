# Requêtes de connexion (pages /connexion et /admin/connexion) et des sessions.
# La base ne contient pas de mot de passe : on se connecte avec l'email.

# Comparer les emails sans tenir compte des majuscules (certains emails de la base en ont).
SANS_CASSE = {"locale": "fr", "strength": 2}


# Le client qui a cet email.
def client_par_email(db, email):
    return db.clients.find_one({"email": email}, {"_id": 1}, collation=SANS_CASSE)


# Le vendeur dont l'email de contact est celui-ci.
def vendeur_par_email(db, email):
    return db.vendeurs.find_one({"contact.email": email}, {"_id": 1}, collation=SANS_CASSE)


# Le nom affiché en haut de page une fois connecté.
def profil_client(db, client_id):
    return db.clients.find_one({"_id": client_id}, {"prenom": 1, "nom": 1, "fidelite": 1})


def profil_vendeur(db, vendeur_id):
    return db.vendeurs.find_one({"_id": vendeur_id}, {"nom_boutique": 1})


# Sessions : la base garde seulement l'empreinte du jeton du cookie, jamais le jeton lui-même.
# L'index TTL sur expire_le supprime tout seul les sessions expirées.
def creer_session(db, session):
    db.sessions.insert_one(session)


def lire_session(db, empreinte, maintenant):
    return db.sessions.find_one({"_id": empreinte, "expire_le": {"$gt": maintenant}})


def supprimer_session(db, empreinte):
    db.sessions.delete_one({"_id": empreinte})
