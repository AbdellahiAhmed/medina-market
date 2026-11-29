import express from "express";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chargerSession } from "./auth.js";
import { routesAuth } from "./routes/auth.js";
import { routesCommandes } from "./routes/commandes.js";
import { routesProduits } from "./routes/produits.js";
import { routesVendeur } from "./routes/vendeur.js";
import { ErreurHttp } from "./validation.js";

// Interface React construite par `npm run build` (dossier web/dist).
const INTERFACE = fileURLToPath(new URL("../web/dist", import.meta.url));

export function creerApp(db) {
    const app = express();
    app.disable("x-powered-by");
    app.set("trust proxy", "loopback");
    app.use((req, res, next) => {
        res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Frame-Options": "DENY" });
        next();
    });

    app.use("/api", express.json({ limit: "20kb" }), chargerSession(db), (req, res, next) => {
        res.set("Cache-Control", "no-store");
        next();
    });
    app.use("/api", routesAuth(db), routesProduits(db), routesCommandes(db), routesVendeur(db));
    app.use("/api", (req, res) => res.status(404).json({ erreur: "Route inconnue" }));

    if (existsSync(INTERFACE)) {
        app.use(express.static(INTERFACE, { index: false, maxAge: "1h" }));
        // Les routes de l'interface (/produits/..., /vendeur...) renvoient toutes index.html.
        app.get(/.*/, (req, res) => res.sendFile("index.html", { root: INTERFACE }));
    } else {
        app.get("/", (req, res) => res.type("text").send("Interface non construite : lancez `npm run build`."));
    }

    // Express 5 transmet ici les erreurs des routes async.
    app.use((erreur, req, res, next) => {
        if (erreur instanceof ErreurHttp) return res.status(erreur.statut).json({ erreur: erreur.message });
        if (erreur.type === "entity.parse.failed") return res.status(400).json({ erreur: "Corps JSON invalide" });
        if (erreur.type === "entity.too.large") return res.status(413).json({ erreur: "Corps de requête trop volumineux" });
        if (erreur.code === 11000) return res.status(409).json({ erreur: "Conflit : cette valeur existe déjà" });
        console.error(erreur);
        res.status(500).json({ erreur: "Erreur interne du serveur" });
    });

    return app;
}
