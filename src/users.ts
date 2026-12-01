import { Router } from "express";
import { db } from "./db";
import type { User } from "./types";

export const usersRouter = Router();

usersRouter.get("/", async (_req, res) => {
    const users = await db.getObject<User[]>("/users");
    res.status(200).json(users);
});

usersRouter.get("/:id", async (req, res) => {
    const users = await db.getObject<User[]>("/users");
    const user = users.find((u) => u.id === Number(req.params.id));
    if (!user) {
        res.status(404).json({ error: "User not found" });
        return;
    }
    res.status(200).json(user);
});
