import mongoose, { Schema } from "mongoose";
import { CATEGORIES, FEE_KINDS, LIFE_STAGES, PAYMENT_MODES, type LifeStage, type Settings } from "../../../shared/index";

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
    replyLanguage: { type: String, enum: ["hinglish", "english"], default: "english" },
    speechLang: { type: String, enum: ["en-IN", "hi-IN"], default: "en-IN" },
    voiceOut: { type: String, enum: ["browser", "openai"], default: "browser" },
    askImpulse: { type: Boolean, default: true },
    // true once the user picks a reply language in Settings; until then the default may change (see getSettings)
    replyLanguageChosen: { type: Boolean, default: false },
    // Profile: all optional
    lifeStage: { type: String, enum: [...LIFE_STAGES, null], default: null },
    monthlyIncome: { type: Number, default: null, min: 0 },
    payday: { type: Number, default: null, min: 1, max: 31 },
  },
  { versionKey: false },
);

const GoalSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    target: { type: Number, required: true, min: 1 },
    saved: { type: Number, default: 0, min: 0 },
    deadline: { type: String, default: null }, // YYYY-MM-DD
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

export const ExpenseModel = mongoose.model("Expense", ExpenseSchema);
export const LoanModel = mongoose.model("Loan", LoanSchema);
export const SettingsModel = mongoose.model("Settings", SettingsSchema);
export const GoalModel = mongoose.model("Goal", GoalSchema);

export async function getSettings(): Promise<Settings> {
  let s = await SettingsModel.findOneAndUpdate({ key: "default" }, { $setOnInsert: { key: "default" } }, { upsert: true, new: true }).lean();
  // One-time migration to the English-first default. Databases created before it hold the old default
  // "hinglish" without the user ever choosing it: switch those to English. Once the user picks a language
  // in Settings, replyLanguageChosen is true and this never touches it again. The filter makes it a no-op
  // when it has already run (no long-running process needed: it runs on the first read, also on Lambda).
  if (s!.replyLanguage === "hinglish" && !s!.replyLanguageChosen) {
    s = await SettingsModel.findOneAndUpdate(
      { key: "default", replyLanguage: "hinglish", replyLanguageChosen: { $ne: true } },
      { $set: { replyLanguage: "english" } },
      { new: true },
    ).lean() ?? s;
  }
  return {
    weeklyLimit: s!.weeklyLimit,
    replyLanguage: s!.replyLanguage as "hinglish" | "english",
    speechLang: s!.speechLang as "en-IN" | "hi-IN",
    voiceOut: s!.voiceOut as "browser" | "openai",
    askImpulse: s!.askImpulse !== false,
    lifeStage: (s!.lifeStage as LifeStage | null) ?? null,
    monthlyIncome: s!.monthlyIncome ?? null,
    payday: s!.payday ?? null,
  };
}
