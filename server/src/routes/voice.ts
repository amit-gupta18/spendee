import { Router } from "express";
import multer from "multer";
import type { CommandResult, ParsedItem, ParseResult } from "../../../shared/index";
import { KeyNotSetError, parseWithAI, speak, transcribe } from "../ai/openai";
import { aiEnabled } from "../config";
import { getSettings, ExpenseModel, LoanModel } from "../db/models";
import { parseCommand } from "../parser/commands";
import { isFood } from "../parser/categories";
import { normalize, parseRules } from "../parser/index";
import { formatINR } from "../parser/numbers";
import { detectQuery, queryLabel } from "../parser/query";
import { confirmReply, REPLIES, savedReply } from "../parser/reply";
import { saveItems } from "../services/entries";
import { computeSummary, parserContext, today } from "../services/summary";

export const voice = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const keyNotSet = { error: "key_not_set", message: "Smart mode is off: OPENAI_API_KEY is not set on the server." };

/** Speech → text via OpenAI. Without a key the client uses the browser's Web Speech API instead. */
voice.post("/transcribe", upload.single("audio"), async (req, res) => {
  if (!aiEnabled()) return res.status(400).json(keyNotSet);
  if (!req.file?.buffer?.length) return res.status(400).json({ error: "no_audio", message: "No audio received." });
  try {
    const text = await transcribe(req.file.buffer, req.file.mimetype, String(req.body?.lang ?? "en-IN"));
    res.json({ text });
  } catch (err) {
    if (err instanceof KeyNotSetError) return res.status(400).json(keyNotSet);
    console.error("[transcribe]", (err as Error).message);
    res.status(502).json({ error: "transcribe_failed", message: "Transcription failed, falling back to browser speech." });
  }
});

/** Text → speech via OpenAI (optional; the browser's speechSynthesis is the default). */
voice.post("/tts", async (req, res) => {
  if (!aiEnabled()) return res.status(400).json(keyNotSet);
  const text = String(req.body?.text ?? "").slice(0, 600);
  if (!text) return res.status(400).json({ error: "no_text" });
  try {
    const audio = await speak(text);
    res.set("Content-Type", "audio/mpeg").send(audio);
  } catch (err) {
    console.error("[tts]", (err as Error).message);
    res.status(502).json({ error: "tts_failed" });
  }
});

/** Utterance → entries to confirm, or an answer to a spoken question. */
voice.post("/parse", async (req, res) => {
  const transcript = String(req.body?.text ?? "").trim();
  const settings = await getSettings();
  const lang = settings.replyLanguage;

  if (!transcript || normalize(transcript).replace(/[ ,]/g, "").length === 0) {
    const r: ParseResult = { type: "empty", reply: REPLIES.empty(lang), source: "rules", transcript };
    return res.json(r);
  }

  const ctx = await parserContext();

  const q = detectQuery(transcript, ctx.today);
  if (q) {
    let total = 0;
    let matches: any[] = [];
    const h = lang === "hinglish";
    if (q.loans) {
      const loans = await LoanModel.find({ settled: false }).lean();
      const lent = loans.filter((l) => l.direction === "lent").reduce((s, l) => s + l.amount, 0);
      const borrowed = loans.filter((l) => l.direction === "borrowed").reduce((s, l) => s + l.amount, 0);
      const reply = h
        ? `Logon ko ${formatINR(lent)} lene hain, aur aapko ${formatINR(borrowed)} dene hain.`
        : `People owe you ${formatINR(lent)}, and you owe ${formatINR(borrowed)}.`;
      return res.json({ type: "query", reply, total: lent, matches: [], source: "rules", transcript } satisfies ParseResult);
    }
    const filter: Record<string, unknown> = { date: { $gte: q.from, $lte: q.to } };
    if (q.category) filter.category = q.category;
    if (q.type) filter.type = q.type;
    if (q.paymentMode) filter.paymentMode = q.paymentMode;
    matches = await ExpenseModel.find(filter).sort({ date: -1, createdAt: -1 }).lean();
    if (q.food) matches = matches.filter((m) => isFood(m.description));
    total = matches.reduce((s, m) => s + m.amount, 0);
    const label = queryLabel(q, lang);
    const top = [...matches].sort((a, b) => b.amount - a.amount).slice(0, 2).map((m) => `${m.description} ${formatINR(m.amount)}`);
    const period = q.periodLabel[lang];
    let reply = h
      ? `${period}${label ? " " + label : ""} ${formatINR(total)} kharch hua, ${matches.length} entries.`
      : `${period} you spent ${formatINR(total)}${label ? " " + label : ""}, across ${matches.length} entries.`;
    if (top.length) reply += h ? ` Sabse bada: ${top.join(", ")}.` : ` Biggest: ${top.join(", ")}.`;
    return res.json({ type: "query", reply, total, matches: matches.slice(0, 20) as any, source: "rules", transcript } satisfies ParseResult);
  }

  let items: ParsedItem[] = [];
  let source: "ai" | "rules" = "rules";
  if (aiEnabled()) {
    try {
      items = await parseWithAI(transcript, ctx);
      source = "ai";
    } catch (err) {
      console.warn("[parse] AI failed, using rules:", (err as Error).message);
    }
  }
  // Rules are the fallback, and also a safety net when the model returns nothing.
  if (items.length === 0) {
    items = parseRules(transcript, ctx);
    source = "rules";
  }

  // Items with neither an amount nor a recognisable word are noise ("blah blah weather").
  const usable = items.filter((i) => i.amount !== null || (i.description !== "Kharcha" && i.confidence >= 0.3));
  if (usable.length === 0) {
    return res.json({ type: "unknown", reply: REPLIES.unknown(lang), source: "rules", transcript } satisfies ParseResult);
  }
  res.json({ type: "entries", items: usable, reply: confirmReply(usable, ctx.today, lang), source, transcript } satisfies ParseResult);
});

/** What the user says while the confirm card is open: yes / no / "300 tha" / "cash mein tha". */
voice.post("/command", async (req, res) => {
  const text = String(req.body?.text ?? "");
  const items = (req.body?.items ?? []) as ParsedItem[];
  const rawTranscript = String(req.body?.rawTranscript ?? "");
  const settings = await getSettings();
  const ctx = await parserContext();
  const result: CommandResult = parseCommand(text, items, { today: ctx.today, lang: settings.replyLanguage, avgAmount: ctx.avgAmount });

  if (result.action === "save") {
    const out = await saveItems(items, rawTranscript);
    const summary = await computeSummary();
    return res.json({ ...result, reply: savedReply(summary, settings.replyLanguage, out.saved, out.skipped), summary, saved: out });
  }
  res.json(result);
});

/** Save from a button tap (same as saying "haan"). */
voice.post("/entries", async (req, res) => {
  const items = (req.body?.items ?? []) as ParsedItem[];
  const rawTranscript = String(req.body?.rawTranscript ?? "");
  const settings = await getSettings();
  const out = await saveItems(items, rawTranscript);
  const summary = await computeSummary(today());
  res.json({ action: "save", items, reply: savedReply(summary, settings.replyLanguage, out.saved, out.skipped), summary, saved: out });
});
