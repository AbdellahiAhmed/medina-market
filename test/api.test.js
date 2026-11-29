// Tests de l'API sur une base jetable (medina_test_<horodatage>), supprimée à la fin.
// Prérequis : un serveur MongoDB accessible via MONGODB_URI (localhost par défaut).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MongoClient, ObjectId } from "mongodb";
import { creerApp } from "../src/app.js";
import { preparerCompteurs } from "../src/compteurs.js";
import { creerIndex } from "../src/indexes.js";

const client = new MongoClient(process.env.MONGODB_URI || "mongodb://localhost:27017");
const db = client.db(`medina_test_${Date.now()}`);
let serveur;
let base;

const ids = {
    tapis: new ObjectId(), huile: new ObjectId(), foulard: new ObjectId(), retire: new ObjectId(), autre: new ObjectId(),
};

// Chaque « navigateur » garde son propre cookie de session.
function navigateur() {
    let cookie = "";
    return async function appel(chemin, { methode = "GET", corps } = {}) {
        const reponse = await fetch(base + chemin, {
            method: methode,
            headers: { "content-type": "application/json", ...(cookie && { cookie }) },
            body: corps === undefined ? undefined : JSON.stringify(corps),
        });
        const recu = reponse.headers.get("set-cookie");
        if (recu) cookie = recu.split(";")[0];
        const texte = await reponse.text();
        return { statut: reponse.status, corps: texte ? JSON.parse(texte) : null, cookie: recu };
    };
}

const visiteur = navigateur();
const imen = navigateur();
const atelier = navigateur();

const commander = (lignes) => imen("/api/commandes", { methode: "POST", corps: { mode_paiement: "e-dinar", lignes } });

before(async () => {
    await client.connect();
    await db.collection("vendeurs").insertMany([
        { _id: "V001", nom_boutique: "Atelier test", taux_commission: 0.1, contact: { email: "atelier@test.tn" } },
        { _id: "V002", nom_boutique: "Autre boutique", taux_commission: 0.08, contact: { email: "autre@test.tn" } },
    ]);
    await db.collection("clients").insertOne({
        _id: "C00001", prenom: "Imen", nom: "Bouzid", email: "IMEN@test.tn",
        adresses: [{ rue: "1 rue de Rome", ville: "Tunis", gouvernorat: "Tunis", code_postal: "1000", par_defaut: true }],
        fidelite: { niveau: "or", points: 10 },
    });
    const commun = { vendeur_id: "V001", actif: true, tags: [], evaluation: { moyenne: null, nb_avis: 0 } };
    await db.collection("produits").insertMany([
        { ...commun, _id: ids.tapis, sku: "ART-1", nom: "Tapis kilim rouge", description: "Kilim tissé main à Kairouan",
          categorie: "Artisanat", prix: 400, stock: 2, tags: ["fait main"], caracteristiques: { matiere: "laine" },
          evaluation: { moyenne: 4.5, nb_avis: 2 } },
        { ...commun, _id: ids.huile, sku: "ALI-1", nom: "Huile d'olive bio", description: "Huile de Sfax",
          categorie: "Alimentation", prix: 30, stock: 100, promotion: { pourcentage: 10, date_fin: new Date("2099-01-01") } },
        { ...commun, _id: ids.foulard, sku: "MOD-1", nom: "Foulard en lin", description: "Foulard léger",
          categorie: "Mode", prix: 60, stock: 5, variantes: [{ taille: "M", stock: 2 }, { taille: "L", stock: 3 }] },
        { ...commun, _id: ids.retire, sku: "MAI-1", nom: "Lampe retirée", description: "Hors catalogue",
          categorie: "Maison", prix: 80, stock: 9, actif: false },
        { ...commun, _id: ids.autre, vendeur_id: "V002", sku: "MAI-2", nom: "Plat de Nabeul", description: "Céramique",
          categorie: "Maison", prix: 45, stock: 7 },
    ]);
    await db.collection("avis").insertMany([
        { produit_id: ids.tapis, client_id: "C00001", note: 5, titre: "Superbe", date: new Date("2025-03-01") },
        { produit_id: ids.tapis, client_id: "C00001", note: 4, titre: "Bien", date: new Date("2025-05-01") },
    ]);
    await creerIndex(db);
    await preparerCompteurs(db);
    serveur = creerApp(db).listen(0);
    base = `http://localhost:${serveur.address().port}`;
});

