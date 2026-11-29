// Validation des entrées. Chaque fonction accepte uniquement le type attendu :
// un objet comme {"$ne": null} est refusé (400) au lieu d'arriver dans un filtre
// MongoDB, ce qui bloque l'injection NoSQL.
import { ObjectId } from "mongodb";

export class ErreurHttp extends Error {
    constructor(statut, message) {
        super(message);
        this.statut = statut;
    }
}

const absent = (valeur) => valeur === undefined || valeur === "";

export function texte(valeur, champ, { max = 100, motif, defaut } = {}) {
    if (absent(valeur)) return defaut;
    if (typeof valeur !== "string") throw new ErreurHttp(400, `${champ} doit être une chaîne`);
    const propre = valeur.trim();
    if (propre.length === 0 || propre.length > max) {
        throw new ErreurHttp(400, `${champ} doit contenir entre 1 et ${max} caractères`);
    }
    if (motif && !motif.test(propre)) throw new ErreurHttp(400, `${champ} a un format invalide`);
    return propre;
}

export function nombre(valeur, champ, { min = -Infinity, max = Infinity, entier = false, defaut } = {}) {
    if (absent(valeur)) return defaut;
    const n = typeof valeur === "number" ? valeur : typeof valeur === "string" ? Number(valeur) : NaN;
    if (!Number.isFinite(n) || (entier && !Number.isInteger(n)) || n < min || n > max) {
        throw new ErreurHttp(400, `${champ} doit être un ${entier ? "entier" : "nombre"} entre ${min} et ${max}`);
    }
    return n;
}

export function choix(valeur, champ, valeursPermises, defaut) {
    if (absent(valeur)) return defaut;
    if (typeof valeur !== "string" || !valeursPermises.includes(valeur)) {
        throw new ErreurHttp(400, `${champ} doit valoir : ${valeursPermises.join(", ")}`);
    }
    return valeur;
}

export function booleen(valeur, champ) {
    if (absent(valeur)) return undefined;
    if (valeur === true || valeur === "true") return true;
    if (valeur === false || valeur === "false") return false;
    throw new ErreurHttp(400, `${champ} doit valoir true ou false`);
}

export function identifiant(valeur, champ) {
    if (typeof valeur !== "string" || !ObjectId.isValid(valeur) || valeur.length !== 24) {
        throw new ErreurHttp(400, `${champ} doit être un identifiant de 24 caractères hexadécimaux`);
    }
    return new ObjectId(valeur);
}

export function pagination(query, { limiteParDefaut = 12, limiteMax = 50 } = {}) {
    const page = nombre(query.page, "page", { min: 1, max: 10000, entier: true, defaut: 1 });
    const limite = nombre(query.limite, "limite", { min: 1, max: limiteMax, entier: true, defaut: limiteParDefaut });
    return { page, limite, saut: (page - 1) * limite };
}

export const ID_CLIENT = /^C\d{5}$/;
export const ID_VENDEUR = /^V\d{3}$/;
