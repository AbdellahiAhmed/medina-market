// Appels à l'API Flask (backend/). api("/produits") appelle http://localhost:3000/api/produits.
// Le cookie de session est envoyé automatiquement (même adresse que l'interface).

export class ErreurApi extends Error {
    readonly statut: number;
    constructor(statut: number, message: string) {
        super(message);
        this.statut = statut;
    }
}

export async function api<T>(chemin: string, options: { methode?: string; corps?: unknown } = {}): Promise<T> {
    let reponse: Response;
    try {
        reponse = await fetch(`/api${chemin}`, {
            method: options.methode ?? "GET",
            headers: options.corps === undefined ? undefined : { "content-type": "application/json" },
            body: options.corps === undefined ? undefined : JSON.stringify(options.corps),
            credentials: "same-origin",
        });
    } catch {
        throw new ErreurApi(0, "Le serveur ne répond pas. Vérifiez votre connexion puis réessayez.");
    }
    if (reponse.status === 204) return undefined as T;
    const corps = await reponse.json().catch(() => ({}));
    if (!reponse.ok) throw new ErreurApi(reponse.status, corps.erreur ?? `Erreur ${reponse.status}`);
    return corps as T;
}

// Transforme { q: "kilim", page: 2 } en "q=kilim&page=2" (les valeurs vides sont ignorées).
export const versParams = (valeurs: Record<string, string | number | boolean | undefined | null>) =>
    new URLSearchParams(
        Object.entries(valeurs)
            .filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== false)
            .map(([k, v]) => [k, String(v)]),
    ).toString();

// --- Types renvoyés par l'API ------------------------------------------------

export type Role = "client" | "vendeur";

export interface Utilisateur {
    role: Role;
    nom: string;
    client_id?: string;
    vendeur_id?: string;
    fidelite?: { niveau: string; points: number };
}

export interface Page<T> {
    page: number;
    limite: number;
    total: number;
    pages: number;
    produits?: T[];
}

export interface Variante {
    taille: string;
    couleur?: string;
    stock: number;
}

export interface ProduitResume {
    _id: string;
    sku: string;
    nom: string;
    categorie: string;
    sous_categorie: string;
    prix: number;
    prix_actuel: number;
    stock: number;
    actif?: boolean;
    tags?: string[];
    promotion?: { pourcentage: number; date_fin?: string };
    evaluation?: { moyenne: number | null; nb_avis: number };
    variantes?: Variante[];
}

export interface Produit extends ProduitResume {
    description: string;
    actif: boolean;
    caracteristiques?: Record<string, unknown>;
    vendeur?: { _id: string; nom_boutique: string; certifie?: boolean; adresse?: { ville?: string } } | null;
}

export interface Avis {
    _id: string;
    note: number;
    titre: string;
    commentaire?: string;
    date: string;
    achat_verifie?: boolean;
    auteur?: string;
    reponse_vendeur?: { texte: string; date?: string };
}

export type Statut = "en_attente" | "payee" | "expediee" | "livree" | "annulee" | "retournee";

export interface LigneCommande {
    produit_id: string;
    nom: string;
    quantite: number;
    prix_unitaire: number;
    taille?: string;
    vendeur_id?: string;
}

export interface Commande {
    _id: string;
    numero: string;
    date_commande: string;
    statut: Statut;
    montant_total: number;
    sous_total?: number;
    frais_livraison?: number;
    remise?: number;
    lignes: LigneCommande[];
    historique_statuts?: { statut: Statut; date: string }[];
    paiement?: { mode: string };
    livraison?: { transporteur?: string; date_livraison?: string; adresse?: { ville?: string } };
    montantVendeur?: number;
}

export interface Meta {
    categories: { nom: string; produits: number }[];
    tags: string[];
}

export interface TableauDeBord {
    annee: number;
    vendeur: { _id: string; nom_boutique: string; taux_commission: number; certifie?: boolean; adresse?: { ville?: string } };
    indicateurs: {
        chiffreAffaires: number;
        commandesLivrees: number;
        panierMoyen: number;
        commission: number;
        noteMoyenne: number | null;
        nombreAvis: number;
    };
    catalogue: { produits: number; actifs: number; ruptures: number; stockFaible: number };
    chiffreAffairesMensuel: { mois: number; chiffreAffaires: number; commandes: number }[];
    meilleuresVentes: { _id: string; nom: string; categorie?: string; quantite: number; chiffreAffaires: number }[];
    notesParCategorie: { categorie: string; note: number; avis: number }[];
}

// --- Formats ------------------------------------------------------------------

const prixFormat = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 3 });
const entierFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
export const dt = (n: number) => `${prixFormat.format(n)} DT`;
export const dtArrondi = (n: number) => `${entierFormat.format(Math.round(n))} DT`;
export const entier = (n: number) => entierFormat.format(n);
export const decimal = (n: number, chiffres = 1) => n.toFixed(chiffres).replace(".", ",");
export const dateCourte = (d: string | Date) =>
    new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

export const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export const STATUTS: Record<Statut, string> = {
    en_attente: "En attente", payee: "Payée", expediee: "Expédiée", livree: "Livrée", annulee: "Annulée", retournee: "Retournée",
};
export const PAIEMENTS: Record<string, string> = {
    carte_bancaire: "Carte bancaire", "e-dinar": "e-Dinar", virement: "Virement", paiement_a_la_livraison: "Paiement à la livraison",
};
