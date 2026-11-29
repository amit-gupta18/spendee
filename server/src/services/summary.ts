import type { Category, PaymentMode, SpendType, Summary } from "../../../shared/index";
import { config } from "../config";
import { getSettings, ExpenseModel, LoanModel } from "../db/models";
import { addDays, monthStart, todayIn, weekStart } from "../parser/dates";

export const today = () => todayIn(config.timezone);

export async function computeSummary(day = today()): Promise<Summary> {
  const settings = await getSettings();
  const ws = weekStart(day);
  const ms = monthStart(day);
  const from = [ws, ms, addDays(day, -6)].sort()[0];

  const rows = await ExpenseModel.find({ date: { $gte: from, $lte: day } }, { date: 1, amount: 1, type: 1, planned: 1 }).lean();
  let todaySum = 0, week = 0, month = 0;
  const byType: Record<SpendType, number> = { Need: 0, Want: 0, Saving: 0 };
  const perDay = new Map<string, number>();
  let tagged = 0, impulse = 0;
  for (const r of rows) {
    if (r.date === day) todaySum += r.amount;
    if (r.date >= ws) week += r.amount;
    if (r.date >= ms) {
      month += r.amount;
      byType[r.type as SpendType] += r.amount;
      if (r.planned !== null && r.planned !== undefined) {
        tagged++;
        if (r.planned === false) impulse++;
      }
    }
    perDay.set(r.date, (perDay.get(r.date) ?? 0) + r.amount);
  }

  const byCategory = await ExpenseModel.aggregate<{ _id: Category; amount: number }>([
    { $match: { date: { $gte: ms, $lte: day } } },
    { $group: { _id: "$category", amount: { $sum: "$amount" } } },
    { $sort: { amount: -1 } },
  ]);

  const loans = await LoanModel.aggregate<{ _id: string; amount: number }>([
    { $match: { settled: false } },
    { $group: { _id: "$direction", amount: { $sum: "$amount" } } },
  ]);

  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(day, i - 6);
    return { date: d, amount: perDay.get(d) ?? 0 };
  });

  return {
    today: todaySum,
    week,
    month,
    weeklyLimit: settings.weeklyLimit,
    weekPercent: settings.weeklyLimit > 0 ? Math.round((week / settings.weeklyLimit) * 100) : 0,
    byType,
    byCategory: byCategory.map((c) => ({ category: c._id, amount: c.amount })),
    owedToMe: loans.find((l) => l._id === "lent")?.amount ?? 0,
    iOwe: loans.find((l) => l._id === "borrowed")?.amount ?? 0,
    impulsePercent: tagged > 0 ? Math.round((impulse / tagged) * 100) : null,
    last7Days,
  };
}

/** Inputs the parser uses for smart defaults: last used payment mode, average amount. */
export async function parserContext() {
  const last = await ExpenseModel.findOne({ rawTranscript: { $ne: "(demo data)" } }).sort({ createdAt: -1 }).lean()
    ?? (await ExpenseModel.findOne().sort({ date: -1, createdAt: -1 }).lean());
  const avg = await ExpenseModel.aggregate<{ avg: number }>([
    { $match: { date: { $gte: addDays(today(), -30) } } },
    { $group: { _id: null, avg: { $avg: "$amount" } } },
  ]);
  return { today: today(), lastMode: (last?.paymentMode as PaymentMode) ?? null, avgAmount: avg[0]?.avg ?? null };
}
