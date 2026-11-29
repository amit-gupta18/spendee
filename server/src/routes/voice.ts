import { Router } from "express";
import multer from "multer";
import type { CommandResult, FollowUp, ParsedItem, ParseResult, PendingAction } from "../../../shared/index";
import { KeyNotSetError, parseWithAI, speak, transcribe } from "../ai/openai";
import { aiEnabled } from "../config";
import { getSettings, ExpenseModel, LoanModel } from "../db/models";
import { detectAction } from "../parser/actions";
import { parseCommand, plannedAnswer, yesNo } from "../parser/commands";
import { isFood } from "../parser/categories";
import { normalize, parseRules } from "../parser/index";
import { formatINR } from "../parser/numbers";
import { detectQuery, queryLabel } from "../parser/query";
import { confirmReply, REPLIES, savedReply } from "../parser/reply";
import { executeAction, prepareAction, settleQuestion } from "../services/actions";
import { saveItems, setPlanned } from "../services/entries";
import { computeSummary, parserContext } from "../services/summary";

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
    if (q.fees) filter["fee.app"] = { $exists: true };
    matches = await ExpenseModel.find(filter).sort({ date: -1, createdAt: -1 }).lean();
    if (q.food) matches = matches.filter((m) => isFood(m.description));
    total = matches.reduce((s, m) => s + m.amount, 0);
    const label = queryLabel(q, lang);
    const top = [...matches].sort((a, b) => b.amount - a.amount).slice(0, 2).map((m) => `${m.description} ${formatINR(m.amount)}`);
    const period = q.periodLabel[lang];
    let reply = h
      ? `${period}${label ? " " + label : ""} ${formatINR(total)} kharch hua, ${matches.length} entries.`
      : `${period} you spent ${formatINR(total)}${label ? " " + label : ""}, across ${matches.length} entries.`;
    if (q.fees && total > 0) {
      const chai = Math.floor(total / 20);
      reply += h ? ` Itne mein ${chai} chai aa jaati!` : ` That's ${chai} cups of chai.`;
    } else if (top.length) reply += h ? ` Sabse bada: ${top.join(", ")}.` : ` Biggest: ${top.join(", ")}.`;
    return res.json({ type: "query", reply, total, matches: matches.slice(0, 20) as any, source: "rules", transcript } satisfies ParseResult);
  }

  const act = detectAction(transcript);
  if (act) {
    const prepared = await prepareAction(act, lang);
    if (prepared.action) {
      return res.json({ type: "action", action: prepared.action, reply: prepared.reply, source: "rules", transcript } satisfies ParseResult);
    }
    return res.json({ type: "unknown", reply: prepared.reply, source: "rules", transcript } satisfies ParseResult);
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
  const pendingAction = req.body?.pendingAction as PendingAction | undefined;
  const rawTranscript = String(req.body?.rawTranscript ?? "");
  const settings = await getSettings();
  const lang = settings.replyLanguage;
  const ctx = await parserContext();

  if (pendingAction) {
    const answer = yesNo(text);
    const num = normalize(text).split(" ").find((t) => /^\d+(\.\d+)?$/.test(t));
    if (pendingAction.type === "settle" && num && answer !== "no") {
      // "300 hi diye" → partial settlement
      const edited = { ...pendingAction, amount: Math.min(Number(num), pendingAction.outstanding) };
      return res.json({ action: "edit", items: [], pendingAction: edited, reply: settleQuestion(edited, lang) } satisfies CommandResult);
    }
    if (answer === "yes") {
      const reply = await executeAction(pendingAction, lang);
      return res.json({ action: "save", items: [], reply, summary: await computeSummary() } satisfies CommandResult);
    }
    if (answer === "no") return res.json({ action: "cancel", items: [], reply: REPLIES.cancelled(lang) } satisfies CommandResult);
    return res.json({ action: "unknown", items: [], pendingAction, reply: REPLIES.confirmHelp(lang) } satisfies CommandResult);
  }

  const result: CommandResult = parseCommand(text, items, { today: ctx.today, lang, avgAmount: ctx.avgAmount });
  if (result.action === "save") return res.json(await saveAndReply(result.items, rawTranscript, settings));
  res.json(result);
});

async function saveAndReply(items: ParsedItem[], rawTranscript: string, settings: Awaited<ReturnType<typeof getSettings>>): Promise<CommandResult> {
  const out = await saveItems(items, rawTranscript);
  const summary = await computeSummary();
  const followUp: FollowUp | undefined = settings.askImpulse ? out.followUp : undefined;
  return {
    action: "save",
    items,
    reply: savedReply(summary, settings.replyLanguage, out.saved, out.skipped, out.fees, !!followUp),
    summary,
    followUp,
  };
}

/** Answer to "Plan tha ya mann kiya?". handled:false means it was something else (e.g. a new entry). */
voice.post("/followup", async (req, res) => {
  const text = String(req.body?.text ?? "");
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).filter((id: unknown) => typeof id === "string" && /^[a-f0-9]{24}$/.test(id));
  const lang = (await getSettings()).replyLanguage;
  const h = lang === "hinglish";
  const answer = plannedAnswer(text);
  if (answer === null) return res.json({ handled: false });
  if (answer === "skip") return res.json({ handled: true, reply: h ? "Koi baat nahi." : "No problem." });
  await setPlanned(ids, answer);
  const summary = await computeSummary();
  const reply = answer
    ? h ? "Badhiya, planned kharcha." : "Nice, a planned spend."
    : h
      ? `Noted, mann kiya.${summary.impulsePercent !== null ? ` Is mahine ${summary.impulsePercent}% kharche impulse the.` : ""}`
      : `Noted as impulse.${summary.impulsePercent !== null ? ` ${summary.impulsePercent}% of this month's tagged spends were impulse.` : ""}`;
  res.json({ handled: true, reply, summary });
});

/** One-tap undo of the last saved batch (the voice path confirms first). */
voice.post("/undo", async (req, res) => {
  const lang = (await getSettings()).replyLanguage;
  const prepared = await prepareAction({ type: "undo" }, lang);
  if (!prepared.action) return res.json({ ok: false, reply: prepared.reply });
  const reply = await executeAction(prepared.action, lang);
  res.json({ ok: true, reply, summary: await computeSummary() });
});

/** Save from a button tap (same as saying "haan"). Also runs a confirmed action (undo / settle). */
voice.post("/entries", async (req, res) => {
  const settings = await getSettings();
  const pendingAction = req.body?.pendingAction as PendingAction | undefined;
  if (pendingAction) {
    const reply = await executeAction(pendingAction, settings.replyLanguage);
    return res.json({ action: "save", items: [], reply, summary: await computeSummary() } satisfies CommandResult);
  }
  const items = (req.body?.items ?? []) as ParsedItem[];
  res.json(await saveAndReply(items, String(req.body?.rawTranscript ?? ""), settings));
});
