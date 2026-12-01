import type { Request, Response } from "express";

const RETRY_DELAY = 5000; // B3 : le navigateur attend 5 s avant de se reconnecter
const HEARTBEAT_DELAY = 15_000; // B4 : moins que les 30 s du proxy

const clients = new Set<Response>();

// GET /stream : toute la boutique, commandes et stock
export function globalStream(_req: Request, res: Response): void {
    res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
    });
    res.flushHeaders();
    res.write(`retry: ${RETRY_DELAY}\n\n`);

    clients.add(res);
    console.log(`+1 subscriber (${clients.size})`);

    // F8 : onglet fermé ou changement de page
    res.on("close", () => {
        clients.delete(res);
        console.log(`-1 subscriber (${clients.size})`);
    });
}

let id = 0;
export function broadcast(event: string, data: unknown): void {
    const msg = `id: ${++id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of clients) res.write(msg);
}

// B4 : un commentaire régulier pour que le proxy ne coupe pas la connexion
setInterval(() => {
    for (const res of clients) res.write(": ping\n\n");
}, HEARTBEAT_DELAY);
