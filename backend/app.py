"""Application Flask : API /api/... et interface React construite (frontend/dist).

Lancement : python app.py (depuis backend/, après `npm --prefix ../frontend run build`).
"""
import logging
import os
from datetime import datetime, timezone
from pathlib import Path

from bson import ObjectId
from flask import Blueprint, Flask, jsonify, request, send_from_directory
from flask.json.provider import DefaultJSONProvider
from pymongo.errors import DuplicateKeyError
from werkzeug.exceptions import HTTPException

from outils import sessions
from routes import catalogue, commandes, comptes, vendeur
from outils.validation import ErreurHttp

INTERFACE = Path(__file__).resolve().parent.parent / "frontend" / "dist"


class JsonMongo(DefaultJSONProvider):
    """Même JSON qu'avec Express : ObjectId en chaîne, dates ISO 8601 en UTC."""
    sort_keys = False
    ensure_ascii = False

    @staticmethod
    def default(o):
        if isinstance(o, ObjectId):
            return str(o)
        if isinstance(o, datetime):
            utc = o.astimezone(timezone.utc) if o.tzinfo else o
            return utc.strftime("%Y-%m-%dT%H:%M:%S.") + f"{utc.microsecond // 1000:03d}Z"
        return DefaultJSONProvider.default(o)


def creer_app(db):
    app = Flask(__name__, static_folder=None)
    app.json = JsonMongo(app)
    app.config["MAX_CONTENT_LENGTH"] = 20 * 1024
    app.db = db

    api = Blueprint("api", __name__, url_prefix="/api")
    api.before_request(sessions.charger_session)
    for module in (comptes, catalogue, commandes, vendeur):
        api.register_blueprint(module.bp)

    @api.route("/<path:inconnue>", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    def route_inconnue(inconnue):
        return jsonify(erreur="Route inconnue"), 404

    app.register_blueprint(api)

    @app.after_request
    def en_tetes(reponse):
        reponse.headers.update({"X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin",
                                "X-Frame-Options": "DENY"})
        if request.path.startswith("/api"):
            reponse.headers["Cache-Control"] = "no-store"
        return reponse

    @app.errorhandler(Exception)
    def erreur(e):
        if isinstance(e, ErreurHttp):
            return jsonify(erreur=e.message), e.statut
        if isinstance(e, DuplicateKeyError):
            return jsonify(erreur="Conflit : cette valeur existe déjà"), 409
        if isinstance(e, HTTPException):
            if request.path.startswith("/api"):
                if e.code in (404, 405):
                    return jsonify(erreur="Route inconnue"), 404
                if e.code == 413:
                    return jsonify(erreur="Corps de requête trop volumineux"), 413
                if e.code == 415:
                    return jsonify(erreur="le corps de la requête doit être un objet JSON"), 400
                if e.code == 400:
                    return jsonify(erreur="Corps JSON invalide"), 400
            return e
        app.logger.exception(e)
        return jsonify(erreur="Erreur interne du serveur"), 500

    # Interface React : les fichiers de frontend/dist, sinon index.html (routes /produits/..., /admin...).
    @app.get("/")
    @app.get("/<path:chemin>")
    def interface(chemin=""):
        if not INTERFACE.exists():
            return "Interface non construite : lancez `npm --prefix frontend run build`.", 200, {"Content-Type": "text/plain"}
        if chemin and (INTERFACE / chemin).is_file():
            return send_from_directory(INTERFACE, chemin, max_age=3600)
        return send_from_directory(INTERFACE, "index.html", max_age=0)

    return app


def charger_env(fichier=Path(__file__).resolve().parent.parent / ".env"):
    """Lit Partie3/.env (CLE=valeur) sans écraser les variables déjà définies."""
    if fichier.exists():
        for ligne in fichier.read_text().splitlines():
            if "=" in ligne and not ligne.lstrip().startswith("#"):
                cle, valeur = ligne.split("=", 1)
                os.environ.setdefault(cle.strip(), valeur.strip())


if __name__ == "__main__":
    from outils.db import connecter
    from requetes.commandes import preparer_compteur_commandes
    from requetes.index import creer_index

    charger_env()
    logging.basicConfig(level=logging.INFO)
    client, db = connecter()
    creer_index(db)
    preparer_compteur_commandes(db)
    port = int(os.environ.get("PORT", 3000))
    print(f"Médina Market : http://localhost:{port} (base {db.name})")
    creer_app(db).run(host="127.0.0.1", port=port, threaded=True)
