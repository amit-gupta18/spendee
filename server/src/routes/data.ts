import { Router } from "express";
import mongoose from "mongoose";
import { CATEGORIES, CATEGORY_TYPE, PAYMENT_MODES, type Category } from "../../../shared/index";
import { ExpenseModel, getSettings, LoanModel, SettingsModel } from "../db/models";
import { categorize } from "../parser/categories";
import { computeSummary, today } from "../services/summary";

// ---------- expenses ----------
export const expenses = Router();

const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const validId = (id: string) => mongoose.isValidObjectId(id);

expenses.get("/", async (req, res) => {
  const filter: Record<string, unknown> = {};
  const { from, to } = req.query;
  if (isDate(from) || isDate(to)) filter.date = { ...(isDate(from) ? { $gte: from } : {}), ...(isDate(to) ? { $lte: to } : {}) };
  const limit = Math.min(Number(req.query.limit) || 200, 1000);
  res.json(await ExpenseModel.find(filter).sort({ date: -1, createdAt: -1 }).limit(limit).lean());
});

function cleanExpense(body: any, partial: boolean) {
  const out: Record<string, unknown> = {};
  if (body.description !== undefined) out.description = String(body.description).trim().slice(0, 80) || "Kharcha";
  if (body.amount !== undefined) {
    const n = Number(body.amount);
    if (!Number.isFinite(n) || n <= 0) throw new Error("amount must be a positive number");
    out.amount = Math.round(n * 100) / 100;
  }
  if (body.paymentMode !== undefined) {
    if (!PAYMENT_MODES.includes(body.paymentMode)) throw new Error("invalid paymentMode");
    out.paymentMode = body.paymentMode;
  }
  if (body.category !== undefined) {
    if (!CATEGORIES.includes(body.category)) throw new Error("invalid category");
    out.category = body.category;
    out.type = CATEGORY_TYPE[body.category as Category];
  }
  if (body.date !== undefined) {
    if (!isDate(body.date)) throw new Error("date must be YYYY-MM-DD");
    out.date = body.date;
  }
  if (body.planned !== undefined) out.planned = body.planned === null ? null : Boolean(body.planned);
  if (!partial) {
    if (out.amount === undefined) throw new Error("amount is required");
    out.description ??= "Kharcha";
    out.paymentMode ??= "UPI";
    out.date ??= today();
    if (out.category === undefined) {
      const c = categorize(String(out.description));
      out.category = c.category;
      out.type = c.type;
    }
  }
  return out;
}

expenses.post("/", async (req, res) => {
  try {
    const doc = await ExpenseModel.create({ ...cleanExpense(req.body ?? {}, false), rawTranscript: "(typed)" });
    res.status(201).json(doc);
  } catch (e) {
    res.status(400).json({ error: "invalid", message: (e as Error).message });
  }
});

expenses.put("/:id", async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "not_found" });
  let update;
  try {
    update = cleanExpense(req.body ?? {}, true);
  } catch (e) {
    return res.status(400).json({ error: "invalid", message: (e as Error).message });
  }
  const doc = await ExpenseModel.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true }).lean();
  if (!doc) return res.status(404).json({ error: "not_found" });
  res.json(doc);
});

expenses.delete("/:id", async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "not_found" });
  const doc = await ExpenseModel.findByIdAndDelete(req.params.id).lean();
  if (!doc) return res.status(404).json({ error: "not_found" });
  res.json({ ok: true });
});

// ---------- loans ----------
export const loans = Router();

loans.get("/", async (_req, res) => {
  res.json(await LoanModel.find().sort({ settled: 1, date: -1, createdAt: -1 }).limit(200).lean());
});

loans.patch("/:id", async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "not_found" });
  const update: Record<string, unknown> = {};
  if (req.body?.settled !== undefined) update.settled = Boolean(req.body.settled);
  if (req.body?.amount !== undefined && Number(req.body.amount) > 0) update.amount = Number(req.body.amount);
  const doc = await LoanModel.findByIdAndUpdate(req.params.id, update, { new: true }).lean();
  if (!doc) return res.status(404).json({ error: "not_found" });
  res.json(doc);
});

loans.delete("/:id", async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "not_found" });
  await LoanModel.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

// ---------- summary ----------
export const summary = Router();
summary.get("/", async (_req, res) => res.json(await computeSummary()));

// ---------- settings ----------
export const settings = Router();
settings.get("/", async (_req, res) => res.json(await getSettings()));
settings.put("/", async (req, res) => {
  const b = req.body ?? {};
  const update: Record<string, unknown> = {};
  if (b.weeklyLimit !== undefined) {
    const n = Number(b.weeklyLimit);
    if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return res.status(400).json({ error: "invalid", message: "weeklyLimit must be a positive number" });
    update.weeklyLimit = Math.round(n);
  }
  if (b.replyLanguage === "hinglish" || b.replyLanguage === "english") update.replyLanguage = b.replyLanguage;
  if (b.speechLang === "en-IN" || b.speechLang === "hi-IN") update.speechLang = b.speechLang;
  if (b.voiceOut === "browser" || b.voiceOut === "openai") update.voiceOut = b.voiceOut;
  if (typeof b.askImpulse === "boolean") update.askImpulse = b.askImpulse;
  await SettingsModel.updateOne({ key: "default" }, { $set: update }, { upsert: true });
  res.json(await getSettings());
});
