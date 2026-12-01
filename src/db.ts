import { JsonDB, Config } from "node-json-db";
import type { Order, Product, User } from "./types";

// data/db.json, sauvegardé à chaque push, lisible par un humain
export const db = new JsonDB(new Config("data/db", true, true, "/"));

const USERS: User[] = [
    { id: 1, name: "Alice Martin", username: "alice.martin", email: "alice.martin@example.com" },
    { id: 2, name: "Bob Dubois", username: "bob.dubois", email: "bob.dubois@example.com" },
];

const PRODUCTS: Product[] = [
    { id: 1, name: "Clavier mécanique", stock: 10 },
    { id: 2, name: "Souris sans fil", stock: 5 },
    { id: 3, name: "Écran 27 pouces", stock: 3 },
];

// données de départ, écrites seulement au premier lancement
export async function seed(): Promise<void> {
    if (!(await db.exists("/users"))) await db.push("/users", USERS);
    if (!(await db.exists("/products"))) await db.push("/products", PRODUCTS);
    if (!(await db.exists("/orders"))) await db.push("/orders", [] satisfies Order[]);
}
