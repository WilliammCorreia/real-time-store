import { Router } from "express";
import { db } from "./db";
import type { Product } from "./types";

export const productsRouter = Router();

productsRouter.get("/", async (_req, res) => {
    const products = await db.getObject<Product[]>("/products");
    res.status(200).json(products);
});

productsRouter.get("/:id", async (req, res) => {
    const products = await db.getObject<Product[]>("/products");
    const product = products.find((p) => p.id === Number(req.params.id));
    if (!product) {
        res.status(404).json({ error: "Product not found" });
        return;
    }
    res.status(200).json(product);
});
