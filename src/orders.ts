import { Router } from "express";
import { db } from "./db";
import type { Order, Product, User } from "./types";

function isPositiveInt(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value > 0;
}

// renvoie les champs du body s'ils sont tous valides, sinon null
function parseBody(body: unknown): Pick<Order, "userId" | "productId" | "quantity"> | null {
    const { userId, productId, quantity } = (body ?? {}) as Partial<Order>;
    if (!isPositiveInt(userId)) return null;
    if (!isPositiveInt(productId)) return null;
    if (!isPositiveInt(quantity)) return null;
    return { userId, productId, quantity };
}

function nextId(orders: Order[]): number {
    return Math.max(0, ...orders.map((o) => o.id)) + 1;
}

// ajoute delta au stock du produit
async function changeStock(productId: Product["id"], delta: number): Promise<void> {
    const index = await db.getIndex("/products", productId);
    const product = await db.getObject<Product>(`/products[${index}]`);
    const updated: Product = { ...product, stock: product.stock + delta };
    await db.push(`/products[${index}]`, updated);
}

export const ordersRouter = Router();

ordersRouter.get("/", async (_req, res) => {
    const orders = await db.getObject<Order[]>("/orders");
    res.status(200).json(orders);
});

ordersRouter.get("/:id", async (req, res) => {
    const orders = await db.getObject<Order[]>("/orders");
    const order = orders.find((o) => o.id === Number(req.params.id));
    if (!order) {
        res.status(404).json({ error: "Order not found" });
        return;
    }
    res.status(200).json(order);
});

ordersRouter.post("/", async (req, res) => {
    const data = parseBody(req.body);
    if (!data) {
        res.status(400).json({ error: "userId, productId and quantity must be positive integers" });
        return;
    }
    const users = await db.getObject<User[]>("/users");
    if (!users.some((u) => u.id === data.userId)) {
        res.status(404).json({ error: "User not found" });
        return;
    }
    const products = await db.getObject<Product[]>("/products");
    const product = products.find((p) => p.id === data.productId);
    if (!product) {
        res.status(404).json({ error: "Product not found" });
        return;
    }
    if (product.stock < data.quantity) {
        res.status(409).json({ error: "Insufficient stock", stock: product.stock });
        return;
    }

    const orders = await db.getObject<Order[]>("/orders");
    const order: Order = {
        id: nextId(orders),
        ...data,
        status: "preparing",
        createdAt: new Date().toISOString(),
    };
    await db.push("/orders[]", order);
    await changeStock(product.id, -data.quantity);
    res.status(201).json(order);
});
