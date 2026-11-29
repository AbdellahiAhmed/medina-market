// Index utilisés par l'application. createIndex est idempotent : ce module est
// appelé au démarrage du serveur et peut aussi être lancé seul (npm run indexes).
import { pathToFileURL } from "node:url";
import { connecter } from "./db.js";

export const INDEX = {
    produits: [
        // F1 : égalité sur actif et categorie, puis tri ou intervalle sur prix.
        { key: { actif: 1, categorie: 1, prix: 1 }, name: "catalogue_categorie_prix" },
        // F1 : filtre par tag (index multiclé sur le tableau tags).
        { key: { tags: 1, prix: 1 }, name: "catalogue_tag_prix" },
        // F2 : recherche plein texte, le nom pèse plus que la description.
        {
            key: { nom: "text", description: "text", tags: "text" },
            name: "recherche_texte",
            weights: { nom: 10, tags: 4, description: 1 },
            default_language: "french",
        },
        { key: { sku: 1 }, name: "sku_unique", unique: true },
        // Tableau de bord vendeur : produits d'un vendeur.
        { key: { vendeur_id: 1 }, name: "produits_vendeur" },
    ],
    avis: [
        // F3 : avis d'un produit, du plus récent au plus ancien, paginés.
        { key: { produit_id: 1, date: -1 }, name: "avis_produit_date" },
    ],
    commandes: [
        // F5 : historique d'un client, trié par date.
        { key: { client_id: 1, date_commande: -1 }, name: "commandes_client_date" },
        // F6 : chiffre d'affaires mensuel (statut + intervalle de dates).
        { key: { statut: 1, date_commande: 1 }, name: "commandes_statut_date" },
        // F4 : le numéro de commande ne doit jamais être attribué deux fois.
        { key: { numero: 1 }, name: "numero_unique", unique: true },
        // Espace vendeur : commandes contenant ses lignes (index multiclé).
        { key: { "lignes.vendeur_id": 1, date_commande: -1 }, name: "commandes_vendeur_date" },
    ],
    vendeurs: [
        // Connexion vendeur : recherche par email de contact.
        { key: { "contact.email": 1 }, name: "vendeur_email_unique", unique: true },
    ],
    sessions: [
        // TTL : MongoDB supprime la session dès que expire_le est dépassée.
        { key: { expire_le: 1 }, name: "sessions_expiration", expireAfterSeconds: 0 },
    ],
    clients: [
        { key: { email: 1 }, name: "email_1", unique: true },
    ],
};

export async function creerIndex(db) {
    for (const [collection, index] of Object.entries(INDEX)) {
        await db.collection(collection).createIndexes(index);
    }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { client, db } = await connecter();
    try {
        await creerIndex(db);
        for (const collection of Object.keys(INDEX)) {
            const noms = (await db.collection(collection).indexes()).map((i) => i.name);
            console.log(`${collection.padEnd(10)} ${noms.join(", ")}`);
        }
    } finally {
        await client.close();
    }
}
