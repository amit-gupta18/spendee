import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Category, Profile } from "../../shared/index";
import { CATEGORY_TYPE } from "../../shared/index";
import { detectAsk, goalsAnswer, ruleAnswer } from "../src/parser/ask";
import { parseRules } from "../src/parser/index";
import { addDays } from "../src/parser/dates";
import { addMonths, detectPersonal, goalKey, parseDeadline } from "../src/parser/personal";
import { routeUtterance } from "../src/parser/route";
import { buildInsights, lifeStageTips, monthsLeft, planGoals, profileInsights, savingsLevers, type InsightData, type InsightGoal, type InsightRow } from "../src/services/insights";

// Pure functions only: no database, no OpenAI.
const today = "2026-11-30"; // a Monday

describe("goal and profile voice commands", () => {
  const cases: [string, unknown][] = [
    // new goals
    ["Save 50000 for a Goa trip by June", { type: "goal-new", name: "Goa Trip", target: 50000, deadline: "2027-06-30" }],
    ["Goa trip ke liye June tak 50000 bachana hai", { type: "goal-new", name: "Goa Trip", target: 50000, deadline: "2027-06-30" }],
    ["I want to save 60k for a laptop in 6 months", { type: "goal-new", name: "Laptop", target: 60000, deadline: "2027-05-30" }],
    ["save one lakh for an emergency fund by december 2027", { type: "goal-new", name: "Emergency", target: 100000, deadline: "2027-12-31" }],
    ["new goal bike 80000 by march", { type: "goal-new", name: "Bike", target: 80000, deadline: "2027-03-31" }],
    ["Save 20000 for a phone", { type: "goal-new", name: "Phone", target: 20000, deadline: null }],
    ["50000 bachana hai goa trip ke liye june tak", { type: "goal-new", name: "Goa Trip", target: 50000, deadline: "2027-06-30" }],
    ["Bike ke liye 6 mahine mein 30000 jodna hai", { type: "goal-new", name: "Bike", target: 30000, deadline: "2027-05-30" }],
    // adding to a goal
    ["Put 2000 in Goa trip", { type: "goal-add", name: "Goa Trip", amount: 2000 }],
    ["Add 1500 to my laptop goal", { type: "goal-add", name: "Laptop", amount: 1500 }],
    ["Goa trip mein 2000 daalo", { type: "goal-add", name: "Goa Trip", amount: 2000 }],
    ["goa trip goal mein 500 add karo", { type: "goal-add", name: "Goa Trip", amount: 500 }],
    // profile
    ["My salary is 40000", { type: "profile", patch: { monthlyIncome: 40000 } }],
    ["my salary is 40k", { type: "profile", patch: { monthlyIncome: 40000 } }],
    ["Meri salary 40000 hai", { type: "profile", patch: { monthlyIncome: 40000 } }],
    ["I get 8000 pocket money a month", { type: "profile", patch: { monthlyIncome: 8000 } }],
    ["mujhe har mahine 5000 pocket money milti hai", { type: "profile", patch: { monthlyIncome: 5000 } }],
    ["I earn 55000 per month", { type: "profile", patch: { monthlyIncome: 55000 } }],
    ["I'm a student", { type: "profile", patch: { lifeStage: "student" } }],
    ["main student hoon", { type: "profile", patch: { lifeStage: "student" } }],
    ["I am a fresher", { type: "profile", patch: { lifeStage: "fresher" } }],
    ["I just started my first job", { type: "profile", patch: { lifeStage: "fresher" } }],
    ["I'm a working professional", { type: "profile", patch: { lifeStage: "professional" } }],
    ["My payday is the 1st", { type: "profile", patch: { payday: 1 } }],
    ["salary 5 tarikh ko aati hai", { type: "profile", patch: { payday: 5 } }],
  ];
  for (const [text, want] of cases) {
    it(`"${text}"`, () => {
      assert.deepEqual(detectPersonal(text, today), want);
      assert.equal(routeUtterance(text, today).kind, "personal");
    });
  }

  const ordinary = [
    "momos 200",
    "Momos 200 UPI",
    "salary se 500 ka recharge",
    "SIP 500 bachat ke liye",
    "Rahul ke liye gift 500",
    "chai 20 cash",
    "Kal Swiggy pe 249 diye",
    "Rahul ko 500 udhaar diye",
    "student id card 100",
    "rent 8000",
    "petrol 500",
    "Swiggy 249, delivery fee 30, platform fee 10",
  ];
  for (const text of ordinary) {
    it(`"${text}" stays an ordinary entry`, () => {
      assert.equal(detectPersonal(text, today), null);
      assert.equal(routeUtterance(text, today).kind, "entries");
      assert.ok(parseRules(text, { today, lastMode: null, avgAmount: 150 }).every((i) => i.amount !== null));
    });
  }

  it('"salary se 500 ka recharge" is a ₹500 entry, not an income of 500', () => {
    const items = parseRules("salary se 500 ka recharge", { today, lastMode: null, avgAmount: 150 });
    assert.deepEqual(items.map((i) => i.amount), [500]);
  });

  it('"Petrol mein 500 daalo" looks like a goal add but falls through when no goal matches (route = personal, entry parses)', () => {
    assert.deepEqual(detectPersonal("petrol mein 500 daalo", today), { type: "goal-add", name: "Petrol", amount: 500 });
    assert.deepEqual(parseRules("petrol mein 500 daalo", { today, lastMode: null, avgAmount: 150 }).map((i) => [i.description, i.amount]), [["Petrol", 500]]);
  });

  for (const q of ["How are my goals?", "goals ka kya haal hai", "Am I on track?", "mere goals kaise chal rahe hain"]) {
    it(`"${q}" asks for goal progress`, () => {
      assert.equal(detectAsk(q), "goals");
      assert.deepEqual(routeUtterance(q, today), { kind: "ask", ask: "goals" });
    });
  }

  it("goal names match loosely", () => {
    assert.equal(goalKey("my Goa trip goal"), "goa trip");
    assert.equal(goalKey("Goa Trip"), "goa trip");
  });
});

