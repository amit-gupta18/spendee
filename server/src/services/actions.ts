import type { PendingAction, ReplyLanguage } from "../../../shared/index";
import { ExpenseModel, LoanModel } from "../db/models";
import type { DetectedAction } from "../parser/actions";
import { formatINR } from "../parser/numbers";

const H = (lang: ReplyLanguage) => lang === "hinglish";
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Turn a detected voice action into a concrete, confirmable action (or explain why not). */
export async function prepareAction(a: DetectedAction, lang: ReplyLanguage): Promise<{ action?: PendingAction; reply: string }> {
  if (a.type === "undo") {
    const [e, l] = await Promise.all([
      ExpenseModel.findOne({ batchId: { $exists: true, $ne: null } }).sort({ createdAt: -1 }).lean(),
      LoanModel.findOne({ batchId: { $exists: true, $ne: null } }).sort({ createdAt: -1 }).lean(),
    ]);
    const latest = [e, l].filter(Boolean).sort((x: any, y: any) => +new Date(y.createdAt) - +new Date(x.createdAt))[0] as any;
    if (!latest) return { reply: H(lang) ? "Hatane ke liye koi nayi entry nahi mili." : "There's no recent entry to undo." };
    const batchId = latest.batchId as string;
    const [exps, loans] = await Promise.all([ExpenseModel.find({ batchId }).lean(), LoanModel.find({ batchId }).lean()]);
    const parts = [
      ...exps.map((x) => `${x.description} ${formatINR(x.amount)}`),
      ...loans.filter((x) => !exps.length || !/split/.test(x.person)).map((x) => `${x.person} ${formatINR(x.amount)}`),
    ];
    const label = parts.slice(0, 4).join(", ") + (parts.length > 4 ? "…" : "");
    const count = exps.length + loans.length;
    return {
      action: { type: "undo", batchId, label, count },
      reply: H(lang) ? `Last entry hataun? ${label}.` : `Remove the last entry? ${label}.`,
    };
  }

  const candidates = await LoanModel.find({ settled: false, direction: a.direction, person: new RegExp(`^${escapeRe(a.person)}`, "i") }).sort({ date: 1 }).lean();
  // settle against one exact person name, the same set executeAction will touch
  const loans = candidates.filter((l) => l.person.toLowerCase() === candidates[0]?.person.toLowerCase());
  const outstanding = loans.reduce((s, l) => s + l.amount, 0);
  if (!loans.length || outstanding <= 0) {
    return {
      reply: H(lang)
        ? `${a.person} ka koi baaki udhaar nahi mila.`
        : `I couldn't find anything outstanding with ${a.person}.`,
    };
  }
  const amount = Math.min(a.amount ?? outstanding, outstanding);
  const action: PendingAction = { type: "settle", person: loans[0].person, direction: a.direction, amount, outstanding };
  return { action, reply: settleQuestion(action, lang) };
}

export function settleQuestion(a: Extract<PendingAction, { type: "settle" }>, lang: ReplyLanguage): string {
  const left = a.outstanding - a.amount;
  if (a.direction === "lent") {
    return H(lang)
      ? `${a.person} ne ${formatINR(a.amount)} wapas kiye${left > 0 ? `, ${formatINR(left)} baaki rahenge` : ", hisaab clear"}. Save karun?`
      : `${a.person} paid back ${formatINR(a.amount)}${left > 0 ? `, ${formatINR(left)} still due` : ", all settled"}. Save?`;
  }
  return H(lang)
    ? `Aapne ${a.person} ko ${formatINR(a.amount)} lauta diye${left > 0 ? `, ${formatINR(left)} aur dene hain` : ", hisaab clear"}. Save karun?`
    : `You paid ${a.person} back ${formatINR(a.amount)}${left > 0 ? `, ${formatINR(left)} still to pay` : ", all settled"}. Save?`;
}

export async function executeAction(a: PendingAction, lang: ReplyLanguage): Promise<string> {
  if (a.type === "undo") {
    await Promise.all([ExpenseModel.deleteMany({ batchId: a.batchId }), LoanModel.deleteMany({ batchId: a.batchId })]);
    return H(lang) ? `Hata diya: ${a.label}.` : `Removed: ${a.label}.`;
  }
  // Settle oldest loans first; a partial payment reduces the next one.
  const loans = await LoanModel.find({ settled: false, direction: a.direction, person: new RegExp(`^${escapeRe(a.person)}$`, "i") }).sort({ date: 1, createdAt: 1 });
  let remaining = a.amount;
  for (const loan of loans) {
    if (remaining <= 0) break;
    if (remaining >= loan.amount) {
      remaining -= loan.amount;
      loan.settled = true;
    } else {
      loan.amount -= remaining;
      remaining = 0;
    }
    await loan.save();
  }
  const left = a.outstanding - a.amount;
  if (left > 0) return H(lang) ? `Done. ${a.person} ke saath ${formatINR(left)} abhi baaki hai.` : `Done. ${formatINR(left)} is still open with ${a.person}.`;
  return H(lang) ? `Done. ${a.person} ke saath hisaab clear!` : `Done. You're all square with ${a.person}!`;
}
