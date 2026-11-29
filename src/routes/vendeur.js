import { Router } from "express";
import { exiger } from "../auth.js";
import { prixActuel } from "../prix.js";
import { ErreurHttp, identifiant, nombre, pagination, texte } from "../validation.js";

const TAILLES = ["XS", "S", "M", "L", "XL", "XXL"];

// Espace vendeur : le vendeur_id vient toujours de la session. Chaque filtre
// le contient, donc un vendeur ne peut ni lire ni modifier les données d'un autre.
export function routesVendeur(db) {
    const router = Router();
    const commandes = db.collection("commandes");
    const produits = db.collection("produits");
    router.use("/vendeur", exiger("vendeur"));

    // F6 : tableau de bord du vendeur, 3 pipelines d'agrégation en parallèle.
    router.get("/vendeur/tableau-de-bord", async (req, res) => {
        const vendeurId = req.session.vendeur_id;
        const annee = nombre(req.query.annee, "annee", { min: 2020, max: 2100, entier: true, defaut: 2025 });
        const periode = { $gte: new Date(Date.UTC(annee, 0, 1)), $lt: new Date(Date.UTC(annee + 1, 0, 1)) };
        const sesLignes = [
            { $match: { "lignes.vendeur_id": vendeurId } },
            { $unwind: "$lignes" },
            { $match: { "lignes.vendeur_id": vendeurId } },
        ];
        const montantLigne = { $multiply: ["$lignes.prix_unitaire", "$lignes.quantite"] };

        const [vendeur, mensuel, meilleuresVentes, notes, catalogue] = await Promise.all([
            db.collection("vendeurs").findOne({ _id: vendeurId }, { projection: { nom_boutique: 1, taux_commission: 1, certifie: 1, "adresse.ville": 1 } }),

            // Chiffre d'affaires mensuel : lignes du vendeur dans les commandes livrées.
            commandes.aggregate([
                { $match: { statut: "livree", date_commande: periode } },
                ...sesLignes,
                { $group: { _id: { $month: "$date_commande" }, chiffreAffaires: { $sum: montantLigne }, commandes: { $addToSet: "$_id" } } },
                { $project: { _id: 0, mois: "$_id", chiffreAffaires: { $round: ["$chiffreAffaires", 2] }, commandes: { $size: "$commandes" } } },
            ]).toArray(),

            // Meilleures ventes (hors commandes annulées ou retournées).
            commandes.aggregate([
                { $match: { statut: { $nin: ["annulee", "retournee"] }, date_commande: periode } },
                ...sesLignes,
                { $group: {
                    _id: "$lignes.produit_id",
                    nom: { $first: "$lignes.nom" },
                    categorie: { $first: "$lignes.categorie" },
                    quantite: { $sum: "$lignes.quantite" },
                    chiffreAffaires: { $sum: montantLigne },
                } },
                { $sort: { quantite: -1, chiffreAffaires: -1 } },
                { $limit: 10 },
                { $set: { chiffreAffaires: { $round: ["$chiffreAffaires", 2] } } },
            ]).toArray(),

            // Note moyenne par catégorie, pondérée, lue dans evaluation (dénormalisé).
            produits.aggregate([
                { $match: { vendeur_id: vendeurId, "evaluation.nb_avis": { $gt: 0 } } },
                { $group: {
                    _id: "$categorie",
                    points: { $sum: { $multiply: ["$evaluation.moyenne", "$evaluation.nb_avis"] } },
                    avis: { $sum: "$evaluation.nb_avis" },
                } },
                { $project: { _id: 0, categorie: "$_id", avis: 1, points: 1, note: { $round: [{ $divide: ["$points", "$avis"] }, 2] } } },
                { $sort: { note: -1 } },
            ]).toArray(),

            // État du catalogue : produits actifs, en rupture, stock faible.
            produits.aggregate([
                { $match: { vendeur_id: vendeurId } },
                { $group: {
                    _id: null,
                    produits: { $sum: 1 },
                    actifs: { $sum: { $cond: ["$actif", 1, 0] } },
                    ruptures: { $sum: { $cond: [{ $lte: ["$stock", 0] }, 1, 0] } },
                    stockFaible: { $sum: { $cond: [{ $and: [{ $gt: ["$stock", 0] }, { $lt: ["$stock", 5] }] }, 1, 0] } },
                } },
            ]).toArray(),
        ]);
        if (!vendeur) throw new ErreurHttp(404, "Vendeur introuvable");

        const parMois = new Map(mensuel.map((m) => [m.mois, m]));
        const chiffreAffairesMensuel = Array.from({ length: 12 }, (_, i) => parMois.get(i + 1) ?? { mois: i + 1, chiffreAffaires: 0, commandes: 0 });
        const chiffreAffaires = chiffreAffairesMensuel.reduce((s, m) => s + m.chiffreAffaires, 0);
        const nbCommandes = chiffreAffairesMensuel.reduce((s, m) => s + m.commandes, 0);
        const totalAvis = notes.reduce((s, n) => s + n.avis, 0);
        const totalPoints = notes.reduce((s, n) => s + n.points, 0);
        const arrondi2 = (n) => Math.round(n * 100) / 100;

        res.json({
            annee,
            vendeur,
            indicateurs: {
                chiffreAffaires: arrondi2(chiffreAffaires),
                commandesLivrees: nbCommandes,
                panierMoyen: nbCommandes ? arrondi2(chiffreAffaires / nbCommandes) : 0,
                commission: arrondi2(chiffreAffaires * vendeur.taux_commission),
                noteMoyenne: totalAvis ? arrondi2(totalPoints / totalAvis) : null,
                nombreAvis: totalAvis,
            },
            catalogue: catalogue[0] ?? { produits: 0, actifs: 0, ruptures: 0, stockFaible: 0 },
            chiffreAffairesMensuel,
            meilleuresVentes,
            notesParCategorie: notes.map(({ points, ...reste }) => reste),
        });
    });

    // Produits du vendeur, les ruptures et stocks faibles en premier.
    router.get("/vendeur/produits", async (req, res) => {
        const q = texte(req.query.q, "q", { max: 80 });
        const { page, limite, saut } = pagination(req.query, { limiteParDefaut: 20, limiteMax: 50 });
        const filtre = { vendeur_id: req.session.vendeur_id };
        if (q) filtre.$text = { $search: q };
        const [liste, total] = await Promise.all([
            produits.find(filtre, {
                projection: { sku: 1, nom: 1, categorie: 1, sous_categorie: 1, prix: 1, promotion: 1, stock: 1, actif: 1, variantes: 1, evaluation: 1 },
            }).sort({ stock: 1, nom: 1 }).skip(saut).limit(limite).toArray(),
            produits.countDocuments(filtre),
        ]);
        res.json({
            produits: liste.map((p) => ({ ...p, prix_actuel: prixActuel(p) })),
            page, limite, total, pages: Math.ceil(total / limite),
        });
    });

    // Modifier le stock : { stock } pour un produit simple, { taille, stock } pour
    // une variante ; dans ce cas le stock total est recalculé dans la même requête.
    router.patch("/vendeur/produits/:id/stock", async (req, res) => {
        const _id = identifiant(req.params.id, "id");
        const corps = req.body ?? {};
        const stock = nombre(corps.stock, "stock", { min: 0, max: 100000, entier: true });
        if (stock === undefined) throw new ErreurHttp(400, "stock est obligatoire");
        const taille = corps.taille === undefined ? undefined : texte(corps.taille, "taille", { max: 4 });
        if (taille !== undefined && !TAILLES.includes(taille)) throw new ErreurHttp(400, `taille doit valoir : ${TAILLES.join(", ")}`);

        const filtre = { _id, vendeur_id: req.session.vendeur_id };
        let maj;
        if (taille) {
            filtre["variantes.taille"] = taille;
            // Pipeline de mise à jour : on remplace la variante puis on resomme.
            maj = [
                { $set: { variantes: { $map: {
                    input: "$variantes", as: "v",
                    in: { $cond: [{ $eq: ["$$v.taille", taille] }, { $mergeObjects: ["$$v", { stock }] }, "$$v"] },
                } } } },
                { $set: { stock: { $sum: "$variantes.stock" } } },
            ];
        } else {
            // Un produit à variantes se règle taille par taille.
            filtre.variantes = { $not: { $elemMatch: { taille: { $exists: true } } } };
            maj = { $set: { stock } };
        }

        const produit = await produits.findOneAndUpdate(filtre, maj, {
            returnDocument: "after",
            projection: { sku: 1, nom: 1, stock: 1, variantes: 1 },
        });
        if (!produit) {
            const existe = await produits.countDocuments({ _id, vendeur_id: req.session.vendeur_id }, { limit: 1 });
            if (!existe) throw new ErreurHttp(404, "Produit introuvable dans votre catalogue");
            throw new ErreurHttp(400, taille ? `La taille ${taille} n'existe pas pour ce produit` : "Ce produit a des tailles : indiquez la taille à modifier");
        }
        res.json(produit);
    });

    // Commandes qui contiennent au moins un produit du vendeur ; seules ses lignes
    // sont renvoyées ($filter), pas celles des autres boutiques.
    router.get("/vendeur/commandes", async (req, res) => {
        const vendeurId = req.session.vendeur_id;
        const { page, limite, saut } = pagination(req.query, { limiteParDefaut: 15, limiteMax: 50 });
        const filtre = { "lignes.vendeur_id": vendeurId };
        const [liste, total] = await Promise.all([
            commandes.aggregate([
                { $match: filtre },
                { $sort: { date_commande: -1 } },
                { $skip: saut },
                { $limit: limite },
                { $project: {
                    numero: 1, date_commande: 1, statut: 1, historique_statuts: 1,
                    "livraison.adresse.ville": 1, "livraison.transporteur": 1,
                    lignes: { $filter: { input: "$lignes", as: "l", cond: { $eq: ["$$l.vendeur_id", vendeurId] } } },
                } },
                { $set: { montantVendeur: { $round: [{ $sum: { $map: { input: "$lignes", as: "l", in: { $multiply: ["$$l.prix_unitaire", "$$l.quantite"] } } } }, 3] } } },
            ]).toArray(),
            commandes.countDocuments(filtre),
        ]);
        res.json({ commandes: liste, page, limite, total, pages: Math.ceil(total / limite) });
    });

    return router;
}
