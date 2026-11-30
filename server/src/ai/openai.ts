import OpenAI, { toFile } from "openai";
import { CATEGORIES, CATEGORY_TYPE, FEE_KINDS, PAYMENT_MODES, type Category, type FeeKind, type ParsedItem, type PaymentMode } from "../../../shared/index";
import { aiEnabled, config } from "../config";
import { Lru, withBudget } from "./budget";
import { addDays } from "../parser/dates";
import { isSuspicious, type ParseContext } from "../parser/index";

// OpenAI is an upgrade, never a dependency: every caller falls back to the
// browser + rule-based parser when the key is missing or the API fails.

export class KeyNotSetError extends Error {
  constructor() {
    super("OPENAI_API_KEY is not set");
  }
}

let client: OpenAI | null = null;
let clientKey = "";
function getClient(): OpenAI {
  if (!aiEnabled()) throw new KeyNotSetError();
  if (!client || clientKey !== config.openai.apiKey) {
    clientKey = config.openai.apiKey;
    // No SDK retries: a retry on 429 doubles traffic, and every caller has a free fallback.
    client = new OpenAI({ apiKey: clientKey, timeout: 15_000, maxRetries: 0 });
  }
  return client;
}

const TRANSCRIBE_PROMPT =
  "Indian student logging expenses in Hinglish (Hindi + English). Examples: 'Momos 200 UPI', " +
  "'Chai 20, samosa 30, auto 80, sab cash', 'Kal Swiggy pe 249 diye', 'Dinner 900, teen log the, maine pay kiya', " +
  "'Rahul ko 500 udhaar diye', 'haan', 'nahi', '300 tha', 'cash mein tha'. Write Hindi words in Roman script and amounts as digits.";

export async function transcribe(audio: Buffer, mimetype: string, lang: string): Promise<string> {
  const ext = mimetype.includes("mp4") ? "mp4" : mimetype.includes("ogg") ? "ogg" : mimetype.includes("wav") ? "wav" : "webm";
  const file = await toFile(audio, `speech.${ext}`, { type: mimetype || "audio/webm" });
  const res = await withBudget("transcribe", () => getClient().audio.transcriptions.create({
    file,
    model: config.openai.transcribeModel,
    prompt: TRANSCRIBE_PROMPT,
    ...(lang.startsWith("hi") ? {} : { language: "en" }),
  }));
  return (res.text ?? "").trim();
}

// Replies repeat a lot ("Save karun?", "Ho gaya!"), so cache the audio.
const ttsCache = new Lru<Buffer>(80);

export async function speak(text: string): Promise<Buffer> {
  const key = `${config.openai.ttsModel}|${config.openai.ttsVoice}|${text}`;
  const hit = ttsCache.get(key);
  if (hit) return hit;
  const res = await withBudget("tts", () => getClient().audio.speech.create({
    model: config.openai.ttsModel,
    voice: config.openai.ttsVoice as "alloy",
    input: text,
    instructions: "Speak in a warm, friendly Indian English accent. Hindi words are written in Roman script; pronounce them naturally.",
    response_format: "mp3",
  }));
  const audio = Buffer.from(await res.arrayBuffer());
  ttsCache.set(key, audio);
  return audio;
}

const ITEM_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "description", "amount", "paymentMode", "category", "daysAgo", "splitPeople", "paidByMe", "person", "direction", "planned", "feeKind", "feeApp"],
        properties: {
          kind: { type: "string", enum: ["expense", "loan"] },
          description: { type: "string", description: "Short title-case item name, e.g. 'Momos', 'Swiggy', 'Auto'" },
          amount: { type: ["number", "null"], description: "Total amount spoken in rupees. null if not said." },
          paymentMode: { type: ["string", "null"], enum: [...PAYMENT_MODES, null] },
          category: { type: "string", enum: [...CATEGORIES] },
          daysAgo: { type: "integer", description: "0 today, 1 for kal/yesterday, 2 for parso, etc." },
          splitPeople: { type: ["integer", "null"], description: "Number of people sharing the bill, including the user" },
          paidByMe: { type: ["boolean", "null"] },
          person: { type: ["string", "null"], description: "For loans: the other person" },
          direction: { type: ["string", "null"], enum: ["lent", "borrowed", null] },
          planned: { type: ["boolean", "null"], description: "true if user says it was planned/needed, false if impulse ('mann kiya'), else null" },
          feeKind: { type: ["string", "null"], enum: [...FEE_KINDS, null], description: "Set when this item is an app fee (delivery/platform/handling/... fee), else null" },
          feeApp: { type: ["string", "null"], description: "For fees: the app or place that charged it, e.g. 'Swiggy'" },
        },
      },
    },
  },
} as const;

