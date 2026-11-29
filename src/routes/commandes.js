import { Router } from "express";
import { exiger } from "../auth.js";
import { prochaineValeur } from "../compteurs.js";
import { arrondi, prixActuel } from "../prix.js";
import { ErreurHttp, choix, identifiant, nombre, pagination } from "../validation.js";

export const MODES_PAIEMENT = ["carte_bancaire", "e-dinar", "virement", "paiement_a_la_livraison"];
export const TRANSPORTEURS = ["Aramex", "First Delivery", "Intigo", "Rapid-Poste"];
const TAILLES = ["XS", "S", "M", "L", "XL", "XXL"];

// Règle observée dans les commandes existantes : livraison offerte dès 150 DT.
const SEUIL_LIVRAISON_OFFERTE = 150;
const FRAIS_LIVRAISON = 8;
const MAX_LIGNES = 10;

async function prochainNumero(db, date) {
    const seq = await prochaineValeur(db, "commandes");
    return `CMD-${date.getUTCFullYear()}-${String(seq).padStart(6, "0")}`;
}

function lireLignes(valeur) {
    if (!Array.isArray(valeur) || valeur.length === 0 || valeur.length > MAX_LIGNES) {
        throw new ErreurHttp(400, `lignes doit être un tableau de 1 à ${MAX_LIGNES} éléments`);
    }
    const vues = new Set();
    return valeur.map((ligne, i) => {
        if (typeof ligne !== "object" || ligne === null || Array.isArray(ligne)) {
            throw new ErreurHttp(400, `lignes[${i}] doit être un objet`);
        }
        const lue = {
            produitId: identifiant(ligne.produit_id, `lignes[${i}].produit_id`),
            quantite: nombre(ligne.quantite, `lignes[${i}].quantite`, { min: 1, max: 20, entier: true }),
            taille: choix(ligne.taille, `lignes[${i}].taille`, TAILLES),
        };
        if (lue.quantite === undefined) throw new ErreurHttp(400, `lignes[${i}].quantite est obligatoire`);
        const cle = `${lue.produitId}-${lue.taille ?? ""}`;
        if (vues.has(cle)) throw new ErreurHttp(400, "un même produit (et une même taille) ne peut apparaître qu'une fois");
        vues.add(cle);
        return lue;
    });
}

