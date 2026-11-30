// The Express app, shared by the long-running server (index.ts) and the Lambda handler (lambda.ts).
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import mongoose from "mongoose";
import { APP_NAME } from "../../shared/index";
import { config } from "./config";
import { expenses, goals, insights, loans, settings, summary } from "./routes/data";
import { health } from "./routes/health";
import { voice } from "./routes/voice";

export const app = express();
app.disable("x-powered-by");
app.use(cors({ origin: config.clientOrigin.includes("*") ? true : config.clientOrigin }));
app.use(express.json({ limit: "1mb" }));

app.get("/", (_req, res) => res.json({ name: `${APP_NAME} API`, health: "/api/health" }));
app.use("/api/health", health);

// Everything below needs the database; fail fast with a clear message instead of hanging.
app.use("/api", (_req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: "db_down", message: "Database is not connected yet. Retrying…" });
  }
  next();
});
app.use("/api", voice);
app.use("/api/expenses", expenses);
app.use("/api/loans", loans);
app.use("/api/summary", summary);
app.use("/api/insights", insights);
app.use("/api/goals", goals);
app.use("/api/settings", settings);

app.use((_req, res) => res.status(404).json({ error: "not_found" }));
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("[error]", err);
  res.status(500).json({ error: "server_error", message: "Something went wrong on the server." });
});

mongoose.set("bufferCommands", false);