function systemPrompt(today: string) {
  return [
    "You turn a spoken expense note from an Indian student into structured entries. The note may be English, Hindi or Hinglish, and may contain speech-recognition errors, fillers (umm, matlab) and self-corrections ('200, nahi nahi, 250' means 250).",
    `Today is ${today} (weekday ${new Date(today + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })}).`,
    "Hindi numbers: do sau=200, dhai sau=250, dedh sau=150, sade teen sau=350, pachas=50, 1.5k=1500.",
    "One entry per item bought. 'sab cash' applies cash to all items. Never invent amounts or payment modes: use null when not spoken.",
    "'X ko 500 udhaar diye' = loan lent to X (kind loan, not an expense). 'X se udhaar liye' = borrowed.",
    "For a shared bill ('dinner 900, teen log the, maine pay kiya'): amount is the TOTAL (900), splitPeople=3, paidByMe=true.",
    "Categories: Life Infrastructure (rent, mess, groceries, transport, bills, medicine), Performance & Growth (books, courses, gym, stationery),",
    "Future Me (SIP, savings, investments), Relationships & Generosity (gifts, family, donations), Lifestyle Enjoyment (eating out, snacks, chai, movies, shopping).",
    "Fee X-ray: platform, delivery, handling, convenience, packaging, small-cart and surge fees are SEPARATE items with feeKind and feeApp set and description like 'Swiggy delivery fee'.",
    "'Zepto 320 jisme 45 fees' → order 275 and a fee item 45. 'College fees' or 'mess fees' are NOT app fees (feeKind null).",
    "If the text is not about money at all, return an empty items array.",
  ].join("\n");
}

interface AiItem {
  kind: "expense" | "loan";
  description: string;
  amount: number | null;
  paymentMode: PaymentMode | null;
  category: Category;
  daysAgo: number;
  splitPeople: number | null;
  paidByMe: boolean | null;
  person: string | null;
  direction: "lent" | "borrowed" | null;
  planned: boolean | null;
  feeKind: FeeKind | null;
  feeApp: string | null;
}

// Same sentence on the same day (example chips, retries) → same answer, no second call.
const parseCache = new Lru<string>(200);

export async function parseWithAI(text: string, ctx: ParseContext): Promise<ParsedItem[]> {
  const model = config.openai.parseModel;
  const key = `${model}|${ctx.today}|${text.trim().toLowerCase()}`;
  const content = parseCache.get(key) ?? (await callParse(text, ctx, model));
  parseCache.set(key, content);
  return toItems(content, ctx);
}

async function callParse(text: string, ctx: ParseContext, model: string): Promise<string> {
  // GPT-5 family models reject temperature; they take a reasoning effort instead.
  const tuning = model.startsWith("gpt-5") || /^o\d/.test(model) ? { reasoning_effort: "low" as const } : { temperature: 0 };
  const res = await withBudget("parse", () => getClient().chat.completions.create({
    model,
    ...tuning,
    messages: [
      { role: "system", content: systemPrompt(ctx.today) },
      { role: "user", content: text },
    ],
    response_format: { type: "json_schema", json_schema: { name: "expense_entries", strict: true, schema: ITEM_SCHEMA as unknown as Record<string, unknown> } },
  }));
  const content = res.choices[0]?.message?.content;
  if (!content) throw new Error("empty AI response");
  return content;
}

