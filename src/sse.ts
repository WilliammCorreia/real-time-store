import type { Request, Response } from "express";
import { db } from "./db";
import type { Order } from "./types";

type Client = {
    res: Response;
    orderId: Order["id"] | null; // null : flux global, reçoit tout
};

type SseEvent = {
    id: number;
    event: string;
    data: unknown;
    orderId: Order["id"] | null; // null : événement de stock
};

const RETRY_DELAY = 5000; // B3 : le navigateur attend 5 s avant de se reconnecter
const HEARTBEAT_DELAY = 15_000; // B4 : moins que les 30 s du proxy

const clients = new Set<Client>();

// tous les événements envoyés, gardés dans JsonDB pour le Last-Event-ID
let history: SseEvent[] = [];

export async function loadHistory(): Promise<void> {
    if (!(await db.exists("/events"))) await db.push("/events", []);
    history = [...(await db.getObject<SseEvent[]>("/events"))];
}

function send(res: Response, e: SseEvent): void {
    res.write(`id: ${e.id}\nevent: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`);
}

// B2 : dernier événement, puis on ferme la réponse
function end(res: Response, order: Order): void {
    res.write(`event: end\ndata: ${JSON.stringify(order)}\n\n`);
    res.end();
}

function isFinished(order: Order): boolean {
    return order.status === "delivered" || order.status === "cancelled";
}

// ouvre le flux : les 3 headers SSE, le délai de reconnexion, et l'abonné
function subscribe(res: Response, orderId: Order["id"] | null): void {
    res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
    });
    res.flushHeaders();
    res.write(`retry: ${RETRY_DELAY}\n\n`);

    const client: Client = { res, orderId };
    clients.add(client);
    console.log(`+1 subscriber (${clients.size})`);

    // F8 : onglet fermé ou changement de page
    res.on("close", () => {
        clients.delete(client);
        console.log(`-1 subscriber (${clients.size})`);
    });
}

// B1 : événements manqués depuis le dernier id reçu par le navigateur
function missedEvents(lastId: number, orderId: Order["id"] | null): SseEvent[] {
    return history.filter((e) => e.id > lastId && (orderId === null || e.orderId === orderId));
}

export function broadcast(event: string, data: unknown, orderId: Order["id"] | null = null): void {
    const e: SseEvent = { id: history.length + 1, event, data, orderId };
    history.push(e);
    db.push("/events[]", e).catch(console.error);

    for (const client of clients) {
        // F10 : le tri est fait ici, le navigateur ne reçoit que sa commande
        if (client.orderId === null || client.orderId === orderId) send(client.res, e);
    }
}

// B2 : ferme les flux des pages de suivi d'une commande livrée ou annulée
export function endOrderStreams(order: Order): void {
    for (const client of clients) {
        if (client.orderId === order.id) end(client.res, order);
    }
}

// GET /stream : toute la boutique, commandes et stock
export function globalStream(req: Request, res: Response): void {
    subscribe(res, null);
    const lastId = req.get("Last-Event-ID");
    if (lastId !== undefined) {
        for (const e of missedEvents(Number(lastId), null)) send(res, e);
    }
}

// GET /orders/:id/stream : les événements d'une seule commande
export async function orderStream(req: Request, res: Response): Promise<void> {
    const index = await db.getIndex("/orders", Number(req.params.id));
    if (index === -1) {
        res.status(404).json({ error: "Order not found" });
        return;
    }
    const order = await db.getObject<Order>(`/orders[${index}]`);
    // le navigateur renvoie Last-Event-ID quand il se reconnecte
    const lastId = req.get("Last-Event-ID");
    const missed = lastId === undefined ? [] : missedEvents(Number(lastId), order.id);

    // B2 : commande terminée et rien à rattraper, 204 stoppe la reconnexion
    if (isFinished(order) && lastId !== undefined && missed.length === 0) {
        res.status(204).end();
        return;
    }

    subscribe(res, order.id);
    if (lastId !== undefined) {
        for (const e of missed) send(res, e);
    } else {
        // premier abonnement : l'état actuel, avec le dernier id comme point de départ
        send(res, { id: history.length, event: "order-state", data: order, orderId: order.id });
    }
    if (isFinished(order)) end(res, order);
}

// B4 : un commentaire régulier pour que le proxy ne coupe pas la connexion
setInterval(() => {
    for (const client of clients) client.res.write(": ping\n\n");
}, HEARTBEAT_DELAY);
