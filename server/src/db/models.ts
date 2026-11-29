import mongoose, { Schema } from "mongoose";
import { CATEGORIES, FEE_KINDS, PAYMENT_MODES } from "../../../shared/index";

// Documents fit this domain: an entry may be a plain expense, a split, or a loan,
// and the parser already emits JSON in that shape.

const SplitSchema = new Schema(
  { total: { type: Number, required: true }, people: { type: Number, required: true }, paidByMe: { type: Boolean, default: true } },
  { _id: false },
);

const FeeSchema = new Schema({ kind: { type: String, enum: FEE_KINDS, required: true }, app: { type: String, required: true } }, { _id: false });

const ExpenseSchema = new Schema(
  {
    date: { type: String, required: true, index: true }, // YYYY-MM-DD local
    description: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    paymentMode: { type: String, enum: PAYMENT_MODES, required: true },
    category: { type: String, enum: CATEGORIES, required: true },
    type: { type: String, enum: ["Need", "Want", "Saving"], required: true },
    split: { type: SplitSchema, required: false },
    planned: { type: Boolean, default: null },
    fee: { type: FeeSchema, required: false },
    batchId: { type: String, index: true }, // everything saved by one confirmation, for voice undo
    rawTranscript: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

const LoanSchema = new Schema(
  {
    person: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    direction: { type: String, enum: ["lent", "borrowed"], required: true },
    date: { type: String, required: true },
    settled: { type: Boolean, default: false },
    note: { type: String, default: "" },
    batchId: { type: String, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

const SettingsSchema = new Schema(
  {
    key: { type: String, default: "default", unique: true },
    weeklyLimit: { type: Number, default: 2500, min: 0 },
    replyLanguage: { type: String, enum: ["hinglish", "english"], default: "hinglish" },
    speechLang: { type: String, enum: ["en-IN", "hi-IN"], default: "en-IN" },
    voiceOut: { type: String, enum: ["browser", "openai"], default: "browser" },
    askImpulse: { type: Boolean, default: true },
  },
  { versionKey: false },
);

export const ExpenseModel = mongoose.model("Expense", ExpenseSchema);
export const LoanModel = mongoose.model("Loan", LoanSchema);
export const SettingsModel = mongoose.model("Settings", SettingsSchema);

export async function getSettings() {
  const s = await SettingsModel.findOneAndUpdate({ key: "default" }, { $setOnInsert: { key: "default" } }, { upsert: true, new: true }).lean();
  return {
    weeklyLimit: s!.weeklyLimit,
    replyLanguage: s!.replyLanguage as "hinglish" | "english",
    speechLang: s!.speechLang as "en-IN" | "hi-IN",
    voiceOut: s!.voiceOut as "browser" | "openai",
    askImpulse: s!.askImpulse !== false,
  };
}
