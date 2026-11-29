# Médina Market : application web

Place de marché des artisans et boutiques de Tunisie. L'application lit et écrit dans la base MongoDB `medina` :

- **API REST** : Node.js, Express 5, driver officiel `mongodb` ;
- **interface** : React 19, TypeScript, Vite, Tailwind CSS 4, composants **shadcn/ui** (Radix), graphiques Recharts, TanStack Query ;
- **connexion par email** (fiche `clients` ou contact `vendeurs`) et **sessions** gérées dans MongoDB, avec deux espaces séparés : **client** et **vendeur**.

Partie 3 du projet MongoDB, par Abdellahi Ahmed Ahmed Baba et Sidi Mohamed Lemin Ahmed Henoun.

## Prérequis

- Node.js 22.9 ou plus récent
- MongoDB 7 ou plus récent (local ou Atlas), avec la base `medina` importée (`medina_market/import.sh`) puis corrigée (`Partie1/partie1.js`)

## Installation et lancement

```bash
cd Partie3
npm install               # dépendances de l'API
cp .env.example .env      # adapter MONGODB_URI si besoin (Atlas : mongodb+srv://...)
npm run build             # installe et construit l'interface React (web/dist)
npm start                 # http://localhost:3000
```

Au démarrage, le serveur crée les index (opération idempotente) et cale le compteur des numéros de commande sur la dernière valeur de la base.

| Commande | Rôle |
|---|---|
| `npm start` | lance l'API et sert l'interface construite |
| `npm run build` | construit l'interface React dans `web/dist` |
| `npm run dev` + `npm run dev:web` | développement : API sur 3000, Vite sur 5173 avec proxy `/api` |
| `npm run indexes` | crée les index seuls et les liste |
| `npm test` | 24 tests d'API sur une base jetable `medina_test_*`, supprimée à la fin |

### Se connecter

La base fournie ne contient pas de mot de passe : on se connecte avec un email, sans tenir compte de la casse.

