import { creerApp } from "./app.js";
import { connecter } from "./db.js";
import { creerIndex } from "./indexes.js";
import { preparerCompteurs } from "./compteurs.js";

const { client, db } = await connecter();
await creerIndex(db);
await preparerCompteurs(db);

const port = Number(process.env.PORT) || 3000;
const serveur = creerApp(db).listen(port, () => {
    console.log(`Médina Market : http://localhost:${port} (base ${db.databaseName})`);
});

const arreter = async () => {
    serveur.close();
    await client.close();
    process.exit(0);
};
process.on("SIGINT", arreter);
process.on("SIGTERM", arreter);
