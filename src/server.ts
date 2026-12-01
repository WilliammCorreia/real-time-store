import express from "express";
import cors from "cors";
import { seed } from "./db";
import { usersRouter } from "./users";
import { productsRouter } from "./products";

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static("public"));

app.use("/users", usersRouter);
app.use("/products", productsRouter);

async function start(): Promise<void> {
    await seed();

    const PORT = Number(process.env.PORT) || 3000;
    app.listen(PORT, () =>
        console.log(`Listening on http://localhost:${PORT}`));
}

start();