describe("deadlines", () => {
  it("a month name is the end of its next occurrence", () => {
    assert.equal(parseDeadline("june", today), "2027-06-30");
    assert.equal(parseDeadline("december", today), "2026-12-31");
    assert.equal(parseDeadline("november", today), "2026-11-30"); // this month
    assert.equal(parseDeadline("feb 2028", today), "2028-02-29");
  });
  it("relative deadlines", () => {
    assert.equal(parseDeadline("6 months", today), "2027-05-30");
    assert.equal(parseDeadline("next month", today), "2026-12-31");
    assert.equal(parseDeadline("year end", today), "2026-12-31");
    assert.equal(parseDeadline("someday", today), null);
  });
  it("addMonths clamps to the month's end", () => assert.equal(addMonths("2027-01-31", 1), "2027-02-28"));
});

// ---------- maths ----------

const row = (date: string, description: string, amount: number, category: Category = "Lifestyle Enjoyment", extra: Partial<InsightRow> = {}): InsightRow => ({
  date, description, amount, category, type: CATEGORY_TYPE[category], planned: null, ...extra,
});
const daily = (from: string, to: string, amount: number, description = "Chai") => {
  const out: InsightRow[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(row(d, description, amount));
  return out;
};
const profile = (p: Partial<Profile> = {}): Profile => ({ lifeStage: null, monthlyIncome: null, payday: null, ...p });
const goal = (g: Partial<InsightGoal> & { name: string; target: number }): InsightGoal => ({ id: g.name, saved: 0, deadline: null, createdAt: "2026-11-01", ...g });

describe("months left to a deadline", () => {
  it("counts paydays (the 1st by default) after today, up to the deadline", () => {
    assert.equal(monthsLeft("2026-11-30", "2027-06-30", null), 7); // Dec 1 … Jun 1
    assert.equal(monthsLeft("2026-11-20", "2027-06-30", 25), 8); // Nov 25 … Jun 25
  });
  it("is at least 1 for a deadline this month or already past", () => {
    assert.equal(monthsLeft("2026-11-30", "2026-11-30", null), 1);
    assert.equal(monthsLeft("2026-11-30", "2026-01-01", null), 1);
  });
  it("a payday of 31 means the month's last day", () => assert.equal(monthsLeft("2027-01-31", "2027-04-30", 31), 3)); // Feb 28, Mar 31, Apr 30
});

describe("goal plans", () => {
  it("required ₹/month = remaining ÷ months left; with an income, pace = income − projected spend", () => {
    // ₹40,000 income, ₹1,000/day spend → ₹30,000 projected for November → ₹10,000/month available.
    const [g] = planGoals([goal({ name: "Goa Trip", target: 50000, saved: 8000, deadline: "2027-06-30" })], today, profile({ monthlyIncome: 40000 }), 30000);
    assert.equal(g.remaining, 42000);
    assert.equal(g.monthsLeft, 7);
    assert.equal(g.perMonth, 6000); // 42000 / 7
    assert.equal(g.pace, 6000);
    assert.equal(g.status, "on-track");
    assert.equal(g.percent, 16);
  });

  it("goals share the surplus in deadline order; the later one is short", () => {
    const plans = planGoals(
      [goal({ name: "Laptop", target: 60000, deadline: "2027-05-31" }), goal({ name: "Goa Trip", target: 14000, deadline: "2027-01-31" })],
      today,
      profile({ monthlyIncome: 30000 }),
      20000, // ₹10,000 available a month
    );
    assert.deepEqual(plans.map((p) => p.name), ["Goa Trip", "Laptop"]);
    assert.deepEqual([plans[0].perMonth, plans[0].pace, plans[0].status], [7000, 7000, "on-track"]); // 14000 / 2 (Dec 1, Jan 1)
    assert.deepEqual([plans[1].perMonth, plans[1].pace, plans[1].status, plans[1].shortBy], [10000, 3000, "behind", 7000]); // 60000 / 6
  });

  it("without an income, pace = saved ÷ months since the goal started", () => {
    const [g] = planGoals([goal({ name: "Bike", target: 30000, saved: 6000, deadline: "2027-05-31", createdAt: "2026-08-30" })], today, profile(), 0);
    // 92 days ≈ 3.02 months → ₹1,985/month, needs 24000 / 6 = ₹4,000
    assert.equal(g.perMonth, 4000);
    assert.equal(g.pace, 1985);
    assert.equal(g.status, "behind");
    assert.equal(g.shortBy, 2015);
  });

  it("a brand-new goal with nothing saved and no income is unknown, not behind", () => {
    const [g] = planGoals([goal({ name: "Phone", target: 20000, deadline: "2027-03-31", createdAt: today })], today, profile(), 0);
    assert.equal(g.status, "unknown");
  });

  it("done and no-deadline goals", () => {
    const plans = planGoals([goal({ name: "Done", target: 1000, saved: 1200 }), goal({ name: "Someday", target: 5000 })], today, profile(), 0);
    assert.deepEqual(plans.map((p) => [p.name, p.status, p.percent]), [["Someday", "no-deadline", 0], ["Done", "done", 100]]);
  });
});

describe("profile insights", () => {
  it("savings rate, income left and a weekly limit that leaves room for goals", () => {
    const plans = planGoals([goal({ name: "Goa Trip", target: 42000, deadline: "2027-06-30" })], today, profile({ monthlyIncome: 40000 }), 30000);
    const p = profileInsights(profile({ monthlyIncome: 40000 }), plans, 30000);
    assert.equal(p.savingsRate, 0.25); // (40000 − 30000) / 40000
    assert.equal(p.incomeLeft, 10000);
    assert.equal(p.goalsPerMonth, 6000);
    assert.equal(p.suggestedWeeklyLimit, 7800); // (40000 − 6000) × 12 / 52 = 7846 → 7800
  });

  it("is all null without an income", () => {
    const p = profileInsights(profile(), [], 30000);
    assert.deepEqual([p.savingsRate, p.incomeLeft, p.suggestedWeeklyLimit], [null, null, null]);
  });

  it("buildInsights wires the profile, goals and forecast together", () => {
    const d: InsightData = {
      today: "2026-11-15",
      weeklyLimit: 2500,
      rows: daily("2026-11-01", "2026-11-15", 1000),
      loans: [],
      profile: profile({ monthlyIncome: 40000, lifeStage: "fresher" }),
      goals: [goal({ name: "Goa Trip", target: 50000, saved: 8000, deadline: "2027-06-30" })],
    };
    const ins = buildInsights(d);
    assert.equal(ins.forecast.projectedMonthEnd, 30000);
    assert.equal(ins.profile.savingsRate, 0.25);
    assert.equal(ins.goals[0].perMonth, 6000); // Dec 1 … Jun 1 = 7 months
    assert.equal(ins.tips.length, 2);
    assert.ok(ins.tips[1].english.includes("SIP of ₹4,000"), ins.tips[1].english); // 10% of income
  });
});

describe("life-stage tips", () => {
  const base = (p: Partial<Profile>, rows: InsightRow[] = []): InsightData => ({ today, weeklyLimit: 0, rows, loans: [], profile: profile(p) });
  const tips = (d: InsightData, plans = planGoals([], today, d.profile!, 0)) => lifeStageTips(d, savingsLevers(d), plans);

  it("students get fees and impulse, from their own numbers", () => {
    const d = base({ lifeStage: "student" }, [
      row("2026-11-20", "Swiggy delivery fee", 40, "Lifestyle Enjoyment", { fee: { kind: "delivery", app: "Swiggy" } }),
      row("2026-11-21", "Pizza", 400, "Lifestyle Enjoyment", { planned: false }),
    ]);
    const t = tips(d).map((x) => x.english);
    assert.ok(/App fees cost you about ₹40/.test(t[0]), t[0]);
    assert.ok(/Impulse buys came to ₹400/.test(t[1]), t[1]);
  });

  it("freshers get rent share and a SIP", () => {
    const t = tips(base({ lifeStage: "fresher", monthlyIncome: 30000 }, [row("2026-11-05", "Rent", 12000, "Life Infrastructure")])).map((x) => x.english);
    assert.ok(t[0].includes("40% of your income"), t[0]);
    assert.ok(t[1].includes("SIP of ₹3,000"), t[1]);
  });

  it("professionals get EMIs and goal pacing", () => {
    const d = base({ lifeStage: "professional", monthlyIncome: 60000, payday: 1 }, [row("2026-11-05", "Car EMI", 30000, "Life Infrastructure")]);
    const plans = planGoals([goal({ name: "Goa Trip", target: 70000, deadline: "2027-06-30" })], today, d.profile!, 55000);
    const t = lifeStageTips(d, [], plans).map((x) => x.english);
    assert.ok(t[0].includes("50% of income") && t[0].includes("risky"), t[0]);
    assert.ok(t[1].includes("Goa Trip is short by ₹5,000 a month") && t[1].includes("on the 1st"), t[1]);
  });

  it("no life stage, no tips", () => assert.deepEqual(tips(base({})), []));
});

describe("goal answers", () => {
  const ins = buildInsights({
    today,
    weeklyLimit: 2500,
    rows: daily("2026-11-01", "2026-11-30", 1000),
    loans: [],
    profile: profile({ monthlyIncome: 40000 }),
    goals: [goal({ name: "Goa Trip", target: 50000, saved: 8000, deadline: "2027-06-30" })],
  });

  it("speaks progress, the ₹/month needed and the status in words, in both languages", () => {
    const en = goalsAnswer(ins, "english").reply;
    const hi = goalsAnswer(ins, "hinglish").reply;
    assert.equal(en, "Goa Trip: ₹8,000 of ₹50,000, needs ₹6,000 a month to make June 2027; you're on track.");
    assert.ok(hi.includes("June 2027 tak ₹6,000 mahina chahiye") && hi.includes("sahi raaste par"), hi);
  });

  it("with no goals it explains how to add one", () => {
    const empty = buildInsights({ today, weeklyLimit: 0, rows: [], loans: [] });
    assert.ok(goalsAnswer(empty, "english").reply.includes("Save 50000 for a Goa trip by June"));
  });

  it("the forecast answer compares with income", () => {
    const r = ruleAnswer("forecast", ins, "english").reply;
    assert.ok(r.includes("That's 75% of your income, leaving ₹10,000."), r);
  });

  it("the savings answer includes the savings rate and a weekly limit", () => {
    const r = ruleAnswer("save", ins, "english").reply;
    assert.ok(r.includes("saving 25% of your income"), r);
    assert.ok(r.includes("A weekly limit of ₹7,800"), r);
  });
});
