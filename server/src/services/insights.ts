import {
  CATEGORIES,
  type Bilingual,
  type Category,
  type GoalPlan,
  type Insights,
  type ItemTotal,
  type Profile,
  type ProfileInsights,
  type SavingsLever,
  type SpendType,
} from "../../../shared/index";
import { config, LARGE_AMOUNT } from "../config";
import { ExpenseModel, GoalModel, getSettings, LoanModel } from "../db/models";
import { addDays, daysBetween, monthStart, todayIn, weekStart } from "../parser/dates";
import { formatINR } from "../parser/numbers";
import { today } from "./summary";

// "Aage ka hisaab": forecasts, where the money went, and savings levers.
// Everything here is deterministic and computed from the user's own entries;
// buildInsights() is a pure function so the maths is unit-tested without a database.

/** The fields of an expense the insights need (a lean Mongo row, or a test fixture). */
export interface InsightRow {
  date: string;
  description: string;
  amount: number;
  category: Category;
  type: SpendType;
  planned?: boolean | null;
  fee?: { kind: string; app: string } | null;
}

export interface InsightLoan {
  person: string;
  amount: number;
  direction: "lent" | "borrowed";
}

export interface InsightGoal {
  id: string;
  name: string;
  target: number;
  saved: number;
  deadline: string | null;
  createdAt: string; // YYYY-MM-DD
}

export interface InsightData {
  today: string;
  weeklyLimit: number;
  rows: InsightRow[]; // the last HISTORY_DAYS days, up to and including today
  loans: InsightLoan[]; // unsettled only
  profile?: Profile; // missing = nothing known
  goals?: InsightGoal[];
}

export const NO_PROFILE: Profile = { lifeStage: null, monthlyIncome: null, payday: null };

/** How far back we load. Covers all of last month on any day, and the assistant's 90-day aggregates. */
export const HISTORY_DAYS = 90;
/** A spend at or under this is "small" (chai, auto, samosa). */
export const SMALL_SPEND = 100;
/** A small spend counts as "repeated" from this many times in the window. */
export const REPEAT_MIN = 3;

// Share of each lever's basis we assume is avoidable. Estimates, shown as "~₹X/month".
export const LEVER_SHARE = { fees: 1, impulse: 0.5, lifestyle: 1, repeat: 0.3 } as const;

const round = (n: number) => Math.round(n);
/** Estimates are rounded to ₹10 so they never look more precise than they are. */
const roundEstimate = (n: number) => Math.round(n / 10) * 10;
const sum = (rows: InsightRow[]) => rows.reduce((s, r) => s + r.amount, 0);
const inRange = (rows: InsightRow[], from: string, to: string) => rows.filter((r) => r.date >= from && r.date <= to);
const isFee = (r: InsightRow) => !!r.fee?.app;

export function daysInMonth(date: string): number {
  const [y, m] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate(); // day 0 of next month = last day of this one
}

/** Group by item / merchant name (case-insensitive), biggest total first. */
export function groupItems(rows: InsightRow[]): ItemTotal[] {
  const map = new Map<string, ItemTotal>();
  for (const r of rows) {
    const key = r.description.trim().toLowerCase();
    const g = map.get(key) ?? { name: r.description.trim(), count: 0, total: 0 };
    g.count++;
    g.total += r.amount;
    map.set(key, g);
  }
  return [...map.values()].map((g) => ({ ...g, total: round(g.total) })).sort((a, b) => b.total - a.total || b.count - a.count);
}

/** Small spends (≤ ₹100, not app fees) that happened REPEAT_MIN+ times: "14 chai = ₹280". */
export function smallRepeats(rows: InsightRow[]): ItemTotal[] {
  return groupItems(rows.filter((r) => r.amount <= SMALL_SPEND && !isFee(r))).filter((g) => g.count >= REPEAT_MIN);
}

/**
 * Forecast formula (amounts in ₹, "regular" = entries under ₹5,000):
 *
 *   oneOffs      = this month's entries ≥ ₹5,000 (rent, fees, a phone). Counted once, never extrapolated,
 *                  so a single rent payment on the 1st doesn't project to 30× rent.
 *   dailyPace    = regular month-to-date ÷ daysElapsed
 *   recentPace   = regular spend in the last 7 days (today included) ÷ 7
 *   pace         = (dailyPace + recentPace) / 2   when there are 7+ days of history,
 *                  dailyPace                      otherwise (a half-empty week would drag it down)
 *   simple       = monthToDate + daysLeft × dailyPace          (plain pace projection)
 *   projected    = monthToDate + daysLeft × pace               (the number we show)
 *   week         = weekSpent + daysLeftInWeek × pace; it crosses the weekly limit on
 *                  today + ceil((limit − weekSpent) ÷ pace) days, if that falls before Sunday.
 */
