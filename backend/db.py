import os

from pymongo import MongoClient


def connecter():
    uri = os.environ.get("MONGODB_URI")
    if not uri:
        raise RuntimeError("MONGODB_URI n'est pas défini (voir .env.example)")
    # tz_aware : les dates lues sont en UTC, comparables à datetime.now(timezone.utc).
    client = MongoClient(uri, serverSelectionTimeoutMS=5000, tz_aware=True)
    client.admin.command("ping")
    return client, client[os.environ.get("MONGODB_DB", "medina")]
