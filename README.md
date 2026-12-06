# Médina Market : application web

Médina Market est une place de marché pour les artisans et les boutiques de Tunisie. Les clients parcourent le catalogue et passent commande. Chaque vendeur suit ses ventes et son stock dans son propre espace.

L'application utilise la base MongoDB `medina`. Le backend est en Python (Flask et PyMongo), l'interface en React.

Partie 3 du projet MongoDB, par Abdellahi Ahmed Ahmed Baba et Sidi Mohamed Lemin Ahmed Henoun.

## Lancer le projet

Il faut Python 3.10 ou plus, Node.js 20 ou plus, et MongoDB avec la base `medina` importée puis corrigée (Partie 1).

```bash
cd Partie3

# 1. Le backend
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
cp .env.example .env

# 2. L'interface
npm --prefix web install
npm --prefix web run build

# 3. Démarrer
cd backend
../.venv/bin/python app.py
```

Ouvrez ensuite http://localhost:3000.

Pour lancer les tests : `cd backend && ../.venv/bin/pytest`. Ils utilisent une base temporaire, supprimée à la fin, et ne modifient pas `medina`.

## Comptes pour se connecter

La base ne contient pas de mots de passe : on se connecte avec un email seulement.

**Espace client** : http://localhost:3000/connexion

| Nom | Email |
|---|---|
| Imen Bouzid | `imen.bouzid@outlook.com` |
| Emna Jaziri | `emna.jaziri@gmail.com` |
| Mehdi Ayari | `mehdi.ayari@outlook.com` |
| Yasmine Gharbi | `yasmine.gharbi@yahoo.fr` |

**Espace vendeur** : http://localhost:3000/admin

| Boutique | Email |
|---|---|
| Souk Sousse | `contact@souk-sousse-56.tn` |
| Atelier Chaabane | `contact@atelier-chaabane-55.tn` |
| Les Trésors de Tunis | `contact@les-tresors-de-tunis-1.tn` |
| Boutique Baccouche | `contact@boutique-baccouche-2.tn` |

Un email client ne marche pas dans l'espace vendeur, et un email vendeur ne marche pas dans l'espace client.

## Où trouver la requête ?

Toutes les requêtes MongoDB sont dans le dossier `backend/requetes/`, avec un fichier par partie de l'application. La colonne requetes.js indique la requête de la Partie 2 que la fonction reprend. Ce même code est noté en commentaire dans le fichier : cherchez par exemple « U6 » pour trouver la fonction.

| Dans l'application | Fichier | Fonction | requetes.js |
|---|---|---|---|
| Catalogue : filtres et tri | `catalogue.py` | `filtre_catalogue`, `lister_produits` | R1, R3 |
| Catalogue : nombre de produits par catégorie | `catalogue.py` | `compter_par_categorie` | A1 |
| Recherche (ex. « kilim ») | `catalogue.py` | `filtre_catalogue` | |
| Fiche produit et avis | `catalogue.py` | `fiche_produit`, `avis_du_produit` | |
| Commander : le stock baisse | `commandes.py` | `reserver_stock` | U6 |
| Commander : numéro de commande | `commandes.py` | `prochain_numero` | U4 |
| Mes commandes | `commandes.py` | `commandes_du_client` | |
| Tableau de bord : ventes par mois | `vendeur.py` | `chiffre_affaires_mensuel` | A2 |
| Tableau de bord : meilleures ventes | `vendeur.py` | `meilleures_ventes` | A3 |
| Tableau de bord : commission | `vendeur.py` | `boutique` | A4 |
| Tableau de bord : notes et stock | `vendeur.py` | `notes_par_categorie`, `etat_catalogue` | |
| Vendeur : modifier le stock | `vendeur.py` | `modifier_stock` | |
| Vendeur : commandes reçues | `vendeur.py` | `commandes_recues` | |
| Connexion | `comptes.py` | `client_par_email`, `vendeur_par_email` | |
| Index | `index.py` | `INDEX` | |

## Organisation du code

```
backend/
  app.py          démarre le serveur et sert l'interface
  requetes/       toutes les requêtes MongoDB
  routes/         les adresses de l'API (/api/...), qui appellent requetes/
  sessions.py     la connexion et les deux espaces (client, vendeur)
  validation.py   vérifie ce qu'envoie le navigateur (bloque l'injection NoSQL)
  tests/          les tests de l'API
web/              l'interface React
```

## Limites

- Comme il n'y a pas de mot de passe, il suffit de connaître un email pour se connecter. Une vraie application demanderait un mot de passe.
- Le MongoDB local n'est pas un replica set, donc il n'y a pas de transaction. Si une commande échoue en cours de route, l'application remet en stock ce qu'elle avait déjà réservé.
- Le serveur intégré à Flask convient pour la démonstration. En production, on utiliserait gunicorn.
