// AWS Lambda entry (Function URL). Same Express app as index.ts; the database
// connection is opened on the first request and reused while the function is warm.
import mongoose from "mongoose";
import serverless from "serverless-http";
import { app } from "./app";
import { config } from "./config";
import { seedIfEmpty } from "./db/seed";

let connecting: Promise<void> | null = null;

function ensureDb(): Promise<void> {
  if (mongoose.connection.readyState === 1) return Promise.resolve();
  connecting ??= mongoose
    .connect(config.mongoUri, { serverSelectionTimeoutMS: 5000, maxPoolSize: 5 })
    .then(() => seedIfEmpty())
    .catch((err) => {
      connecting = null; // let the next request retry
      console.warn(`[db] connection failed: ${(err as Error).message}`);
    });
  return connecting;
}

const run = serverless(app, {
  binary: ["audio/*", "multipart/form-data"],
  // serverless-http pre-fills req.body with the raw Buffer and marks the stream finished,
  // so Express 5's json() skips it. Parse JSON here; leave other bodies (multipart audio) to multer.
  request(req: { body?: unknown; headers: Record<string, string | undefined> }) {
    if (!Buffer.isBuffer(req.body)) return;
    if ((req.headers["content-type"] ?? "").includes("application/json")) {
      const raw = req.body.toString("utf8");
      req.body = raw ? JSON.parse(raw) : {};
    } else {
      delete req.body;
    }
  },
});

export const handler = async (event: object, context: { callbackWaitsForEmptyEventLoop?: boolean }) => {
  context.callbackWaitsForEmptyEventLoop = false;
  await ensureDb();
  return run(event, context);
};
