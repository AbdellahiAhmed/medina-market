"""Connexion par email, déconnexion, utilisateur courant : /api/auth/...
Les requêtes MongoDB sont dans requetes/comptes.py."""
from flask import Blueprint, current_app, g, jsonify, request

from outils import sessions
from requetes import comptes
from outils.validation import ErreurHttp, objet_json, texte

EMAIL = r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$"

bp = Blueprint("comptes", __name__, url_prefix="/auth")


def profil(session):
    db = current_app.db
    if session["role"] == "client":
        client = comptes.profil_client(db, session["client_id"])
        nom = f"{client['prenom']} {client['nom']}" if client else session["client_id"]
        return {"role": "client", "client_id": session["client_id"], "nom": nom,
                "fidelite": client.get("fidelite") if client else None}
    vendeur = comptes.profil_vendeur(db, session["vendeur_id"])
    return {"role": "vendeur", "vendeur_id": session["vendeur_id"],
            "nom": vendeur["nom_boutique"] if vendeur else session["vendeur_id"]}


# Chaque espace a sa page : « client » cherche dans clients, « vendeur » dans vendeurs.contact.
@bp.post("/connexion")
def connexion():
    attente = sessions.verifier_limite_connexion()
    if attente:
        reponse = jsonify(erreur="Trop de tentatives de connexion. Réessayez dans quelques minutes.")
        reponse.status_code = 429
        reponse.headers["Retry-After"] = str(attente)
        return reponse

    corps = objet_json(request.get_json())
    email = texte(corps.get("email"), "email", max=120, motif=EMAIL)
    if not email:
        raise ErreurHttp(400, "email est obligatoire")
    espace = corps.get("espace")
    if espace not in ("client", "vendeur"):
        raise ErreurHttp(400, "espace doit valoir client ou vendeur")

    if espace == "client":
        compte = comptes.client_par_email(current_app.db, email)
        session = {"role": "client", "client_id": compte["_id"]} if compte else None
    else:
        compte = comptes.vendeur_par_email(current_app.db, email)
        session = {"role": "vendeur", "vendeur_id": compte["_id"]} if compte else None
    if not session:
        sessions.noter_echec_connexion()
        raise ErreurHttp(401, "Aucun client n'utilise cet email" if espace == "client"
                         else "Aucune boutique n'utilise cet email de contact")

    sessions.effacer_echecs_connexion()
    reponse = jsonify(utilisateur=profil(session))
    sessions.ouvrir_session(reponse, session)
    return reponse


@bp.post("/deconnexion")
def deconnexion():
    reponse = current_app.response_class(status=204)
    sessions.fermer_session(reponse)
    return reponse


@bp.get("/moi")
def moi():
    return jsonify(utilisateur=profil(g.session) if g.session else None)
