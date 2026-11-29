// Prix payé aujourd'hui : prix catalogue moins la promotion si elle court encore.
export function prixActuel(produit, maintenant = new Date()) {
    const promo = produit.promotion;
    const promoValide = promo && promo.pourcentage > 0 && (!promo.date_fin || promo.date_fin > maintenant);
    const prix = promoValide ? produit.prix * (1 - promo.pourcentage / 100) : produit.prix;
    return arrondi(prix);
}

// Le dinar compte 1 000 millimes : 3 décimales.
export const arrondi = (montant) => Math.round(montant * 1000) / 1000;