function toItems(content: string, ctx: ParseContext): ParsedItem[] {
  const parsed = JSON.parse(content) as { items: AiItem[] };
  if (!Array.isArray(parsed.items)) throw new Error("bad AI response");

  return parsed.items.map((a): ParsedItem => {
    const category = (CATEGORIES as readonly string[]).includes(a.category) ? a.category : "Lifestyle Enjoyment";
    const mode = a.paymentMode && (PAYMENT_MODES as readonly string[]).includes(a.paymentMode) ? a.paymentMode : null;
    const date = addDays(ctx.today, -Math.max(0, Math.min(365, a.daysAgo || 0)));
    const base = {
      paymentMode: mode ?? ctx.lastMode ?? "UPI",
      paymentModeGuessed: !mode,
      date,
      planned: a.planned,
    };
    const amount = typeof a.amount === "number" && a.amount > 0 ? Math.round(a.amount) : null;
    if (a.kind === "loan") {
      const person = a.person?.trim() || "Someone";
      const direction = a.direction ?? "lent";
      return {
        ...base,
        kind: "loan",
        description: direction === "lent" ? `Udhaar diya: ${person}` : `Udhaar liya: ${person}`,
        amount,
        category: "Relationships & Generosity",
        type: "Want",
        person,
        direction,
        planned: null,
        confidence: amount === null ? 0.4 : 0.9,
      };
    }
    const fee = a.feeKind && (FEE_KINDS as readonly string[]).includes(a.feeKind) ? { kind: a.feeKind, app: a.feeApp?.trim() || "Other" } : undefined;
    const people = !fee && a.splitPeople && a.splitPeople >= 2 ? a.splitPeople : null;
    const split = people && amount !== null ? { total: amount, people, paidByMe: a.paidByMe ?? true } : undefined;
    const share = split ? Math.round(split.total / split.people) : amount;
    return {
      ...base,
      kind: "expense",
      description: a.description?.trim() || "Kharcha",
      amount: share,
      category,
      type: CATEGORY_TYPE[category],
      split,
      fee,
      planned: fee ? null : a.planned,
      suspicious: isSuspicious(split?.total ?? amount, ctx.avgAmount),
      confidence: amount === null ? 0.4 : 0.9,
    };
  });
}

// ---------- Ask Munshi: answer a question about the user's own numbers ----------

function askSystemPrompt(today: string, lang: "hinglish" | "english") {
  return [
    "You are Munshi, a friendly money companion for a young Indian (student, fresher or young professional). You answer questions about their own money.",
    `Today is ${today}. The user's data is the JSON in the next message: forecast, this month's breakdown, savings levers (estimates), loans, their profile (life stage, monthly income, payday, savings rate, suggested weekly limit), their savings goals with the ₹/month each needs, life-stage tips, and 90-day aggregates.`,
    "Tune advice to the life stage when it is known, and relate spending to their income and goals when those are known.",
    "Rules:",
    "- Answer ONLY from the numbers in the JSON. Never invent, guess or extrapolate figures that are not there. If the data can't answer, say so briefly.",
    lang === "hinglish"
      ? "- Reply in Hinglish (Hindi in Roman script mixed with English), like a friend would say it."
      : "- Reply in simple English.",
    "- Two or three short sentences meant to be spoken aloud. No lists, no markdown, no emojis.",
    "- Write money as ₹ amounts with Indian grouping, e.g. ₹1,250. Round to whole rupees.",
    "- Savings lever amounts are estimates: say 'about' / 'lagbhag'.",
    "- Where it helps, end with ONE concrete saving tip taken from the levers.",
  ].join("\n");
}

/** One short spoken answer. Callers cache it and fall back to rule-based answers on any error (incl. AiBusyError). */
export async function askWithAI(question: string, contextJson: string, today: string, lang: "hinglish" | "english"): Promise<string> {
  const model = config.openai.parseModel;
  // Same tuning as callParse: GPT-5 family / o-series take a reasoning effort instead of temperature.
  const tuning = model.startsWith("gpt-5") || /^o\d/.test(model) ? { reasoning_effort: "low" as const } : { temperature: 0.2 };
  const res = await withBudget("ask", () => getClient().chat.completions.create({
    model,
    ...tuning,
    messages: [
      { role: "system", content: askSystemPrompt(today, lang) },
      { role: "user", content: `DATA ${contextJson}` },
      { role: "user", content: question.slice(0, 400) },
    ],
  }));
  const content = res.choices[0]?.message?.content?.trim();
  if (!content) throw new Error("empty AI answer");
  return content;
}
