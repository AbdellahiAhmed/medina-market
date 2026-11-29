// Sessions, uniquement avec node:crypto.
// Le cookie contient un jeton aléatoire ; la base ne garde que son empreinte
// SHA-256, et l'index TTL sur sessions.expire_le supprime les sessions expirées.
import { createHash, randomBytes } from "node:crypto";
import { ErreurHttp } from "./validation.js";

const COOKIE = "medina_session";
export const DUREE_SESSION_MS = 7 * 24 * 60 * 60 * 1000;

const empreinte = (jeton) => createHash("sha256").update(jeton).digest("base64url");

function lireCookie(req) {
    for (const morceau of (req.headers.cookie ?? "").split(";")) {
        const [nom, ...valeur] = morceau.trim().split("=");
        if (nom === COOKIE) return valeur.join("=");
    }
    return null;
}

function optionsCookie() {
    return {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
    };
}

export async function ouvrirSession(db, res, compte) {
    const jeton = randomBytes(32).toString("base64url");
    const expire = new Date(Date.now() + DUREE_SESSION_MS);
    await db.collection("sessions").insertOne({
        _id: empreinte(jeton),
        role: compte.role,
        ...(compte.client_id && { client_id: compte.client_id }),
        ...(compte.vendeur_id && { vendeur_id: compte.vendeur_id }),
        expire_le: expire,
    });
    res.cookie(COOKIE, jeton, { ...optionsCookie(), expires: expire });
}

export async function fermerSession(db, req, res) {
    const jeton = lireCookie(req);
    if (jeton) await db.collection("sessions").deleteOne({ _id: empreinte(jeton) });
    res.clearCookie(COOKIE, optionsCookie());
}

// Attache req.session (ou null) à chaque requête de l'API.
export function chargerSession(db) {
    return async (req, res, next) => {
        req.session = null;
        const jeton = lireCookie(req);
        if (jeton) {
            const session = await db.collection("sessions").findOne({ _id: empreinte(jeton), expire_le: { $gt: new Date() } });
            if (session) req.session = session;
        }
        next();
    };
}

export function exiger(role) {
    return (req, res, next) => {
        if (!req.session) throw new ErreurHttp(401, "Connectez-vous pour continuer");
        if (req.session.role !== role) throw new ErreurHttp(403, "Cet espace est réservé aux comptes " + role);
        next();
    };
}

// Limite les échecs de connexion par adresse IP.
// ponytail: compteur en mémoire, propre à un seul processus ; passer à une
// collection MongoDB avec TTL si l'API tourne sur plusieurs instances.
const FENETRE_MS = 15 * 60 * 1000;
const MAX_ECHECS = 10;
const echecs = new Map();

export function limiterConnexions(req, res, next) {
    const entree = echecs.get(req.ip);
    if (entree && entree.debut + FENETRE_MS > Date.now() && entree.nombre >= MAX_ECHECS) {
        res.set("Retry-After", String(Math.ceil((entree.debut + FENETRE_MS - Date.now()) / 1000)));
        throw new ErreurHttp(429, "Trop de tentatives de connexion. Réessayez dans quelques minutes.");
    }
    next();
}

export function noterEchecConnexion(req) {
    const entree = echecs.get(req.ip);
    if (!entree || entree.debut + FENETRE_MS < Date.now()) echecs.set(req.ip, { debut: Date.now(), nombre: 1 });
    else entree.nombre++;
}

export const effacerEchecsConnexion = (req) => echecs.delete(req.ip);
