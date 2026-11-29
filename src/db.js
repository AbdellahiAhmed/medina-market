import { MongoClient } from "mongodb";

export async function connecter() {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
        throw new Error("MONGODB_URI n'est pas défini (voir .env.example)");
    }
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    const db = client.db(process.env.MONGODB_DB || "medina");
    return { client, db };
}
