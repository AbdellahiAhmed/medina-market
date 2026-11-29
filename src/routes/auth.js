import { Router } from "express";
import { effacerEchecsConnexion, fermerSession, limiterConnexions, noterEchecConnexion, ouvrirSession } from "../auth.js";
import { ErreurHttp, texte } from "../validation.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Certains emails de la base sont en majuscules : comparaison sans casse ni accents.
// ponytail: la collation n'utilise pas l'index email_1 (parcours de ~2 000 clients) ;
// créer un index avec la même collation si la collection grossit.
const SANS_CASSE = { collation: { locale: "fr", strength: 2 } };

function corpsObjet(req) {
    if (typeof req.body !== "object" || req.body === null || Array.isArray(req.body)) {
        throw new ErreurHttp(400, "le corps de la requête doit être un objet JSON");
    }
    return req.body;
}

export function routesAuth(db) {
    const router = Router();

    async function profil(session) {
        if (session.role === "client") {
            const client = await db.collection("clients").findOne({ _id: session.client_id }, { projection: { prenom: 1, nom: 1, fidelite: 1 } });
            return { role: "client", client_id: session.client_id, nom: client ? `${client.prenom} ${client.nom}` : session.client_id, fidelite: client?.fidelite };
        }
        const vendeur = await db.collection("vendeurs").findOne({ _id: session.vendeur_id }, { projection: { nom_boutique: 1 } });
        return { role: "vendeur", vendeur_id: session.vendeur_id, nom: vendeur?.nom_boutique ?? session.vendeur_id };
    }

    // Connexion par email seul : la base fournie ne contient pas de mot de passe.
    // Chaque espace a sa page : « client » cherche dans clients, « vendeur » dans vendeurs.contact.
    router.post("/auth/connexion", limiterConnexions, async (req, res) => {
        const corps = corpsObjet(req);
        const email = texte(corps.email, "email", { max: 120, motif: EMAIL });
        if (!email) throw new ErreurHttp(400, "email est obligatoire");
        if (corps.espace !== "client" && corps.espace !== "vendeur") throw new ErreurHttp(400, "espace doit valoir client ou vendeur");

        const client = corps.espace === "client"
            ? await db.collection("clients").findOne({ email }, { ...SANS_CASSE, projection: { _id: 1 } }) : null;
        const vendeur = corps.espace === "vendeur"
            ? await db.collection("vendeurs").findOne({ "contact.email": email }, { ...SANS_CASSE, projection: { _id: 1 } }) : null;
        if (!client && !vendeur) {
            noterEchecConnexion(req);
            throw new ErreurHttp(401, corps.espace === "client" ? "Aucun client n'utilise cet email" : "Aucune boutique n'utilise cet email de contact");
        }
        effacerEchecsConnexion(req);
        const session = client ? { role: "client", client_id: client._id } : { role: "vendeur", vendeur_id: vendeur._id };
        await ouvrirSession(db, res, session);
        res.json({ utilisateur: await profil(session) });
    });

    router.post("/auth/deconnexion", async (req, res) => {
        await fermerSession(db, req, res);
        res.status(204).end();
    });

    router.get("/auth/moi", async (req, res) => {
        res.json({ utilisateur: req.session ? await profil(req.session) : null });
    });

    return router;
}
