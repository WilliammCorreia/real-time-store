import { Router } from "express";
import { db } from "./db";
import { broadcast, endOrderStreams, orderStream } from "./sse";
import type { Order, Product, Status, User } from "./types";

const DELIVERY_DELAY = 20_000; // F5 : livrée 20 s après l'expédition

const STATUSES: Status[] = ["preparing", "shipped", "delivered", "cancelled"];

// statuts possibles depuis chaque statut : un pas à la fois, sans retour en arrière
const NEXT: Record<Status, Status[]> = {
    preparing: ["shipped", "cancelled"],
    shipped: ["delivered"],
    delivered: [],
    cancelled: [],
};

function isPositiveInt(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isStatus(value: unknown): value is Status {
    return STATUSES.includes(value as Status);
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

// ajoute delta au stock du produit et prévient les abonnés
async function changeStock(productId: Product["id"], delta: number): Promise<void> {
    const index = await db.getIndex("/products", productId);
    const product = await db.getObject<Product>(`/products[${index}]`);
    const updated: Product = { ...product, stock: product.stock + delta };
    await db.push(`/products[${index}]`, updated);
    broadcast("stock-updated", updated);
}

async function setStatus(index: number, order: Order, status: Status): Promise<Order> {
    const updated: Order = { ...order, status };
    await db.push(`/orders[${index}]`, updated);

    if (status === "cancelled") {
        broadcast("order-cancelled", updated, updated.id);
        // F4 : le stock est rendu au produit
        await changeStock(updated.productId, updated.quantity);
    } else {
        broadcast("order-updated", updated, updated.id);
    }

    if (status === "shipped") scheduleDelivery(updated.id);
    if (status === "delivered" || status === "cancelled") endOrderStreams(updated);
    return updated;
}

async function deliver(id: Order["id"]): Promise<void> {
    const index = await db.getIndex("/orders", id);
    if (index === -1) return;
    const order = await db.getObject<Order>(`/orders[${index}]`);
    // déjà livrée à la main entre-temps
    if (order.status !== "shipped") return;
    await setStatus(index, order, "delivered");
    console.log(`Order ${id} delivered`);
}

// F5 : la livraison est simulée par le serveur
function scheduleDelivery(id: Order["id"]): void {
    setTimeout(() => {
        deliver(id).catch(console.error);
    }, DELIVERY_DELAY);
}

// au redémarrage, on relance le minuteur des commandes encore expédiées
export async function resumeDeliveries(): Promise<void> {
    const orders = await db.getObject<Order[]>("/orders");
    for (const order of orders) {
        if (order.status === "shipped") scheduleDelivery(order.id);
    }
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

ordersRouter.get("/:id/stream", orderStream);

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
    broadcast("order-created", order, order.id);
    await changeStock(product.id, -data.quantity);
    res.status(201).json(order);
});

// body : { "status": "shipped" | "delivered" | "cancelled" }
ordersRouter.patch("/:id", async (req, res) => {
    const { status } = (req.body ?? {}) as Partial<Order>;
    if (!isStatus(status)) {
        res.status(400).json({ error: `status must be one of ${STATUSES.join(", ")}` });
        return;
    }
    const index = await db.getIndex("/orders", Number(req.params.id));
    if (index === -1) {
        res.status(404).json({ error: "Order not found" });
        return;
    }
    const order = await db.getObject<Order>(`/orders[${index}]`);
    if (!NEXT[order.status].includes(status)) {
        res.status(409).json({ error: `Cannot go from ${order.status} to ${status}` });
        return;
    }
    res.status(200).json(await setStatus(index, order, status));
});
