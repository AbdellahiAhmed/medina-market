import math
from datetime import datetime, timezone


def arrondi(montant):
    """Le dinar compte 1 000 millimes : 3 décimales (même arrondi que Math.round)."""
    return math.floor(montant * 1000 + 0.5) / 1000


def prix_actuel(produit, maintenant=None):
    """Prix payé aujourd'hui : prix catalogue moins la promotion si elle court encore."""
    maintenant = maintenant or datetime.now(timezone.utc)
    promo = produit.get("promotion")
    promo_valide = (
        promo and (promo.get("pourcentage") or 0) > 0
        and (not promo.get("date_fin") or promo["date_fin"] > maintenant)
    )
    prix = produit["prix"] * (1 - promo["pourcentage"] / 100) if promo_valide else produit["prix"]
    return arrondi(prix)


def avec_prix_actuel(produit):
    return {**produit, "prix_actuel": prix_actuel(produit)}