after(async () => {
    serveur?.close();
    await db.dropDatabase();
    await client.close();
});

describe("Authentification", () => {
    test("refuse un email inconnu et un opérateur à la place de l'email", async () => {
        assert.equal((await visiteur("/api/auth/connexion", { methode: "POST", corps: { email: "personne@test.tn", espace: "client" } })).statut, 401);
        assert.equal((await visiteur("/api/auth/connexion", { methode: "POST", corps: { email: { $ne: null }, espace: "client" } })).statut, 400);
        assert.equal((await visiteur("/api/auth/connexion", { methode: "POST", corps: { email: "pas-un-email", espace: "client" } })).statut, 400);
        assert.equal((await visiteur("/api/auth/moi")).corps.utilisateur, null);
    });

    test("connexion client sans tenir compte de la casse : cookie httpOnly, session stockée par empreinte", async () => {
        const { statut, corps, cookie } = await imen("/api/auth/connexion", { methode: "POST", corps: { email: "imen@test.tn", espace: "client" } });
        assert.equal(statut, 200);
        assert.equal(corps.utilisateur.role, "client");
        assert.match(cookie, /HttpOnly/i);
        assert.match(cookie, /SameSite=Lax/i);
        const jeton = cookie.split(";")[0].split("=")[1];
        assert.equal(await db.collection("sessions").countDocuments({ _id: jeton }), 0);
        assert.equal(await db.collection("sessions").countDocuments({ client_id: "C00001" }), 1);
    });

    test("connexion vendeur par l'email de contact", async () => {
        const { statut, corps } = await atelier("/api/auth/connexion", { methode: "POST", corps: { email: "atelier@test.tn", espace: "vendeur" } });
        assert.equal(statut, 200);
        assert.deepEqual([corps.utilisateur.role, corps.utilisateur.nom], ["vendeur", "Atelier test"]);
    });

    test("chaque espace n'accepte que ses propres emails", async () => {
        const essai = (email, espace) => visiteur("/api/auth/connexion", { methode: "POST", corps: { email, espace } });
        assert.equal((await essai("atelier@test.tn", "client")).statut, 401);
        assert.equal((await essai("imen@test.tn", "vendeur")).statut, 401);
        assert.equal((await essai("imen@test.tn", "admin")).statut, 400);
    });

    test("l'inscription n'existe pas", async () => {
        assert.equal((await visiteur("/api/auth/inscription", { methode: "POST", corps: { email: "sami@test.tn" } })).statut, 404);
    });

    test("trop d'échecs de connexion : 429", async () => {
        const intrus = navigateur();
        let statut;
        for (let i = 0; i < 11; i++) {
            statut = (await intrus("/api/auth/connexion", { methode: "POST", corps: { email: `inconnu${i}@test.tn`, espace: "client" } })).statut;
        }
        assert.equal(statut, 429);
    });
});

