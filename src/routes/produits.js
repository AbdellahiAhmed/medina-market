import { Router } from "express";
import { prixActuel } from "../prix.js";
import { ErreurHttp, booleen, choix, identifiant, nombre, pagination, texte } from "../validation.js";

export const CATEGORIES = ["Alimentation", "Artisanat", "Beauté", "Maison", "Mode", "Électronique"];

const TRIS = {
    prix_asc: { prix: 1, _id: 1 },
    prix_desc: { prix: -1, _id: 1 },
    note: { "evaluation.moyenne": -1, "evaluation.nb_avis": -1, _id: 1 },
    recent: { date_ajout: -1, _id: 1 },
    pertinence: { score: { $meta: "textScore" }, _id: 1 },
};

const CARTE_PRODUIT = {
    sku: 1, nom: 1, categorie: 1, sous_categorie: 1, prix: 1, stock: 1,
    tags: 1, promotion: 1, evaluation: 1,
};

const avecPrixActuel = (produit) => ({ ...produit, prix_actuel: prixActuel(produit) });

export function routesProduits(db) {
    const router = Router();
    const produits = db.collection("produits");

    // F1 + F2 : catalogue filtré, trié, paginé, avec recherche plein texte (q).
    router.get("/produits", async (req, res) => {
        const q = texte(req.query.q, "q", { max: 80 });
        const categorie = choix(req.query.categorie, "categorie", CATEGORIES);
        const tag = texte(req.query.tag, "tag", { max: 40 });
        const prixMin = nombre(req.query.prixMin, "prixMin", { min: 0, max: 1e6 });
        const prixMax = nombre(req.query.prixMax, "prixMax", { min: 0, max: 1e6 });
        const enStock = booleen(req.query.enStock, "enStock");
        const tri = choix(req.query.tri, "tri", Object.keys(TRIS), q ? "pertinence" : "prix_asc");
        const { page, limite, saut } = pagination(req.query);

        if (tri === "pertinence" && !q) throw new ErreurHttp(400, "le tri par pertinence demande une recherche (q)");
        if (prixMin !== undefined && prixMax !== undefined && prixMin > prixMax) {
            throw new ErreurHttp(400, "prixMin doit être inférieur ou égal à prixMax");
        }

        // Le filtre ne contient que des valeurs validées et typées.
        const filtre = { actif: true };
        if (categorie) filtre.categorie = categorie;
        if (tag) filtre.tags = tag;
        if (prixMin !== undefined || prixMax !== undefined) {
            filtre.prix = {};
            if (prixMin !== undefined) filtre.prix.$gte = prixMin;
            if (prixMax !== undefined) filtre.prix.$lte = prixMax;
        }
        if (enStock) filtre.stock = { $gt: 0 };
        if (q) filtre.$text = { $search: q };

        const projection = q ? { ...CARTE_PRODUIT, score: { $meta: "textScore" } } : CARTE_PRODUIT;
        const [liste, total] = await Promise.all([
            produits.find(filtre, { projection }).sort(TRIS[tri]).skip(saut).limit(limite).toArray(),
            produits.countDocuments(filtre),
        ]);

        res.json({
            produits: liste.map(avecPrixActuel),
            page,
            limite,
            total,
            pages: Math.ceil(total / limite),
            tri,
        });
    });

    // Valeurs proposées par les filtres de l'interface.
    router.get("/meta", async (req, res) => {
        const [tags, comptes] = await Promise.all([
            produits.distinct("tags", { actif: true }),
            produits.aggregate([{ $match: { actif: true } }, { $group: { _id: "$categorie", produits: { $sum: 1 } } }]).toArray(),
        ]);
        const parCategorie = Object.fromEntries(comptes.map((c) => [c._id, c.produits]));
        res.json({
            categories: CATEGORIES.map((nom) => ({ nom, produits: parCategorie[nom] ?? 0 })),
            tags: tags.sort((a, b) => a.localeCompare(b, "fr")),
        });
    });

    // F3 : fiche produit. Le document est renvoyé tel quel : les champs de
    // caracteristiques et les variantes varient selon la catégorie.
    router.get("/produits/:id", async (req, res) => {
        const _id = identifiant(req.params.id, "id");
        const produit = await produits.findOne({ _id });
        if (!produit) throw new ErreurHttp(404, "Produit introuvable");

        const vendeur = await db.collection("vendeurs").findOne(
            { _id: produit.vendeur_id },
            { projection: { nom_boutique: 1, certifie: 1, "adresse.ville": 1 } },
        );
        res.json({ ...avecPrixActuel(produit), vendeur });
    });

    // F3 : avis du produit, du plus récent au plus ancien (index produit_id + date).
    router.get("/produits/:id/avis", async (req, res) => {
        const produitId = identifiant(req.params.id, "id");
        const { page, limite, saut } = pagination(req.query, { limiteParDefaut: 5, limiteMax: 20 });

        const existe = await produits.countDocuments({ _id: produitId }, { limit: 1 });
        if (!existe) throw new ErreurHttp(404, "Produit introuvable");

        const avis = db.collection("avis");
        const [liste, total] = await Promise.all([
            avis.aggregate([
                { $match: { produit_id: produitId } },
                { $sort: { date: -1, _id: 1 } },
                { $skip: saut },
                { $limit: limite },
                // Jointure sur la page seulement : au plus `limite` lectures de clients.
                { $lookup: { from: "clients", localField: "client_id", foreignField: "_id", as: "client" } },
                { $project: {
                    note: 1, titre: 1, commentaire: 1, date: 1, achat_verifie: 1, votes_utiles: 1, reponse_vendeur: 1,
                    auteur: { $first: "$client.prenom" },
                } },
            ]).toArray(),
            avis.countDocuments({ produit_id: produitId }),
        ]);

        res.json({ avis: liste, page, limite, total, pages: Math.ceil(total / limite) });
    });

    return router;
}
