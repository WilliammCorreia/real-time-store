# TP noté 1 — Suivi de commandes en direct (SSE)

Dépôt Git : https://github.com/WilliammCorreia/real-time-store

Suivi de commandes d'une boutique en ligne : les commandes sont créées et modifiées par l'API REST, et les pages se mettent à jour en direct grâce aux Server-Sent Events, codés à la main (pas de lib SSE, pas de polling).

## Lancement

```bash
docker compose up --build -d
```

Le serveur répond sur http://localhost:3000 :

- http://localhost:3000/ : la boutique (stock, création de commandes, boutons Expédier / Livrer / Annuler, journal des événements)
- http://localhost:3000/order.html?id=1 : la page de suivi de la commande 1

En local, sans Docker : `npm install` puis `npm run dev`. `npm run typecheck` vérifie les types.

### Données

Les données sont stockées avec JsonDB dans `data/db.json`. Au premier lancement, le serveur crée 2 utilisateurs et 3 produits. Le projet est monté dans le conteneur (`compose.yaml`), donc les données survivent à un redémarrage (`docker compose restart`, `down` puis `up`). Pour repartir de zéro, supprimer `data/db.json`.

| Utilisateur | id | | Produit | id | Stock initial |
|---|---|---|---|---|---|
| Alice Martin | 1 | | Clavier mécanique | 1 | 10 |
| Bob Dubois | 2 | | Souris sans fil | 2 | 5 |
| | | | Écran 27 pouces | 3 | 3 |

### Structure

```
src/
├─ server.ts     Express, routes et démarrage
├─ types.ts      User, Product, Status, Order
├─ db.ts         JsonDB et données de départ
├─ users.ts      routes /users
├─ products.ts   routes /products
├─ orders.ts     routes /orders, règles métier, livraison automatique
└─ sse.ts        flux SSE, abonnés, diffusion des événements
public/
├─ index.html    la boutique
└─ order.html    la page de suivi
```

## API REST

Les erreurs renvoient un JSON `{ "error": "..." }`.

### Utilisateurs et produits

| Méthode | Route | Réponse |
|---|---|---|
| GET | `/users` | 200 : liste des utilisateurs |
| GET | `/users/:id` | 200 : l'utilisateur · 404 : inconnu |
| GET | `/products` | 200 : liste des produits avec leur stock |
| GET | `/products/:id` | 200 : le produit · 404 : inconnu |

### Commandes

| Méthode | Route | Body | Réponse |
|---|---|---|---|
| GET | `/orders` | | 200 : liste des commandes |
| GET | `/orders/:id` | | 200 : la commande · 404 : inconnue |
| POST | `/orders` | `{ "userId": 1, "productId": 3, "quantity": 2 }` | 201 : commande créée en `preparing`, stock diminué |
| PATCH | `/orders/:id` | `{ "status": "shipped" }` | 200 : commande mise à jour |

Refus de `POST /orders` :

| Code | Cas |
|---|---|
| 400 | champ manquant, ou `userId`, `productId`, `quantity` qui ne sont pas des entiers > 0 |
| 404 | client ou produit inexistant |
| 409 | stock insuffisant (la réponse donne le stock restant) |

`PATCH /orders/:id` change le statut, un pas à la fois et sans retour en arrière :

| Statut actuel | Statuts possibles |
|---|---|
| `preparing` | `shipped`, `cancelled` (le stock est rendu au produit) |
| `shipped` | `delivered` (fait automatiquement 20 s après l'expédition) |
| `delivered` | aucun |
| `cancelled` | aucun (la commande est conservée) |

Refus de `PATCH /orders/:id` :

| Code | Cas |
|---|---|
| 400 | `status` absent ou inconnu |
| 404 | commande inexistante |
| 409 | transition interdite (ex. `preparing` → `delivered`, annulation d'une commande expédiée) |

Exemples :

```bash
curl -X POST localhost:3000/orders -H "Content-Type: application/json" -d '{"userId":1,"productId":3,"quantity":2}'
curl -X PATCH localhost:3000/orders/1 -H "Content-Type: application/json" -d '{"status":"shipped"}'
curl -X PATCH localhost:3000/orders/1 -H "Content-Type: application/json" -d '{"status":"cancelled"}'
```

## Temps réel (SSE)

| Route | Contenu |
|---|---|
| GET `/stream` | tous les événements : commandes et stock |
| GET `/orders/:id/stream` | seulement les événements de la commande `:id`, triés par le serveur · 404 : commande inconnue |

| Événement | Envoyé quand | `data` |
|---|---|---|
| `order-created` | une commande est créée | la commande |
| `order-updated` | une commande change de statut (`shipped`, `delivered`) | la commande |
| `order-cancelled` | une commande est annulée | la commande |
| `stock-updated` | le stock d'un produit varie (commande ou annulation) | le produit |
| `order-state` | à l'ouverture de `/orders/:id/stream` (état actuel) | la commande |
| `end` | la commande est livrée ou annulée, le flux de suivi se ferme | la commande |

Chaque événement a un `id`. Les événements sont aussi gardés dans `data/db.json` pour pouvoir renvoyer ceux qu'un navigateur a manqués.

- **Reconnexion** : le serveur envoie `retry: 5000` à l'ouverture du flux, le navigateur attend donc 5 s avant de se reconnecter.
- **Heartbeat** : un commentaire `: ping` part toutes les 15 s, la connexion n'est jamais inactive 30 s.
- **Désabonnement** : à la fermeture de la connexion (`res.on("close")`), l'abonné est retiré de la liste.
- **Rattrapage** : à la reconnexion, le navigateur envoie `Last-Event-ID` et le serveur renvoie seulement les événements de cette commande qui ont un id plus grand.
- **Fin du flux** : quand la commande est livrée ou annulée, le serveur envoie `end` et ferme la réponse ; la page appelle `source.close()`. Si un navigateur se reconnecte quand même et qu'il n'a rien manqué, le serveur répond 204, ce qui arrête les reconnexions.

## Exigences

| | Statut | Où |
|---|---|---|
| F1 · 3 produits, 2 utilisateurs, JsonDB persistant | OK | `db.ts` |
| F2 · création de commande validée, stock diminué | OK | `POST /orders` |
| F3 · un statut à la fois, sans retour | OK | `PATCH /orders/:id`, table `NEXT` |
| F4 · annulation en préparation, stock rendu | OK | `PATCH /orders/:id` |
| F5 · livrée 20 s après l'expédition | OK | `scheduleDelivery()` |
| F6 · API REST documentée, codes d'erreur | OK | ce README |
| F7 · événements SSE nommés, commandes et stock distincts | OK | `sse.ts`, `/stream` |
| F8 · abonné retiré à la déconnexion | OK | `res.on("close")` |
| F9 · page de suivi en direct | OK | `public/order.html` |
| F10 · tri des événements par le serveur | OK | `/orders/:id/stream` |
| B1 · rattrapage des événements manqués | OK | `Last-Event-ID` |
| B2 · fin du flux sans reconnexion | OK | événement `end` + 204 |
| B3 · reconnexion après 5 s | OK | `retry: 5000` |
| B4 · connexion gardée derrière un proxy (30 s) | OK | `: ping` toutes les 15 s |

Limites connues :

- Si le serveur redémarre pendant qu'une commande est expédiée, son minuteur de livraison repart de 20 s.
- En HTTP/1.1, un navigateur ouvre au plus 6 connexions SSE par domaine : au-delà de 6 onglets ouverts, les suivants attendent.