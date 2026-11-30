import mongoose from "mongoose";
import type { PendingAction, ProfilePatch, ReplyLanguage } from "../../../shared/index";
import { ExpenseModel, GoalModel, getSettings, LoanModel, SettingsModel } from "../db/models";
import type { DetectedAction } from "../parser/actions";
import { formatINR } from "../parser/numbers";
import { goalKey, type DetectedPersonal } from "../parser/personal";
import { monthsLeft, ordinal } from "./insights";
import { today } from "./summary";

const H = (lang: ReplyLanguage) => lang === "hinglish";
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MONTH_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "30 June 2027" */
export function spokenDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${d} ${MONTH_EN[m - 1]} ${y}`;
}

const STAGE_LABEL: Record<string, { english: string; hinglish: string }> = {
  student: { english: "a student", hinglish: "student" },
  fresher: { english: "a fresher", hinglish: "fresher" },
  professional: { english: "a working professional", hinglish: "working professional" },
};

/** Find a saved goal by a spoken name: exact match first, then one name containing the other. */
async function findGoal(name: string) {
  const goals = await GoalModel.find().lean();
  const key = goalKey(name);
  if (!key) return null;
  const exact = goals.find((g) => goalKey(g.name) === key);
  if (exact) return exact;
  const words = (s: string) => ` ${s} `;
  const partial = goals.filter((g) => {
    const k = goalKey(g.name);
    return k && (words(k).includes(words(key)) || words(key).includes(words(k)));
  });
  return partial.length === 1 ? partial[0] : null;
}

/** Turn a detected voice action into a concrete, confirmable action (or explain why not). */
export async function prepareAction(a: DetectedAction | DetectedPersonal, lang: ReplyLanguage): Promise<{ action?: PendingAction; reply: string }> {
  if (a.type === "goal-new" || a.type === "goal-add" || a.type === "profile") return preparePersonal(a, lang);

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

async function preparePersonal(a: DetectedPersonal, lang: ReplyLanguage): Promise<{ action?: PendingAction; reply: string }> {
  const h = H(lang);
  if (a.type === "goal-new") {
    // "Save 2000 for Goa trip" when that goal already exists (and no new deadline) is a contribution.
    const existing = await findGoal(a.name);
    if (existing && !a.deadline) return preparePersonal({ type: "goal-add", name: a.name, amount: a.target }, lang);
    const action: PendingAction = { type: "goal-new", name: a.name, target: a.target, deadline: a.deadline };
    return { action, reply: goalNewQuestion(action, lang, (await getSettings()).payday) };
  }
  if (a.type === "goal-add") {
    const g = await findGoal(a.name);
    if (!g) {
      return {
        reply: h
          ? `${a.name} naam ka koi goal nahi mila. Naya banane ke liye boliye: "${a.name} ke liye June tak 50000 bachana hai".`
          : `I couldn't find a goal called ${a.name}. To start one, say "Save 50000 for ${a.name} by June".`,
      };
    }
    const action: PendingAction = { type: "goal-add", goalId: String(g._id), name: g.name, amount: a.amount, saved: g.saved ?? 0, target: g.target };
    const after = action.saved + action.amount;
    return {
      action,
      reply: h
        ? `${g.name} mein ${formatINR(a.amount)} daalun? Total ${formatINR(after)} / ${formatINR(g.target)} ho jayega. Save karun?`
        : `Add ${formatINR(a.amount)} to ${g.name}? That makes ${formatINR(after)} of ${formatINR(g.target)}. Shall I save?`,
    };
  }
  const action: PendingAction = { type: "profile", patch: a.patch };
  return { action, reply: `${profileLine(a.patch, lang)} ${h ? "Save karun?" : "Shall I save?"}` };
}

export function goalNewQuestion(a: Extract<PendingAction, { type: "goal-new" }>, lang: ReplyLanguage, payday: number | null): string {
  const h = H(lang);
  if (!a.deadline) {
    return h
      ? `Naya goal: ${a.name}, ${formatINR(a.target)}. Koi deadline nahi. Save karun?`
      : `New goal: ${a.name}, ${formatINR(a.target)}, no deadline. Shall I save?`;
  }
  const perMonth = Math.ceil(a.target / monthsLeft(today(), a.deadline, payday));
  return h
    ? `Naya goal: ${a.name}, ${formatINR(a.target)}, ${spokenDate(a.deadline)} tak. Har mahine lagbhag ${formatINR(perMonth)} bachane honge. Save karun?`
    : `New goal: ${a.name}, ${formatINR(a.target)} by ${spokenDate(a.deadline)}. That's about ${formatINR(perMonth)} a month. Shall I save?`;
}

