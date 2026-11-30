import mongoose from "mongoose";
import { APP_NAME } from "../../shared/index";
import { app } from "./app";
import { aiEnabled, config } from "./config";
import { seedIfEmpty } from "./db/seed";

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
