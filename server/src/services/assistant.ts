import type { AskKind, AskResult, Insights, ReplyLanguage } from "../../../shared/index";
import { AiBusyError, Lru } from "../ai/budget";
import { askWithAI } from "../ai/openai";
import { aiEnabled, config } from "../config";
import { detectAsk, ruleAnswer } from "../parser/ask";
import { monthStart, weekStart } from "../parser/dates";
import { normalize } from "../parser/normalize";
import { buildInsights, groupItems, loadInsightData, type InsightData } from "./insights";

// "Ask Munshi": answers from the user's own numbers. With AI on, one model call per new
// (question, day, data) combination; otherwise, or when the budget says no, a rule-based answer.

const r = Math.round;

/**
 * The compact JSON the model sees: the insights plus 90-day aggregates (per category, per week,
 * per month, top items). No raw entries, so it stays around 1–2k tokens however much data there is.
 */
export function askContext(data: InsightData, ins: Insights, lang: ReplyLanguage): string {
  const cat = new Map<string, number>();
  const week = new Map<string, number>();
  const month = new Map<string, number>();
  for (const row of data.rows) {
    cat.set(row.category, (cat.get(row.category) ?? 0) + row.amount);
    const ws = weekStart(row.date);
    week.set(ws, (week.get(ws) ?? 0) + row.amount);
    const m = monthStart(row.date).slice(0, 7);
    month.set(m, (month.get(m) ?? 0) + row.amount);
  }
  const sorted = (m: Map<string, number>) => [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const ctx = {
    today: ins.today,
    currency: "INR",
    weeklyLimit: data.weeklyLimit,
    forecast: ins.forecast,
    thisMonth: ins.where,
    savingsLeversEstimatedPerMonth: ins.levers.map((l) => ({ kind: l.kind, aboutPerMonth: l.monthly, what: l.title[lang] })),
    loans: ins.loans,
    // Profile + goals: savingsRate = (income − projected month spend) ÷ income; goal perMonth = remaining ÷ months left.
    profile: ins.profile,
    goals: ins.goals.map((g) => ({ name: g.name, target: g.target, saved: g.saved, deadline: g.deadline, perMonth: g.perMonth, status: g.status, shortByPerMonth: g.shortBy })),
    lifeStageTips: ins.tips.map((t) => t[lang]),
    last90Days: {
      byCategory: [...cat.entries()].map(([c, a]) => ({ category: c, total: r(a) })).sort((a, b) => b.total - a.total),
      byWeekStartingMonday: sorted(week).map(([w, a]) => ({ week: w, total: r(a) })),
      byMonth: sorted(month).map(([m, a]) => ({ month: m, total: r(a) })), // first month may be partial
      topItems: groupItems(data.rows).slice(0, 15),
    },
  };
  return JSON.stringify(ctx);
}

// Key: model | language | today | data fingerprint | question. Same question on unchanged data = no new call.
const askCache = new Lru<string>(100);

/** Cheap fingerprint of the data an answer depends on: this month's count + sum, loans, the limit, profile and goals. */
export function dataFingerprint(ins: Insights): string {
  const f = ins.forecast;
  const p = ins.profile;
  const goals = ins.goals.map((g) => `${g.id}/${g.target}/${g.saved}/${g.deadline ?? ""}`).join(",");
  return `${f.entriesThisMonth}:${f.monthToDate}:${f.lastMonthTotal}:${ins.loans.owedToMe}:${ins.loans.iOwe}:${f.week.limit}:${p.lifeStage}:${p.monthlyIncome}:${p.payday}:${goals}`;
}

export async function answerQuestion(text: string, lang: ReplyLanguage, kind: AskKind = detectAsk(text) ?? "overview"): Promise<AskResult> {
  const data = await loadInsightData();
  const ins = buildInsights(data);
  const rules = ruleAnswer(kind, ins, lang);

  if (aiEnabled()) {
    const key = `${config.openai.parseModel}|${lang}|${ins.today}|${dataFingerprint(ins)}|${normalize(text)}`;
    try {
      const reply = askCache.get(key) ?? (await askWithAI(text, askContext(data, ins, lang), ins.today, lang));
      askCache.set(key, reply);
      return { reply, kind, total: rules.total, source: "ai" };
    } catch (err) {
      if (!(err instanceof AiBusyError)) console.warn("[ask] AI failed, using rules:", (err as Error).message);
    }
  }
  return { ...rules, kind, source: "rules" };
}