export function forecast(data: InsightData): Insights["forecast"] {
  const { today: day, rows, weeklyLimit } = data;
  const ms = monthStart(day);
  const dim = daysInMonth(day);
  const daysElapsed = daysBetween(ms, day) + 1;
  const daysLeft = dim - daysElapsed;

  const month = inRange(rows, ms, day);
  const monthToDate = sum(month);
  const oneOffs = sum(month.filter((r) => r.amount >= LARGE_AMOUNT));
  const regular = (rs: InsightRow[]) => sum(rs.filter((r) => r.amount < LARGE_AMOUNT));

  const dailyPace = regular(month) / daysElapsed;
  const recentDailyPace = regular(inRange(rows, addDays(day, -6), day)) / 7;
  const earliest = rows.reduce((min, r) => (r.date < min ? r.date : min), day);
  const fullWeekOfHistory = earliest <= addDays(day, -6);
  const pace = fullWeekOfHistory ? (dailyPace + recentDailyPace) / 2 : dailyPace;

  const lmEnd = addDays(ms, -1);
  const lmStart = monthStart(lmEnd);
  const sameDay = Math.min(daysElapsed, daysInMonth(lmEnd));
  const lastMonthTotal = sum(inRange(rows, lmStart, lmEnd));
  const lastMonthToDate = sum(inRange(rows, lmStart, addDays(lmStart, sameDay - 1)));

  // This week (Monday..Sunday)
  const ws = weekStart(day);
  const weekEnd = addDays(ws, 6);
  const weekRows = inRange(rows, ws, day);
  const weekSpent = sum(weekRows);
  const weekProjected = weekSpent + daysBetween(day, weekEnd) * pace;
  const limit = weeklyLimit;
  const crossedAlready = limit > 0 && weekSpent > limit;
  const willCross = limit > 0 && weekProjected > limit;
  let crossDate: string | null = null;
  if (crossedAlready) {
    let running = 0;
    for (let d = ws; d <= day; d = addDays(d, 1)) {
      running += sum(weekRows.filter((r) => r.date === d));
      if (running > limit) {
        crossDate = d;
        break;
      }
    }
  } else if (willCross && pace > 0) {
    const d = addDays(day, Math.max(1, Math.ceil((limit - weekSpent) / pace)));
    crossDate = d <= weekEnd ? d : null;
  }

  return {
    monthToDate: round(monthToDate),
    entriesThisMonth: month.length,
    daysElapsed,
    daysInMonth: dim,
    dailyPace: round(dailyPace),
    recentDailyPace: round(recentDailyPace),
    oneOffs: round(oneOffs),
    simpleProjection: round(monthToDate + daysLeft * dailyPace),
    projectedMonthEnd: round(monthToDate + daysLeft * pace),
    lastMonthTotal: round(lastMonthTotal),
    lastMonthToDate: round(lastMonthToDate),
    week: { spent: round(weekSpent), projected: round(weekProjected), limit, willCross, crossedAlready, crossDate },
  };
}

/**
 * Savings levers, each an ESTIMATE per month from real entries (window = last 30 days):
 *   fees      100% of app fees (avoidable by ordering direct or picking up)
 *   impulse    50% of "mann kiya" spends (planned === false)
 *   lifestyle 100% of Lifestyle Enjoyment (fees excluded) above last month's level. This month's level is
 *             its pace projection once 7+ days have passed, else the last 30 days. Skipped with no last month.
 *   repeat     30% of the biggest repeated small spend
 * Levers can overlap (an impulse chai is also a repeated small spend). Sorted by ₹; ₹0 levers dropped.
 */
