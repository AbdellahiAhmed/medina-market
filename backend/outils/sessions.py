"""Sessions par cookie. Le cookie contient un jeton aléatoire ; la base ne garde
que son empreinte SHA-256 (requetes/comptes.py)."""
import base64
import hashlib
import os
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import current_app, g, request

from requetes import comptes
from outils.validation import ErreurHttp

COOKIE = "medina_session"
DUREE_SESSION = timedelta(days=7)


def _empreinte(jeton):
    return base64.urlsafe_b64encode(hashlib.sha256(jeton.encode()).digest()).rstrip(b"=").decode()


def _options_cookie():
    return {"httponly": True, "samesite": "Lax", "secure": os.environ.get("FLASK_ENV") == "production", "path": "/"}


def ouvrir_session(reponse, compte):
    jeton = secrets.token_urlsafe(32)
    expire = datetime.now(timezone.utc) + DUREE_SESSION
    comptes.creer_session(current_app.db, {"_id": _empreinte(jeton), **compte, "expire_le": expire})
    reponse.set_cookie(COOKIE, jeton, expires=expire, **_options_cookie())


def fermer_session(reponse):
    jeton = request.cookies.get(COOKIE)
    if jeton:
        comptes.supprimer_session(current_app.db, _empreinte(jeton))
    reponse.delete_cookie(COOKIE, **_options_cookie())


def charger_session():
    """Avant chaque requête /api : g.session vaut la session valide, ou None."""
    jeton = request.cookies.get(COOKIE)
    g.session = comptes.lire_session(current_app.db, _empreinte(jeton), datetime.now(timezone.utc)) if jeton else None


def exiger(role):
    def decorateur(vue):
        @wraps(vue)
        def protegee(*args, **kwargs):
            if not g.session:
                raise ErreurHttp(401, "Connectez-vous pour continuer")
            if g.session["role"] != role:
                raise ErreurHttp(403, "Cet espace est réservé aux comptes " + role)
            return vue(*args, **kwargs)
        return protegee
    return decorateur


# Limite les échecs de connexion par adresse IP.
# ponytail: compteur en mémoire, propre à un seul processus ; passer à une
# collection MongoDB avec TTL si l'API tourne sur plusieurs instances.
FENETRE = 15 * 60
MAX_ECHECS = 10
_echecs = {}
_verrou = threading.Lock()


def verifier_limite_connexion():
    with _verrou:
        entree = _echecs.get(request.remote_addr)
        if entree and entree["debut"] + FENETRE > time.time() and entree["nombre"] >= MAX_ECHECS:
            return int(entree["debut"] + FENETRE - time.time()) + 1
    return None


def noter_echec_connexion():
    with _verrou:
        entree = _echecs.get(request.remote_addr)
        if not entree or entree["debut"] + FENETRE < time.time():
            _echecs[request.remote_addr] = {"debut": time.time(), "nombre": 1}
        else:
            entree["nombre"] += 1


def effacer_echecs_connexion():
    with _verrou:
        _echecs.pop(request.remote_addr, None)