describe("F1 à F3 : catalogue public", () => {
    test("filtre, trie et n'affiche pas les produits retirés", async () => {
        const { statut, corps } = await visiteur("/api/produits?categorie=Artisanat&prixMin=50&tri=prix_desc");
        assert.equal(statut, 200);
        assert.deepEqual(corps.produits.map((p) => p.sku), ["ART-1"]);
        const tous = await visiteur("/api/produits?limite=2&tri=prix_asc");
        assert.equal(tous.corps.total, 4);
        assert.equal(tous.corps.produits[0].prix_actuel, 27);
    });

    test("recherche plein texte et paramètres invalides", async () => {
        assert.equal((await visiteur("/api/produits?q=kilim")).corps.produits[0].sku, "ART-1");
        assert.equal((await visiteur("/api/produits?categorie=Mode&categorie=Maison")).statut, 400);
        assert.equal((await visiteur("/api/produits?prixMin=abc")).statut, 400);
    });

    test("fiche produit et avis paginés", async () => {
        assert.equal((await visiteur(`/api/produits/${ids.tapis}`)).corps.caracteristiques.matiere, "laine");
        assert.equal((await visiteur("/api/produits/abc")).statut, 400);
        assert.equal((await visiteur(`/api/produits/${new ObjectId()}`)).statut, 404);
        const { corps } = await visiteur(`/api/produits/${ids.tapis}/avis?limite=1`);
        assert.deepEqual([corps.total, corps.avis[0].titre, corps.avis[0].auteur], [2, "Bien", "Imen"]);
    });
});

describe("F4 et F5 : espace client", () => {
    test("un visiteur ne peut pas commander, un vendeur non plus", async () => {
        assert.equal((await visiteur("/api/commandes", { methode: "POST", corps: { mode_paiement: "e-dinar", lignes: [] } })).statut, 401);
        assert.equal((await atelier("/api/commandes", { methode: "POST", corps: { mode_paiement: "e-dinar", lignes: [] } })).statut, 403);
    });

    test("crée la commande pour le client connecté, même si le corps en désigne un autre", async () => {
        const { statut, corps } = await imen("/api/commandes", { methode: "POST", corps: {
            client_id: "C99999", mode_paiement: "e-dinar", lignes: [{ produit_id: String(ids.huile), quantite: 2 }],
        } });
        assert.equal(statut, 201);
        assert.equal(corps.client_id, "C00001");
        assert.match(corps.numero, /^CMD-\d{4}-000001$/);
        assert.deepEqual([corps.sous_total, corps.frais_livraison], [54, 8]);
        assert.equal((await db.collection("produits").findOne({ _id: ids.huile })).stock, 98);
    });

    test("décrémente la variante choisie", async () => {
        assert.equal((await commander([{ produit_id: String(ids.foulard), quantite: 1, taille: "M" }])).statut, 201);
        const foulard = await db.collection("produits").findOne({ _id: ids.foulard });
        assert.deepEqual([foulard.stock, foulard.variantes[0].stock], [4, 1]);
    });

    test("aucune survente quand plusieurs commandes visent les dernières pièces", async () => {
        const reponses = await Promise.all(Array.from({ length: 5 }, () => commander([{ produit_id: String(ids.tapis), quantite: 1 }])));
        assert.deepEqual(reponses.map((r) => r.statut).sort(), [201, 201, 409, 409, 409]);
        assert.equal((await db.collection("produits").findOne({ _id: ids.tapis })).stock, 0);
    });

    test("rend le stock déjà réservé si une ligne échoue", async () => {
        const { statut } = await commander([
            { produit_id: String(ids.huile), quantite: 1 },
            { produit_id: String(ids.foulard), quantite: 3, taille: "L" },
            { produit_id: String(ids.foulard), quantite: 5, taille: "M" },
        ]);
        assert.equal(statut, 409);
        const foulard = await db.collection("produits").findOne({ _id: ids.foulard });
        assert.equal((await db.collection("produits").findOne({ _id: ids.huile })).stock, 98);
        assert.deepEqual([foulard.stock, foulard.variantes[1].stock], [4, 3]);
    });

    test("valide les lignes de commande", async () => {
        assert.equal((await commander([{ produit_id: String(ids.foulard), quantite: 1 }])).statut, 400);
        assert.equal((await commander([{ produit_id: String(ids.huile), quantite: 0 }])).statut, 400);
        assert.equal((await commander([{ produit_id: { $ne: null }, quantite: 1 }])).statut, 400);
        assert.equal((await commander([{ produit_id: String(ids.retire), quantite: 1 }])).statut, 404);
    });

    test("le client ne voit que ses commandes, la plus récente d'abord", async () => {
        assert.equal((await visiteur("/api/moi/commandes")).statut, 401);
        const { statut, corps } = await imen("/api/moi/commandes");
        assert.equal(statut, 200);
        assert.equal(corps.total, 4);
        assert.ok(corps.commandes.every((c, i, l) => i === 0 || l[i - 1].date_commande >= c.date_commande));
    });
});

