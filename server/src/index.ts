import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import mongoose from "mongoose";
import { APP_NAME } from "../../shared/index";
import { aiEnabled, config } from "./config";
import { seedIfEmpty } from "./db/seed";
import { expenses, loans, settings, summary } from "./routes/data";
import { health } from "./routes/health";
import { voice } from "./routes/voice";

const app = express();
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
app.use("/api/settings", settings);

app.use((_req, res) => res.status(404).json({ error: "not_found" }));
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("[error]", err);
  res.status(500).json({ error: "server_error", message: "Something went wrong on the server." });
});

mongoose.set("bufferCommands", false);

async function connectWithRetry(attempt = 1): Promise<void> {
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
    console.log(`[db] connected to ${config.mongoUri.replace(/\/\/[^@]*@/, "//***@")}`);
    await seedIfEmpty();
  } catch (err) {
    const wait = Math.min(30, attempt * 2);
    console.warn(`[db] connection failed (${(err as Error).message}); retrying in ${wait}s`);
    setTimeout(() => void connectWithRetry(attempt + 1), wait * 1000);
  }
}

app.listen(config.port, () => {
  console.log(`[${APP_NAME}] API on :${config.port} · smart mode ${aiEnabled() ? "on" : "off (OPENAI_API_KEY not set)"} · CORS ${config.clientOrigin.join(", ")}`);
  void connectWithRetry();
});