- **Espace client** : `http://localhost:3000/` (page d'accueil). Connexion sur `/connexion` avec le champ `email` d'un document `clients`.
- **Espace vendeur** : `http://localhost:3000/admin`. Connexion sur `/admin/connexion` avec le champ `contact.email` d'un document `vendeurs`. Le site client ne contient aucun lien vers cet espace.

Pour trouver un email : `db.clients.findOne({}, {email: 1})` ou `db.vendeurs.findOne({}, {"contact.email": 1})`. Exemples tirés de la base :

| Espace | Email | Correspond à |
|---|---|---|
| Client | `imen.bouzid@outlook.com` | C00358, Imen Bouzid |
| Client | `emna.jaziri@gmail.com` | C00106, Emna Jaziri |
| Vendeur | `contact@souk-sousse-56.tn` | V056, Souk Sousse |
| Vendeur | `contact@atelier-chaabane-55.tn` | V055, Atelier Chaabane |

### Variables d'environnement

| Variable | Défaut | Rôle |
|---|---|---|
| `MONGODB_URI` | aucun (obligatoire) | chaîne de connexion ; jamais écrite dans le code |
| `MONGODB_DB` | `medina` | base utilisée |
| `PORT` | `3000` | port HTTP |
| `NODE_ENV` | | `production` ajoute l'attribut `Secure` au cookie de session (HTTPS) |

`.env` est ignoré par Git ; seul `.env.example` est versionné.

## Espaces et fonctionnalités

| Espace | Écran | Côté MongoDB |
|---|---|---|
| Public | **F1** Catalogue : cartes de catégorie, prix min et max, tag, disponibilité, tri, pagination | filtre construit à partir des seuls paramètres validés, index `{actif, categorie, prix}` et `{tags, prix}` |
| Public | **F2** Recherche plein texte | index texte pondéré (nom 10, tags 4, description 1), langue `french`, tri par `textScore` |
| Public | **F3** Fiche produit et avis paginés | caractéristiques affichées selon le document ; index `{produit_id, date}` |
| Client | **F4** Commander | décrément atomique conditionnel du stock, numéro unique |
| Client | **F5** Mes commandes, suivi par étapes | index `{client_id, date_commande}`, `historique_statuts` |
| Vendeur | **F6** Tableau de bord : ventes mensuelles (graphique), meilleures ventes, notes, commission, état du stock | 5 agrégations en parallèle, filtrées sur le vendeur connecté |
| Vendeur | Mes produits : modification du stock (par taille pour la mode) | pipeline de mise à jour qui recalcule le stock total |
| Vendeur | Commandes reçues : seulement ses lignes | `$filter` sur `lignes`, index multiclé `{lignes.vendeur_id, date_commande}` |

## Authentification et séparation des espaces

- **Identification** : la requête précise l'espace (`client` ou `vendeur`). L'email est cherché uniquement dans `clients` ou uniquement dans `vendeurs.contact.email` : un email de boutique ne fonctionne pas sur la page client, et inversement (collation `fr`, force 2 : insensible à la casse, car certains emails de la base sont en majuscules). Le rôle et l'identifiant (`client_id` ou `vendeur_id`) sont fixés dans la session. Pas d'inscription : les comptes sont les documents existants.
- **Sessions** (`sessions`) : un jeton aléatoire de 32 octets dans un cookie `httpOnly`, `SameSite=Lax` (`Secure` en production). La base ne stocke que son empreinte SHA-256 : une fuite de la collection ne donne pas de session utilisable. Un **index TTL** sur `expire_le` laisse MongoDB supprimer les sessions expirées (7 jours).
- **Rôles** : le middleware `exiger(role)` renvoie **401** sans session et **403** pour le mauvais rôle. L'identité vient toujours de la session : `client_id` ou `vendeur_id` envoyé dans une requête est ignoré, donc un client ne peut ni commander pour un autre ni lire ses commandes, et un vendeur ne peut ni voir ni modifier les produits d'un autre (**404**).
- **Connexion** : email inconnu dans l'espace demandé → **401** ; espace autre que `client` ou `vendeur` → **400** ; opérateur MongoDB à la place de l'email (`{"$ne": null}`) → **400**. Au-delà de 10 échecs en 15 minutes par adresse IP : **429**.
- **Interface** : routes protégées par rôle (redirection vers `/connexion?retour=…` ou `/admin/connexion?retour=…`). Le cache de données est vidé à chaque connexion et déconnexion.

## Commande sans survente (F4)

Chaque ligne est réservée par un seul `findOneAndUpdate` :

```js
{ _id, actif: true, stock: { $gte: quantite },
  variantes: { $elemMatch: { taille, stock: { $gte: quantite } } } }   // si une taille est choisie
{ $inc: { stock: -quantite, "variantes.$.stock": -quantite } }
```

Le filtre et la mise à jour sont appliqués atomiquement sur le document. Si deux clients achètent la dernière pièce en même temps, une seule mise à jour trouve `stock >= 1`, et l'autre reçoit **409**. Le test « aucune survente » envoie 5 commandes simultanées sur un produit à 2 pièces : exactement 2 passent.

Le serveur local n'est pas un replica set, donc pas de transaction multi-documents. Si une ligne échoue, le stock déjà réservé pour les lignes précédentes est rendu avant de répondre. Sur un replica set ou Atlas, on placerait les réservations et l'insertion dans `session.withTransaction()`.

## Routes de l'API

Réponses en JSON ; erreurs au format `{ "erreur": "message" }`.

| Méthode | Route | Accès | Rôle |
|---|---|---|---|
| POST | `/api/auth/connexion` | public | `{ email }` → cookie de session |
| POST | `/api/auth/deconnexion` | public | supprime la session → 204 |
| GET | `/api/auth/moi` | public | utilisateur connecté ou `null` |
| GET | `/api/produits` | public | `q`, `categorie`, `tag`, `prixMin`, `prixMax`, `enStock`, `tri`, `page`, `limite` (≤ 50) |
| GET | `/api/meta` | public | catégories avec leur nombre de produits, tags |
| GET | `/api/produits/:id` | public | produit, `prix_actuel`, vendeur |
| GET | `/api/produits/:id/avis` | public | avis paginés (`page`, `limite` ≤ 20) |
| POST | `/api/commandes` | client | `{ mode_paiement, transporteur?, lignes: [{ produit_id, quantite, taille? }] }` → 201 |
| GET | `/api/moi/commandes` | client | commandes du client connecté |
| GET | `/api/vendeur/tableau-de-bord` | vendeur | `annee` (défaut 2025) |
| GET | `/api/vendeur/produits` | vendeur | `q`, `page`, `limite` |
| PATCH | `/api/vendeur/produits/:id/stock` | vendeur | `{ stock }` ou `{ taille, stock }` |
| GET | `/api/vendeur/commandes` | vendeur | commandes contenant ses lignes |

Codes HTTP : **400** paramètre invalide (type, format, valeur hors liste, JSON mal formé), **401** non connecté ou email inconnu, **403** mauvais rôle, **404** ressource absente ou appartenant à un autre vendeur, **409** stock insuffisant, **413** corps trop volumineux, **429** trop d'échecs de connexion, **500** erreur interne (détail dans les logs, jamais dans la réponse).

## Sécurité des entrées

- Chaque paramètre passe par `src/validation.js`, qui exige le type attendu : `{"$ne": null}` à la place d'un email ou d'un identifiant est refusé en 400 et n'arrive jamais dans un filtre (injection NoSQL). Les tests le vérifient.
- Catégories, tris, modes de paiement, transporteurs, et tailles sont comparés à des listes fermées.
- Corps JSON limité à 20 ko ; en-têtes `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` ; réponses de l'API en `Cache-Control: no-store`.
- React échappe tout le texte affiché ; aucun `dangerouslySetInnerHTML`.

## Index (`src/indexes.js`)

| Collection | Index | Utilisé par |
|---|---|---|
| produits | `{actif, categorie, prix}` | F1, requête R1 |
| produits | `{tags, prix}` | F1 (tag), R3, R6, A9 |
| produits | texte `{nom, description, tags}` | F2, recherche vendeur |
| produits | `{sku}` unique, `{vendeur_id}` | fiche, espace vendeur |
| avis | `{produit_id, date}` | F3, A12 |
| commandes | `{client_id, date_commande}` | F5, A10 (6,5 millions de documents examinés sans index, 1 952 avec) |
| commandes | `{statut, date_commande}` | R4, A2 |
| commandes | `{lignes.vendeur_id, date_commande}` | espace vendeur |
| commandes | `{numero}` unique | F4 |
| vendeurs | `{contact.email}` unique | connexion vendeur |
| sessions | `{expire_le}` TTL | expiration automatique |
| clients | `{email}` unique | créé en partie 1 (doublon d'email) |

## Structure

```
src/                         API
  server.js                  démarrage : connexion, index, compteurs, écoute
  app.js                     Express : sessions, routes, interface, erreurs
  auth.js                    sessions, exiger(role), limite des échecs
  compteurs.js               séquence atomique des numéros de commande
  validation.js              validation typée des entrées, ErreurHttp
  routes/auth.js             connexion par email, déconnexion
  routes/produits.js         F1, F2, F3
  routes/commandes.js        F4, F5
  routes/vendeur.js          F6, stock, commandes reçues
web/src/                     interface React
  pages/                     catalogue, produit, auth, mes-commandes, vendeur
  components/ui/             composants shadcn/ui
  components/commun.tsx      prix, stock, statut, suivi, pagination
  components/sans-image.tsx  emplacement « Pas d'image »
  lib/api.ts, lib/auth.tsx   client HTTP typé, session, routes protégées
test/api.test.js             tests node:test
```

## Démonstration (15 minutes)

1. Visiteur : catégorie « Artisanat », tri par prix décroissant, recherche « kilim ». Sur une fiche, le panneau de commande demande de se connecter.
2. Connexion client `imen.bouzid@outlook.com` : retour automatique sur la fiche. Commander un article de mode en taille M : toast, stock de la taille décrémenté.
3. « Mes commandes » : la commande apparaît en tête, au statut « En attente ».
4. Taper `/admin` en étant client : la page de connexion vendeur s'affiche, aucune donnée vendeur n'est visible.
5. Sur `/admin`, connexion vendeur `contact@souk-sousse-56.tn` : tableau de bord, alerte de stock, « Mes produits » pour réapprovisionner un produit épuisé, « Commandes reçues ».
6. Montrer `npm test` (24 tests) et un `explain` avant et après index (captures de la partie 2).

## Limites connues

- **Connexion sans mot de passe** : la base fournie n'en contient pas, donc connaître un email suffit. En production, il faudrait un mot de passe haché (scrypt) ou un lien de connexion envoyé par email.
- Le statut des commandes (paiement, expédition) n'est pas modifiable depuis l'interface ; une commande mêlant plusieurs vendeurs demanderait un statut par vendeur.
- La limite des échecs de connexion est gardée en mémoire : avec plusieurs instances de l'API, il faudrait la stocker dans MongoDB (collection avec TTL).
- Pagination par `skip`, adaptée à ce volume ; pour de très grands catalogues, on passerait à une pagination par curseur.