/** "Monthly income: ₹40,000." for the confirm question and the done reply. */
export function profileLine(p: ProfilePatch, lang: ReplyLanguage): string {
  const h = H(lang);
  const parts: string[] = [];
  if (p.monthlyIncome != null) parts.push(h ? `Monthly income ${formatINR(p.monthlyIncome)}.` : `Monthly income: ${formatINR(p.monthlyIncome)}.`);
  if (p.lifeStage) parts.push(h ? `Aap ${STAGE_LABEL[p.lifeStage].hinglish} hain.` : `You're ${STAGE_LABEL[p.lifeStage].english}.`);
  if (p.payday != null) parts.push(h ? `Salary ${p.payday} tarikh ko aati hai.` : `Payday: the ${ordinal(p.payday)} of each month.`);
  return parts.join(" ");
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
  const h = H(lang);
  if (a.type === "undo") {
    await Promise.all([ExpenseModel.deleteMany({ batchId: a.batchId }), LoanModel.deleteMany({ batchId: a.batchId })]);
    return h ? `Hata diya: ${a.label}.` : `Removed: ${a.label}.`;
  }
  if (a.type === "goal-new") {
    const name = String(a.name).trim().slice(0, 60);
    const target = Number(a.target);
    if (!name || !(target > 0)) return h ? "Goal samajh nahi aaya." : "I couldn't understand that goal.";
    const deadline = typeof a.deadline === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.deadline) ? a.deadline : null;
    await GoalModel.create({ name, target, saved: 0, deadline });
    return h ? `Goal save ho gaya: ${name}. Paise daalne ke liye boliye "${name} mein 2000 daalo".` : `Goal saved: ${name}. To add money, say "Put 2000 in ${name}".`;
  }
  if (a.type === "goal-add") {
    const amount = Number(a.amount);
    const g = amount > 0 && mongoose.isValidObjectId(a.goalId) ? await GoalModel.findByIdAndUpdate(a.goalId, { $inc: { saved: amount } }, { new: true }).lean() : null;
    if (!g) return h ? "Woh goal ab nahi mila." : "That goal no longer exists.";
    const pct = Math.min(100, Math.floor((g.saved / g.target) * 100));
    if (g.saved >= g.target) return h ? `Badhai ho! ${g.name} ka target ${formatINR(g.target)} poora ho gaya.` : `Congratulations! ${g.name} has reached its ${formatINR(g.target)} target.`;
    return h
      ? `Done. ${g.name}: ${formatINR(g.saved)} / ${formatINR(g.target)}, ${pct}% ho gaya.`
      : `Done. ${g.name} is at ${formatINR(g.saved)} of ${formatINR(g.target)}, ${pct}%.`;
  }
  if (a.type === "profile") {
    const set: Record<string, unknown> = {};
    const p = a.patch ?? {};
    if (p.monthlyIncome != null && Number(p.monthlyIncome) >= 0) set.monthlyIncome = Math.round(Number(p.monthlyIncome));
    if (p.lifeStage === "student" || p.lifeStage === "fresher" || p.lifeStage === "professional") set.lifeStage = p.lifeStage;
    if (p.payday != null && Number(p.payday) >= 1 && Number(p.payday) <= 31) set.payday = Math.round(Number(p.payday));
    if (!Object.keys(set).length) return h ? "Kuch badla nahi." : "Nothing to change.";
    await SettingsModel.updateOne({ key: "default" }, { $set: set }, { upsert: true });
    return `${h ? "Done." : "Got it."} ${profileLine(set as ProfilePatch, lang)}`;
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
  if (left > 0) return h ? `Done. ${a.person} ke saath ${formatINR(left)} abhi baaki hai.` : `Done. ${formatINR(left)} is still open with ${a.person}.`;
  return h ? `Done. ${a.person} ke saath hisaab clear!` : `Done. You're all square with ${a.person}!`;
}
