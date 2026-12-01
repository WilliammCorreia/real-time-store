import express from "express";
import cors from "cors";
import { seed } from "./db";
import { usersRouter } from "./users";
import { productsRouter } from "./products";
import { ordersRouter, resumeDeliveries } from "./orders";
import { globalStream, loadHistory } from "./sse";

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static("public"));

app.use("/users", usersRouter);
app.use("/products", productsRouter);
app.use("/orders", ordersRouter);

// flux SSE de toute la boutique : commandes et stock
app.get("/stream", globalStream);

async function start(): Promise<void> {
    await seed();
    await loadHistory();
    await resumeDeliveries();

    const PORT = Number(process.env.PORT) || 3000;
    app.listen(PORT, () =>
        console.log(`Listening on http://localhost:${PORT}`));
}

start();