export function savingsLevers(data: InsightData): SavingsLever[] {
  const { today: day, rows } = data;
  const last30 = inRange(rows, addDays(day, -29), day);
  const levers: SavingsLever[] = [];
  const add = (kind: SavingsLever["kind"], basis: number, title: SavingsLever["title"]) => {
    const monthly = roundEstimate(basis * LEVER_SHARE[kind]);
    if (monthly > 0) levers.push({ kind, monthly, basis: round(basis), share: LEVER_SHARE[kind], title });
  };

  const fees = last30.filter(isFee);
  const feeTotal = sum(fees);
  const apps = [...new Set(fees.map((f) => f.fee!.app))].slice(0, 3).join(", ");
  add("fees", feeTotal, {
    hinglish: `App fees${apps ? ` (${apps})` : ""}: seedha order ya khud pickup karo`,
    english: `App fees${apps ? ` (${apps})` : ""}: order direct or pick up yourself`,
  });

  const impulse = sum(last30.filter((r) => r.planned === false));
  add("impulse", impulse, {
    hinglish: `"Mann kiya" wale kharche aadhe karo (${formatINR(impulse)} pichhle 30 din)`,
    english: `Halve impulse buys (${formatINR(impulse)} in the last 30 days)`,
  });

  const ms = monthStart(day);
  const lmEnd = addDays(ms, -1);
  const isLifestyle = (r: InsightRow) => r.category === "Lifestyle Enjoyment" && !isFee(r);
  const lastMonthLifestyle = sum(inRange(rows, monthStart(lmEnd), lmEnd).filter(isLifestyle));
  if (lastMonthLifestyle > 0) {
    const elapsed = daysBetween(ms, day) + 1;
    const thisMonth = elapsed >= 7
      ? (sum(inRange(rows, ms, day).filter(isLifestyle)) / elapsed) * daysInMonth(day)
      : sum(last30.filter(isLifestyle));
    const excess = Math.max(0, thisMonth - lastMonthLifestyle);
    add("lifestyle", excess, {
      hinglish: `Bahar khana aur masti pichle mahine jitna rakho (abhi ${formatINR(excess)} zyada)`,
      english: `Keep eating out & fun at last month's level (${formatINR(excess)} over now)`,
    });
  }

  const top = smallRepeats(last30)[0];
  if (top) {
    add("repeat", top.total, {
      hinglish: `${top.count} baar ${top.name} = ${formatINR(top.total)}: 30% kam karo`,
      english: `${top.count}× ${top.name} = ${formatINR(top.total)}: cut it by 30%`,
    });
  }

  return levers.sort((a, b) => b.monthly - a.monthly);
}

function loanSummary(loans: InsightLoan[]): Insights["loans"] {
  const byPerson = (dir: "lent" | "borrowed") => {
    const m = new Map<string, number>();
    for (const l of loans.filter((x) => x.direction === dir)) m.set(l.person, (m.get(l.person) ?? 0) + l.amount);
    return [...m.entries()].map(([person, amount]) => ({ person, amount: round(amount) })).sort((a, b) => b.amount - a.amount);
  };
  const owedBy = byPerson("lent");
  const owe = byPerson("borrowed");
  return {
    owedToMe: owedBy.reduce((s, p) => s + p.amount, 0),
    iOwe: owe.reduce((s, p) => s + p.amount, 0),
    owedBy: owedBy.slice(0, 3),
    owe: owe.slice(0, 3),
  };
}

