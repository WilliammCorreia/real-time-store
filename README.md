# TP noté 1 — Suivi de commandes en direct (SSE)

Dépôt Git : https://github.com/WilliammCorreia/real-time-store

## Lancement

```bash
docker compose up --build -d
```

Le serveur répond sur http://localhost:3000.

En local (sans Docker) :

```bash
npm install
npm run dev
```

Les données sont stockées avec JsonDB dans `data/db.json`, créé au premier lancement avec 2 utilisateurs et 3 produits.

## API REST

| Méthode | Route | Réponse |
|---|---|---|
| GET | `/users` | 200 |
| GET | `/users/:id` | 200 · 404 |
| GET | `/products` | 200 |
| GET | `/products/:id` | 200 · 404 |
| GET | `/orders` | 200 |
| GET | `/orders/:id` | 200 · 404 |
| POST | `/orders` | 201 · 400 champ invalide · 404 client/produit inconnu · 409 stock insuffisant |
| PATCH | `/orders/:id` | 200 · 400 statut invalide · 404 · 409 transition interdite |

`POST /orders` : `{ "userId": 1, "productId": 3, "quantity": 2 }`

`PATCH /orders/:id` : `{ "status": "shipped" }` — `preparing` → `shipped` ou `cancelled`, `shipped` → `delivered` (automatique au bout de 20 s).

TODO : temps réel (SSE), page de suivi.
