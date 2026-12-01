import type { Request, Response } from "express";
import { db } from "./db";
import type { Order } from "./types";

type Client = {
    res: Response;
    orderId: Order["id"] | null; // null : flux global, reçoit tout
};

const RETRY_DELAY = 5000; // B3 : le navigateur attend 5 s avant de se reconnecter
const HEARTBEAT_DELAY = 15_000; // B4 : moins que les 30 s du proxy

const clients = new Set<Client>();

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

let id = 0;
export function broadcast(event: string, data: unknown, orderId: Order["id"] | null = null): void {
    const msg = `id: ${++id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of clients) {
        // F10 : le tri est fait ici, le navigateur ne reçoit que sa commande
        if (client.orderId === null || client.orderId === orderId) client.res.write(msg);
    }
}

// GET /stream : toute la boutique, commandes et stock
export function globalStream(_req: Request, res: Response): void {
    subscribe(res, null);
}

// GET /orders/:id/stream : les événements d'une seule commande
export async function orderStream(req: Request, res: Response): Promise<void> {
    const index = await db.getIndex("/orders", Number(req.params.id));
    if (index === -1) {
        res.status(404).json({ error: "Order not found" });
        return;
    }
    subscribe(res, Number(req.params.id));
}

// B4 : un commentaire régulier pour que le proxy ne coupe pas la connexion
setInterval(() => {
    for (const client of clients) client.res.write(": ping\n\n");
}, HEARTBEAT_DELAY);