describe("F6 : espace vendeur", () => {
    test("réservé aux vendeurs", async () => {
        assert.equal((await visiteur("/api/vendeur/tableau-de-bord")).statut, 401);
        assert.equal((await imen("/api/vendeur/tableau-de-bord")).statut, 403);
    });

    test("tableau de bord du vendeur connecté", async () => {
        const { statut, corps } = await atelier(`/api/vendeur/tableau-de-bord?annee=${new Date().getUTCFullYear()}`);
        assert.equal(statut, 200);
        assert.equal(corps.vendeur._id, "V001");
        assert.equal(corps.chiffreAffairesMensuel.length, 12);
        assert.deepEqual(corps.meilleuresVentes.slice(0, 2).map((v) => v.nom), ["Tapis kilim rouge", "Huile d'olive bio"]);
        assert.equal(corps.indicateurs.noteMoyenne, 4.5);
        assert.equal(corps.catalogue.produits, 4);
    });

    test("ne liste que ses produits", async () => {
        const { corps } = await atelier("/api/vendeur/produits");
        assert.equal(corps.total, 4);
        assert.ok(!corps.produits.some((p) => p.sku === "MAI-2"));
    });

    test("modifie le stock d'un produit simple, refuse celui d'un autre vendeur", async () => {
        const ok = await atelier(`/api/vendeur/produits/${ids.huile}/stock`, { methode: "PATCH", corps: { stock: 150 } });
        assert.deepEqual([ok.statut, ok.corps.stock], [200, 150]);
        assert.equal((await atelier(`/api/vendeur/produits/${ids.autre}/stock`, { methode: "PATCH", corps: { stock: 0 } })).statut, 404);
        assert.equal((await db.collection("produits").findOne({ _id: ids.autre })).stock, 7);
        assert.equal((await atelier(`/api/vendeur/produits/${ids.huile}/stock`, { methode: "PATCH", corps: { stock: -3 } })).statut, 400);
    });

    test("modifie une taille et recalcule le stock total", async () => {
        const { statut, corps } = await atelier(`/api/vendeur/produits/${ids.foulard}/stock`, { methode: "PATCH", corps: { taille: "L", stock: 10 } });
        assert.equal(statut, 200);
        assert.deepEqual([corps.stock, corps.variantes[1].stock], [11, 10]);
        assert.equal((await atelier(`/api/vendeur/produits/${ids.foulard}/stock`, { methode: "PATCH", corps: { stock: 3 } })).statut, 400);
    });

    test("commandes reçues : uniquement ses lignes", async () => {
        const { statut, corps } = await atelier("/api/vendeur/commandes");
        assert.equal(statut, 200);
        assert.ok(corps.total >= 4);
        assert.ok(corps.commandes.every((c) => c.lignes.every((l) => l.vendeur_id === "V001")));
    });
});

describe("Sessions", () => {
    test("la déconnexion supprime la session", async () => {
        assert.equal((await imen("/api/auth/deconnexion", { methode: "POST" })).statut, 204);
        assert.equal(await db.collection("sessions").countDocuments({ client_id: "C00001" }), 0);
        assert.equal((await imen("/api/moi/commandes")).statut, 401);
    });

    test("index TTL sur la date d'expiration", async () => {
        const index = (await db.collection("sessions").indexes()).find((i) => i.name === "sessions_expiration");
        assert.equal(index.expireAfterSeconds, 0);
    });
});