export function routesCommandes(db) {
    const router = Router();
    const produits = db.collection("produits");
    const commandes = db.collection("commandes");
    const clients = db.collection("clients");

    // Rend le stock réservé si la commande ne peut pas aller au bout.
    async function rendreStock(reservations) {
        for (const { produitId, quantite, taille } of reservations) {
            const inc = { stock: quantite };
            const options = {};
            if (taille) {
                inc["variantes.$[v].stock"] = quantite;
                options.arrayFilters = [{ "v.taille": taille }];
            }
            await produits.updateOne({ _id: produitId }, { $inc: inc }, options);
        }
    }

    // F4 : passer une commande. Le client est celui de la session, jamais celui du corps.
    router.post("/commandes", exiger("client"), async (req, res) => {
        const corps = req.body;
        if (typeof corps !== "object" || corps === null || Array.isArray(corps)) {
            throw new ErreurHttp(400, "le corps de la requête doit être un objet JSON");
        }
        const clientId = req.session.client_id;
        const modePaiement = choix(corps.mode_paiement, "mode_paiement", MODES_PAIEMENT);
        const transporteur = choix(corps.transporteur, "transporteur", TRANSPORTEURS, "Aramex");
        if (!modePaiement) throw new ErreurHttp(400, "mode_paiement est obligatoire");
        const lignes = lireLignes(corps.lignes);

        const client = await clients.findOne({ _id: clientId }, { projection: { adresses: 1 } });
        if (!client) throw new ErreurHttp(404, "Client introuvable");

        // Contrôles qui ne dépendent pas du stock : produit actif, taille cohérente.
        const catalogue = await produits.find(
            { _id: { $in: lignes.map((l) => l.produitId) } },
            { projection: { actif: 1, nom: 1, variantes: 1 } },
        ).toArray();
        const parId = new Map(catalogue.map((p) => [String(p._id), p]));
        for (const ligne of lignes) {
            const produit = parId.get(String(ligne.produitId));
            if (!produit || !produit.actif) throw new ErreurHttp(404, `Produit ${ligne.produitId} introuvable ou retiré de la vente`);
            const tailles = (produit.variantes ?? []).map((v) => v.taille);
            if (tailles.length && !ligne.taille) throw new ErreurHttp(400, `Choisissez une taille pour « ${produit.nom} »`);
            if (ligne.taille && !tailles.includes(ligne.taille)) {
                throw new ErreurHttp(400, `La taille ${ligne.taille} n'existe pas pour « ${produit.nom} »`);
            }
        }

        // Réservation du stock : chaque décrément est atomique et conditionnel.
        // Le filtre exige stock >= quantité ; deux commandes simultanées ne
        // peuvent donc pas passer toutes les deux sur la dernière pièce.
        // Le serveur de démonstration n'est pas un replica set (pas de
        // transaction multi-documents) : en cas d'échec, on rend ce qui a été pris.
        const reservations = [];
        const lignesCommande = [];
        try {
            for (const ligne of lignes) {
                const filtre = { _id: ligne.produitId, actif: true, stock: { $gte: ligne.quantite } };
                const inc = { stock: -ligne.quantite };
                if (ligne.taille) {
                    filtre.variantes = { $elemMatch: { taille: ligne.taille, stock: { $gte: ligne.quantite } } };
                    inc["variantes.$.stock"] = -ligne.quantite;
                }
                const produit = await produits.findOneAndUpdate(filtre, { $inc: inc }, {
                    returnDocument: "after",
                    projection: { sku: 1, nom: 1, categorie: 1, vendeur_id: 1, prix: 1, promotion: 1 },
                });
                if (!produit) {
                    const nom = parId.get(String(ligne.produitId)).nom;
                    throw new ErreurHttp(409, `Stock insuffisant pour « ${nom} »${ligne.taille ? ` en taille ${ligne.taille}` : ""}`);
                }
                reservations.push(ligne);
                lignesCommande.push({
                    produit_id: produit._id,
                    sku: produit.sku,
                    nom: produit.nom,
                    categorie: produit.categorie,
                    vendeur_id: produit.vendeur_id,
                    ...(ligne.taille && { taille: ligne.taille }),
                    quantite: ligne.quantite,
                    prix_unitaire: prixActuel(produit),
                });
            }

            const maintenant = new Date();
            const sousTotal = arrondi(lignesCommande.reduce((s, l) => s + l.prix_unitaire * l.quantite, 0));
            const fraisLivraison = sousTotal >= SEUIL_LIVRAISON_OFFERTE ? 0 : FRAIS_LIVRAISON;
            const adresse = client.adresses.find((a) => a.par_defaut) ?? client.adresses[0];
            const commande = {
                numero: await prochainNumero(db, maintenant),
                client_id: clientId,
                date_commande: maintenant,
                lignes: lignesCommande,
                sous_total: sousTotal,
                frais_livraison: fraisLivraison,
                montant_total: arrondi(sousTotal + fraisLivraison),
                statut: "en_attente",
                historique_statuts: [{ statut: "en_attente", date: maintenant }],
                paiement: { mode: modePaiement },
                livraison: {
                    adresse: { rue: adresse.rue, ville: adresse.ville, gouvernorat: adresse.gouvernorat, code_postal: adresse.code_postal },
                    transporteur,
                },
            };
            const { insertedId } = await commandes.insertOne(commande);
            res.status(201).location("/api/moi/commandes").json({ ...commande, _id: insertedId });
        } catch (erreur) {
            await rendreStock(reservations);
            throw erreur;
        }
    });

    // F5 : historique des commandes du client connecté (index client_id + date).
    router.get("/moi/commandes", exiger("client"), async (req, res) => {
        const clientId = req.session.client_id;
        const { page, limite, saut } = pagination(req.query, { limiteParDefaut: 10, limiteMax: 50 });
        const [liste, total] = await Promise.all([
            commandes.find({ client_id: clientId }, {
                projection: {
                    numero: 1, date_commande: 1, statut: 1, montant_total: 1, sous_total: 1, frais_livraison: 1, remise: 1,
                    historique_statuts: 1, "lignes.produit_id": 1, "lignes.nom": 1, "lignes.quantite": 1, "lignes.prix_unitaire": 1, "lignes.taille": 1,
                    "livraison.transporteur": 1, "livraison.date_livraison": 1, "livraison.adresse.ville": 1, "paiement.mode": 1,
                },
            }).sort({ date_commande: -1 }).skip(saut).limit(limite).toArray(),
            commandes.countDocuments({ client_id: clientId }),
        ]);
        res.json({ commandes: liste, page, limite, total, pages: Math.ceil(total / limite) });
    });

    return router;
}
