import { Router } from "express";
import mongoose from "mongoose";
import { APP_NAME, type Health } from "../../../shared/index";
import { aiEnabled } from "../config";

export const health = Router();

health.get("/", (_req, res) => {
  const body: Health = {
    ok: true,
    ai: aiEnabled() ? "on" : "off",
    db: mongoose.connection.readyState === 1 ? "up" : "down",
    appName: APP_NAME,
  };
  res.json(body);
});
