// Séquences atomiques (collection compteurs) pour les numéros lisibles :
// commandes CMD-AAAA-NNNNNN. L'index unique sur commandes.numero reste la
// garantie finale.

const derniereValeur = {
    async commandes(db) {
        const derniere = await db.collection("commandes")
            .find({}, { projection: { numero: 1 } }).sort({ numero: -1 }).limit(1).next();
        return derniere ? Number(derniere.numero.slice(-6)) || 0 : 0;
    },
};

// À appeler au démarrage : $max ne fait jamais reculer un compteur.
export async function preparerCompteurs(db) {
    for (const [nom, lire] of Object.entries(derniereValeur)) {
        await db.collection("compteurs").updateOne({ _id: nom }, { $max: { seq: await lire(db) } }, { upsert: true });
    }
}

export async function prochaineValeur(db, nom) {
    const compteur = await db.collection("compteurs").findOneAndUpdate(
        { _id: nom },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: "after" },
    );
    return compteur.seq;
}
