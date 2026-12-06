"""Validation des entrées. Chaque fonction accepte uniquement le type attendu :
un objet comme {"$ne": null} est refusé (400) au lieu d'arriver dans un filtre
MongoDB, ce qui bloque l'injection NoSQL."""
import math
import re

from bson import ObjectId


class ErreurHttp(Exception):
    def __init__(self, statut, message):
        super().__init__(message)
        self.statut = statut
        self.message = message


def _absent(valeur):
    return valeur is None or valeur == ""


def texte(valeur, champ, max=100, motif=None, defaut=None):
    if _absent(valeur):
        return defaut
    if not isinstance(valeur, str):
        raise ErreurHttp(400, f"{champ} doit être une chaîne")
    propre = valeur.strip()
    if not 0 < len(propre) <= max:
        raise ErreurHttp(400, f"{champ} doit contenir entre 1 et {max} caractères")
    if motif and not re.search(motif, propre):
        raise ErreurHttp(400, f"{champ} a un format invalide")
    return propre


def nombre(valeur, champ, min=-math.inf, max=math.inf, entier=False, defaut=None):
    if _absent(valeur):
        return defaut
    n = math.nan
    if isinstance(valeur, (int, float)) and not isinstance(valeur, bool):
        n = valeur
    elif isinstance(valeur, str):
        try:
            n = float(valeur)
        except ValueError:
            pass
    if not math.isfinite(n) or (entier and n != int(n)) or n < min or n > max:
        raise ErreurHttp(400, f"{champ} doit être un {'entier' if entier else 'nombre'} entre {min} et {max}")
    return int(n) if entier or n == int(n) else n


def choix(valeur, champ, permises, defaut=None):
    if _absent(valeur):
        return defaut
    if not isinstance(valeur, str) or valeur not in permises:
        raise ErreurHttp(400, f"{champ} doit valoir : {', '.join(permises)}")
    return valeur


def booleen(valeur, champ):
    if _absent(valeur):
        return None
    if valeur in (True, "true"):
        return True
    if valeur in (False, "false"):
        return False
    raise ErreurHttp(400, f"{champ} doit valoir true ou false")


def identifiant(valeur, champ):
    if not isinstance(valeur, str) or len(valeur) != 24 or not ObjectId.is_valid(valeur):
        raise ErreurHttp(400, f"{champ} doit être un identifiant de 24 caractères hexadécimaux")
    return ObjectId(valeur)


def parametre(args, nom):
    """Un paramètre d'URL donné deux fois (?categorie=A&categorie=B) est refusé."""
    valeurs = args.getlist(nom)
    if len(valeurs) > 1:
        raise ErreurHttp(400, f"{nom} ne doit apparaître qu'une fois")
    return valeurs[0] if valeurs else None


def pagination(args, limite_par_defaut=12, limite_max=50):
    page = nombre(parametre(args, "page"), "page", min=1, max=10000, entier=True, defaut=1)
    limite = nombre(parametre(args, "limite"), "limite", min=1, max=limite_max, entier=True, defaut=limite_par_defaut)
    return page, limite, (page - 1) * limite


def objet_json(corps):
    if not isinstance(corps, dict):
        raise ErreurHttp(400, "le corps de la requête doit être un objet JSON")
    return corps