// ---------- personalisation: income, goals, life stage ----------

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * Months left to save for a deadline = the paydays strictly after today and on or before the deadline
 * (the 1st of each month when the payday is unknown; a payday past the month's end means its last day).
 * At least 1, so a goal due this month (or overdue) asks for everything that's left, now.
 */
export function monthsLeft(day: string, deadline: string, payday: number | null): number {
  const pd = payday ?? 1;
  let count = 0;
  let [y, m] = day.split("-").map(Number);
  for (let i = 0; i < 600; i++) {
    const date = `${y}-${pad2(m)}-${pad2(Math.min(pd, daysInMonth(`${y}-${pad2(m)}-01`)))}`;
    if (date > deadline) break;
    if (date > day) count++;
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return Math.max(1, count);
}

/**
 * One plan per goal: active goals by deadline, then goals with no deadline, then completed ones.
 *   remaining = max(0, target − saved)
 *   perMonth  = ceil(remaining ÷ monthsLeft)                     (needs a deadline)
 *   pace, when the income is known:
 *     available = income − projected month-end spend             (what's left over each month at this pace)
 *     shared out in deadline order: pace = min(available not yet given to an earlier goal, perMonth)
 *   pace, without an income:
 *     pace = saved ÷ max(1, months since the goal was created)   (what you've actually been putting in)
 *     a goal under 30 days old with nothing saved yet is "unknown", not "behind"
 *   status = done (remaining 0) | on-track (pace ≥ perMonth) | behind (shortBy = perMonth − pace) | no-deadline
 */
export function planGoals(goals: InsightGoal[], day: string, profile: Profile, projectedMonthEnd: number): GoalPlan[] {
  const income = profile.monthlyIncome;
  let pool = income !== null && income > 0 ? Math.max(0, income - projectedMonthEnd) : null;
  const order = [...goals].sort((a, b) => {
    const ad = a.saved >= a.target;
    const bd = b.saved >= b.target;
    if (ad !== bd) return ad ? 1 : -1;
    if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
    if (a.deadline || b.deadline) return a.deadline ? -1 : 1;
    return a.createdAt.localeCompare(b.createdAt);
  });
  return order.map((g): GoalPlan => {
    const remaining = round(Math.max(0, g.target - g.saved));
    const base = {
      id: g.id,
      name: g.name,
      target: round(g.target),
      saved: round(g.saved),
      remaining,
      percent: g.target > 0 ? Math.min(100, Math.floor((g.saved / g.target) * 100)) : 0,
      deadline: g.deadline,
    };
    if (remaining === 0) return { ...base, monthsLeft: null, perMonth: 0, pace: null, status: "done", shortBy: 0 };
    if (!g.deadline) return { ...base, monthsLeft: null, perMonth: null, pace: null, status: "no-deadline", shortBy: 0 };
    const months = monthsLeft(day, g.deadline, profile.payday);
    const perMonth = Math.ceil(remaining / months);
    let pace: number;
    if (pool !== null) {
      pace = Math.min(pool, perMonth);
      pool -= pace;
    } else {
      const age = daysBetween(g.createdAt.slice(0, 10), day);
      if (g.saved <= 0 && age < 30) return { ...base, monthsLeft: months, perMonth, pace: null, status: "unknown", shortBy: 0 };
      pace = g.saved / Math.max(1, age / 30.44);
    }
    pace = round(pace);
    const behind = pace < perMonth;
    return { ...base, monthsLeft: months, perMonth, pace, status: behind ? "behind" : "on-track", shortBy: behind ? perMonth - pace : 0 };
  });
}

/**
 *   savingsRate          = (income − month spend) ÷ income, where month spend = the projected month-end spend
 *                          (month-to-date alone would show a 95% savings rate on the 2nd of the month)
 *   incomeLeft           = income − projected month-end spend
 *   goalsPerMonth        = Σ perMonth over goals that have a deadline and aren't done
 *   suggestedWeeklyLimit = (income − goalsPerMonth) × 12 ÷ 52, rounded down to ₹50 (a month is 52/12 weeks)
 */
export function profileInsights(profile: Profile, plans: GoalPlan[], projectedMonthEnd: number): ProfileInsights {
  const income = profile.monthlyIncome && profile.monthlyIncome > 0 ? profile.monthlyIncome : null;
  const goalsPerMonth = plans.reduce((s, p) => s + (p.status !== "done" && p.perMonth ? p.perMonth : 0), 0);
  return {
    ...profile,
    savingsRate: income ? Math.round(((income - projectedMonthEnd) / income) * 100) / 100 : null,
    incomeLeft: income ? round(income - projectedMonthEnd) : null,
    goalsPerMonth,
    suggestedWeeklyLimit: income ? Math.floor((Math.max(0, income - goalsPerMonth) * 12) / 52 / 50) * 50 : null,
  };
}

const RENT_RE = /\b(rent|kiraya|kiraaya|pg|hostel|room rent|flat rent)\b/i;
const EMI_RE = /\b(emi|emis|credit card bill|cc bill|installment|instalment)\b/i;
const pctOf = (part: number, whole: number) => Math.round((part / whole) * 100);

export function ordinal(n: number): string {
  const t = n % 100;
  const suffix = t >= 11 && t <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}

/**
 * Up to 3 tips for the life stage, built from the user's own numbers where they exist:
 *   student      → app fees (the fees lever) and impulse buys (the impulse lever); with an allowance,
 *                  its weekly equivalent = income × 12 ÷ 52
 *   fresher      → rent share = rent-like entries in the last 30 days ÷ income (aim under 30%), and a SIP of
 *                  10% of income rounded to ₹100 (at least ₹500) set for payday
 *   professional → EMI share = EMI-like entries in the last 30 days ÷ income (aim under 40%), and goal pacing
 * No life stage → no tips (the savings levers still apply to everyone).
 */
export function lifeStageTips(data: InsightData, levers: SavingsLever[], plans: GoalPlan[]): Bilingual[] {
  const profile = data.profile ?? NO_PROFILE;
  const income = profile.monthlyIncome && profile.monthlyIncome > 0 ? profile.monthlyIncome : null;
  const last30 = inRange(data.rows, addDays(data.today, -29), data.today);
  const onPayday = profile.payday
    ? { english: `on the ${ordinal(profile.payday)}`, hinglish: `${profile.payday} tarikh ko` }
    : { english: "on payday", hinglish: "salary aate hi" };
  const tips: Bilingual[] = [];
  const lever = (kind: SavingsLever["kind"]) => levers.find((l) => l.kind === kind);

  if (profile.lifeStage === "student") {
    const fees = lever("fees");
    tips.push(
      fees
        ? { english: `App fees cost you about ${formatINR(fees.monthly)} a month. Order direct or pick up.`, hinglish: `App fees mein lagbhag ${formatINR(fees.monthly)} mahina ja raha hai. Seedha order karo ya pickup lo.` }
        : { english: "Check delivery and platform fees before you order. They add up fast.", hinglish: "Order se pehle delivery aur platform fees dekho, jaldi jud jaati hain." },
    );
    const imp = lever("impulse");
    tips.push(
      imp
        ? { english: `Impulse buys came to ${formatINR(imp.basis)} in 30 days. Wait a day before any Want.`, hinglish: `30 din mein ${formatINR(imp.basis)} "mann kiya" mein gaye. Kisi bhi Want se pehle ek din ruko.` }
        : { english: "Before a Want, wait a day. Impulse buys are the easiest cut.", hinglish: "Want se pehle ek din ruko. Impulse kharcha sabse aasaan cut hai." },
    );
    if (income) {
      const weekly = Math.floor((income * 12) / 52 / 50) * 50;
      tips.push({
        english: `Your ${formatINR(income)} a month is about ${formatINR(weekly)} a week. Keep your weekly limit under that.`,
        hinglish: `${formatINR(income)} mahina matlab lagbhag ${formatINR(weekly)} hafta. Weekly limit isse kam rakho.`,
      });
    }
  } else if (profile.lifeStage === "fresher") {
    const rent = sum(last30.filter((r) => RENT_RE.test(r.description)));
    if (rent > 0 && income) {
      const p = pctOf(rent, income);
      tips.push(
        p > 30
          ? { english: `Rent is ${formatINR(rent)}, ${p}% of your income. Under 30% is comfortable, and a shared flat helps.`, hinglish: `Rent ${formatINR(rent)} hai, income ka ${p}%. 30% se kam theek hai, flat share karke bachao.` }
          : { english: `Rent is ${formatINR(rent)}, ${p}% of your income. That's within the 30% rule.`, hinglish: `Rent ${formatINR(rent)} hai, income ka ${p}%. 30% ke andar hai, badhiya.` },
      );
    } else {
      tips.push(
        income
          ? { english: `Keep rent under 30% of income, ${formatINR(Math.round(income * 0.3))} for you. Sharing a flat helps.`, hinglish: `Rent income ke 30% se kam rakho, aapke liye ${formatINR(Math.round(income * 0.3))}. Flat share karna madad karta hai.` }
          : { english: "Keep rent under 30% of your income. Sharing a flat helps.", hinglish: "Rent income ke 30% se kam rakho. Flat share karna madad karta hai." },
      );
    }
    const sip = income ? Math.max(500, Math.round((income * 0.1) / 100) * 100) : 500;
    tips.push({
      english: `Start a SIP of ${formatINR(sip)} a month${income ? " (10% of income)" : ""}, set to go out ${onPayday.english}.`,
      hinglish: `${formatINR(sip)} mahine ki SIP shuru karo${income ? " (income ka 10%)" : ""}, ${onPayday.hinglish} auto-debit.`,
    });
  } else if (profile.lifeStage === "professional") {
    const emi = sum(last30.filter((r) => EMI_RE.test(r.description)));
    if (emi > 0 && income) {
      const p = pctOf(emi, income);
      tips.push(
        p > 40
          ? { english: `EMIs are ${formatINR(emi)} a month, ${p}% of income. Above 40% is risky: skip new loans and prepay the costliest.`, hinglish: `EMI ${formatINR(emi)} mahina, income ka ${p}%. 40% se upar risky hai: naya loan mat lo, mehenga wala pehle chukao.` }
          : { english: `EMIs are ${formatINR(emi)} a month, ${p}% of income. Under 40% is healthy.`, hinglish: `EMI ${formatINR(emi)} mahina, income ka ${p}%. 40% se kam theek hai.` },
      );
    } else {
      tips.push(
        income
          ? { english: `Keep all EMIs under 40% of income, ${formatINR(Math.round(income * 0.4))} a month for you.`, hinglish: `Saari EMIs income ke 40% se kam rakho, aapke liye ${formatINR(Math.round(income * 0.4))} mahina.` }
          : { english: "Keep all EMIs under 40% of your income.", hinglish: "Saari EMIs income ke 40% se kam rakho." },
      );
    }
    const behind = plans.find((p) => p.status === "behind");
    const active = plans.filter((p) => p.perMonth && p.status !== "done");
    if (behind) {
      tips.push({
        english: `${behind.name} is short by ${formatINR(behind.shortBy)} a month. Automate ${formatINR(behind.perMonth!)} ${onPayday.english}.`,
        hinglish: `${behind.name} ke liye ${formatINR(behind.shortBy)} mahina kam pad raha hai. ${onPayday.hinglish} ${formatINR(behind.perMonth!)} auto-transfer karo.`,
      });
    } else if (active.length) {
      const total = active.reduce((s, p) => s + p.perMonth!, 0);
      tips.push({
        english: `Your goals are on pace. Automate ${formatINR(total)} a month ${onPayday.english} to keep it that way.`,
        hinglish: `Goals sahi chal rahe hain. ${onPayday.hinglish} ${formatINR(total)} auto-transfer karo.`,
      });
    } else {
      tips.push({
        english: "Give your savings a target. Say “Save 100000 for an emergency fund by December”.",
        hinglish: "Bachat ko target do. Boliye “Emergency fund ke liye December tak 100000 bachana hai”.",
      });
    }
  }
  return tips.slice(0, 3);
}

export function buildInsights(data: InsightData): Insights {
  const { today: day, rows } = data;
  const month = inRange(rows, monthStart(day), day);
  const byType: Record<SpendType, number> = { Need: 0, Want: 0, Saving: 0 };
  const byCat = new Map<Category, number>();
  for (const r of month) {
    byType[r.type] += r.amount;
    byCat.set(r.category, (byCat.get(r.category) ?? 0) + r.amount);
  }
  const repeats = smallRepeats(month);
  const fc = forecast(data);
  const levers = savingsLevers(data);
  const profile = data.profile ?? NO_PROFILE;
  const goals = planGoals(data.goals ?? [], day, profile, fc.projectedMonthEnd);
  return {
    today: day,
    forecast: fc,
    where: {
      byCategory: CATEGORIES.filter((c) => byCat.has(c))
        .map((category) => ({ category, amount: round(byCat.get(category)!) }))
        .sort((a, b) => b.amount - a.amount),
      byType: { Need: round(byType.Need), Want: round(byType.Want), Saving: round(byType.Saving) },
      topItems: groupItems(month).slice(0, 5),
      smallRepeats: {
        count: repeats.reduce((s, g) => s + g.count, 0),
        total: repeats.reduce((s, g) => s + g.total, 0),
        items: repeats.slice(0, 5),
      },
    },
    levers,
    loans: loanSummary(data.loans),
    profile: profileInsights(profile, goals, fc.projectedMonthEnd),
    goals,
    tips: lifeStageTips(data, levers, goals),
  };
}

/** Everything the insights (and the assistant's context) are built from: one expense query, one loan query. */
export async function loadInsightData(day = today()): Promise<InsightData> {
  const [settings, rows, loans, goals] = await Promise.all([
    getSettings(),
    ExpenseModel.find(
      { date: { $gte: addDays(day, -(HISTORY_DAYS - 1)), $lte: day } },
      { _id: 0, date: 1, description: 1, amount: 1, category: 1, type: 1, planned: 1, fee: 1 },
    ).lean(),
    LoanModel.find({ settled: false }, { _id: 0, person: 1, amount: 1, direction: 1 }).lean(),
    GoalModel.find().sort({ createdAt: 1 }).lean(),
  ]);
  return {
    today: day,
    weeklyLimit: settings.weeklyLimit,
    rows: rows as unknown as InsightRow[],
    loans: loans as unknown as InsightLoan[],
    profile: { lifeStage: settings.lifeStage, monthlyIncome: settings.monthlyIncome, payday: settings.payday },
    goals: goals.map((g) => ({
      id: String(g._id),
      name: g.name,
      target: g.target,
      saved: g.saved ?? 0,
      deadline: g.deadline ?? null,
      createdAt: todayIn(config.timezone, new Date(g.createdAt as unknown as string)),
    })),
  };
}

export async function computeInsights(day = today()): Promise<Insights> {
  return buildInsights(await loadInsightData(day));
}
