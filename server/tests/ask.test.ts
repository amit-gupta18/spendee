import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Category } from "../../shared/index";
import { CATEGORY_TYPE, EXAMPLE_PHRASES } from "../../shared/index";
import { detectAction } from "../src/parser/actions";
import { detectAsk, ruleAnswer } from "../src/parser/ask";
import { parseRules } from "../src/parser/index";
import { addDays } from "../src/parser/dates";
import { detectQuery } from "../src/parser/query";
import { routeUtterance } from "../src/parser/route";
import { askContext, dataFingerprint } from "../src/services/assistant";
import { buildInsights, daysInMonth, forecast, savingsLevers, type InsightData, type InsightRow } from "../src/services/insights";

// Pure functions only: no database, no OpenAI.

const row = (date: string, description: string, amount: number, category: Category = "Lifestyle Enjoyment", extra: Partial<InsightRow> = {}): InsightRow => ({
  date, description, amount, category, type: CATEGORY_TYPE[category], planned: null, ...extra,
});
/** One row per day from `from` to `to` inclusive. */
const daily = (from: string, to: string, amount: number, description = "Chai", category: Category = "Lifestyle Enjoyment") => {
  const out: InsightRow[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(row(d, description, amount, category));
  return out;
};
const data = (today: string, rows: InsightRow[], weeklyLimit = 0, loans: InsightData["loans"] = []): InsightData => ({ today, rows, weeklyLimit, loans });

describe("Ask Munshi routing", () => {
  const cases: [string, string][] = [
    ["Paise kahan gaye?", "where"],
    ["Main kahan bacha sakta hoon?", "save"],
    ["Month end tak kitna jayega?", "forecast"],
    ["Mahine ke end tak kitna jayega", "forecast"],
    ["Last month se zyada kharch ho raha hai kya?", "compare"],
    ["pichle mahine se compare karo", "compare"],
    ["itna zyada kyun ho raha hai", "compare"],
    ["Where did my money go?", "where"],
    ["Where can I save?", "save"],
    ["How much by month end?", "forecast"],
    ["koi salah do", "save"],
    ["saving tips do", "save"],
    ["bachat kaise badhaun", "save"],
    ["predict karo", "forecast"],
    ["kya main limit cross karunga", "forecast"],
    ["Am I spending more than last month?", "compare"],
    ["Pichle mahine se zyada kharch ho raha hai kya?", "compare"],
  ];
  for (const [text, kind] of cases) it(`"${text}" → ${kind}`, () => assert.equal(detectAsk(text), kind));

  const notAsk = [
    "momos 200",
    "Momos 200 UPI",
    "Chai 20, samosa 30, auto 80, sab cash",
    "Rahul ko 500 udhaar diye",
    "Kal Swiggy pe 249 diye",
    "SIP 500 bachat ke liye",
    "save",
    "is hafte kitna gaya",
    "kitna bacha hai",
    "bachat pe kitna gaya",
    "Swiggy pe kitna udaya is mahine?",
    "pichle mahine kitna gaya",
  ];
  for (const text of notAsk) it(`"${text}" stays out of the assistant`, () => assert.equal(detectAsk(text), null));

  it("plain totals still reach detectQuery", () => {
    assert.equal(detectQuery("Swiggy pe kitna udaya is mahine?", "2026-11-30")!.item, "swiggy");
    assert.ok(detectQuery("bachat pe kitna gaya", "2026-11-30"));
  });
});

describe("forecast maths", () => {
  it("days in month", () => {
    assert.equal(daysInMonth("2026-11-15"), 30);
    assert.equal(daysInMonth("2028-02-10"), 29);
  });

  it("steady pace: ₹100/day for 15 days → ₹3,000", () => {
    const f = forecast(data("2026-11-15", daily("2026-11-01", "2026-11-15", 100)));
    assert.equal(f.monthToDate, 1500);
    assert.equal(f.daysElapsed, 15);
    assert.equal(f.dailyPace, 100);
    assert.equal(f.simpleProjection, 3000);
    assert.equal(f.projectedMonthEnd, 3000);
  });

  it("blends month pace with the last 7 days", () => {
    // 8 days at ₹100 then 7 days at ₹200: MTD 2200, month pace 146.67, recent 200, blend 173.33
    const rows = [...daily("2026-11-01", "2026-11-08", 100), ...daily("2026-11-09", "2026-11-15", 200)];
    const f = forecast(data("2026-11-15", rows));
    assert.equal(f.monthToDate, 2200);
    assert.equal(f.recentDailyPace, 200);
    assert.equal(f.simpleProjection, 4400); // 2200 + 15 × 146.67
    assert.equal(f.projectedMonthEnd, 4800); // 2200 + 15 × 173.33
  });

  it("no blend without a full week of history", () => {
    const f = forecast(data("2026-11-15", daily("2026-11-13", "2026-11-15", 300)));
    assert.equal(f.projectedMonthEnd, f.simpleProjection); // 900 + 15 × 60
    assert.equal(f.projectedMonthEnd, 1800);
  });

  it("a one-off (rent) is counted once, not extrapolated", () => {
    const rows = [row("2026-11-01", "Rent", 8000, "Life Infrastructure"), ...daily("2026-11-01", "2026-11-15", 100)];
    const f = forecast(data("2026-11-15", rows));
    assert.equal(f.oneOffs, 8000);
    assert.equal(f.monthToDate, 9500);
    assert.equal(f.projectedMonthEnd, 11000);
  });

  it("last month total and same-day comparison", () => {
    const rows = [...daily("2026-10-01", "2026-10-11", 50), row("2026-10-20", "Shoes", 1000), ...daily("2026-11-01", "2026-11-11", 80)];
    const f = forecast(data("2026-11-11", rows));
    assert.equal(f.lastMonthTotal, 1550);
    assert.equal(f.lastMonthToDate, 550);
  });

  it("week: will cross the limit, and on which day", () => {
    // Wed 11 Nov; ₹200/day since 1 Nov; week so far 600, 4 days left → 1400 > 1000; crosses on Fri 13th
    const f = forecast(data("2026-11-11", daily("2026-11-01", "2026-11-11", 200), 1000));
    assert.equal(f.week.spent, 600);
    assert.equal(f.week.projected, 1400);
    assert.equal(f.week.willCross, true);
    assert.equal(f.week.crossedAlready, false);
    assert.equal(f.week.crossDate, "2026-11-13");
  });

  it("week: already crossed, with the day it happened", () => {
    const f = forecast(data("2026-11-11", daily("2026-11-01", "2026-11-11", 200), 500));
    assert.equal(f.week.crossedAlready, true);
    assert.equal(f.week.crossDate, "2026-11-11");
  });

  it("week: stays inside the limit", () => {
    const f = forecast(data("2026-11-11", daily("2026-11-01", "2026-11-11", 50), 2500));
    assert.equal(f.week.willCross, false);
    assert.equal(f.week.crossDate, null);
  });
});

describe("savings levers", () => {
  const today = "2026-11-30";
  const fee = (date: string, app: string, amount: number) => row(date, `${app} delivery fee`, amount, "Lifestyle Enjoyment", { fee: { kind: "delivery", app } });
  const rows: InsightRow[] = [
    row("2026-10-10", "Movie", 500), // last month's Lifestyle Enjoyment: ₹500
    ...daily("2026-11-17", "2026-11-30", 20, "Chai"), // 14 chai = ₹280
    row("2026-11-20", "Shoes", 300, "Lifestyle Enjoyment", { planned: false }),
    row("2026-11-25", "Hoodie", 300, "Lifestyle Enjoyment", { planned: false }),
    fee("2026-11-21", "Swiggy", 40), fee("2026-11-24", "Swiggy", 40), fee("2026-11-27", "Zomato", 40),
    row("2026-11-05", "Rent", 6000, "Life Infrastructure"),
  ];

  it("each lever's estimate, sorted by ₹", () => {
    const levers = savingsLevers(data(today, rows));
    assert.deepEqual(levers.map((l) => [l.kind, l.monthly]), [
      ["lifestyle", 380], // (280 + 600) − 500
      ["impulse", 300], // 50% of 600
      ["fees", 120], // 100% of fees
      ["repeat", 80], // 30% of ₹280, rounded to ₹10
    ]);
    assert.match(levers.find((l) => l.kind === "repeat")!.title.english, /14× Chai/);
  });

  it("drops ₹0 levers and skips the lifestyle lever with no last month", () => {
    const levers = savingsLevers(data(today, daily("2026-11-20", "2026-11-30", 20, "Chai")));
    assert.deepEqual(levers.map((l) => l.kind), ["repeat"]);
  });

  it("where it went: top items and repeated small spends", () => {
    const ins = buildInsights(data(today, rows, 2500, [
      { person: "Ankit", amount: 200, direction: "lent" },
      { person: "Ankit", amount: 100, direction: "lent" },
      { person: "Priya", amount: 150, direction: "borrowed" },
    ]));
    assert.equal(ins.where.topItems[0].name, "Rent");
    assert.equal(ins.where.topItems.length, 5);
    assert.deepEqual(ins.where.smallRepeats, { count: 14, total: 280, items: [{ name: "Chai", count: 14, total: 280 }] });
    assert.equal(ins.where.byType.Need, 6000);
    assert.deepEqual(ins.loans.owedBy, [{ person: "Ankit", amount: 300 }]);
    assert.equal(ins.loans.iOwe, 150);
  });
});

describe("rule-based answers", () => {
  const ins = buildInsights(data("2026-11-15", [...daily("2026-10-01", "2026-10-31", 60), ...daily("2026-11-01", "2026-11-15", 100), row("2026-11-03", "Pizza", 400, "Lifestyle Enjoyment", { planned: false })], 600));

  for (const kind of ["forecast", "save", "where", "compare", "overview"] as const) {
    it(`${kind}: answers in both languages, with ₹ amounts`, () => {
      const hi = ruleAnswer(kind, ins, "hinglish");
      const en = ruleAnswer(kind, ins, "english");
      assert.ok(hi.reply.includes("₹") && en.reply.includes("₹"), en.reply);
      assert.notEqual(hi.reply, en.reply);
      assert.ok(!/lagbhag|mahine|kahan/.test(en.reply), `Hinglish leaked into English: ${en.reply}`);
    });
  }

  it("forecast total is the projected month end", () => assert.equal(ruleAnswer("forecast", ins, "english").total, ins.forecast.projectedMonthEnd));

  it("never breaks on an empty database", () => {
    const empty = buildInsights(data("2026-11-15", []));
    for (const kind of ["forecast", "save", "where", "compare", "overview"] as const) {
      assert.ok(ruleAnswer(kind, empty, "english").reply.length > 10);
    }
    assert.deepEqual(empty.levers, []);
  });

  it("AI context stays compact and the fingerprint tracks this month's data", () => {
    const d = data("2026-11-30", daily("2026-09-01", "2026-11-30", 120));
    const a = buildInsights(d);
    assert.ok(askContext(d, a, "english").length < 9000); // ≈ 2k tokens
    const b = buildInsights({ ...d, rows: [...d.rows, row("2026-11-30", "Momos", 200)] });
    assert.notEqual(dataFingerprint(a), dataFingerprint(b));
  });
});

describe("English-first example chips (shared EXAMPLE_PHRASES)", () => {
  const today = "2026-11-30";
  const ctx = { today, lastMode: null, avgAmount: 150 };
  const entries = (text: string) => {
    assert.equal(routeUtterance(text, today).kind, "entries", `"${text}" should be parsed as entries`);
    return parseRules(text, ctx);
  };
  // What each chip must do. Every phrase in the list needs an entry here (checked below).
  const expect: Record<string, () => void> = {
    "Momos 200 UPI": () => {
      const [i, ...rest] = entries("Momos 200 UPI");
      assert.deepEqual([i.kind, i.description, i.amount, i.paymentMode, i.paymentModeGuessed, rest.length], ["expense", "Momos", 200, "UPI", false, 0]);
    },
    "Chai 20, samosa 30, auto 80, all cash": () =>
      assert.deepEqual(
        entries("Chai 20, samosa 30, auto 80, all cash").map((i) => [i.description, i.amount, i.paymentMode]),
        [["Chai", 20, "Cash"], ["Samosa", 30, "Cash"], ["Auto", 80, "Cash"]],
      ),
    "Swiggy 249 yesterday": () => {
      const items = entries("Swiggy 249 yesterday");
      assert.deepEqual(items.map((i) => [i.description, i.amount, i.date]), [["Swiggy", 249, "2026-11-29"]]);
    },
    "Dinner 900, three of us, I paid": () => {
      const items = entries("Dinner 900, three of us, I paid");
      assert.equal(items.length, 1, JSON.stringify(items));
      assert.deepEqual([items[0].description, items[0].amount, items[0].split], ["Dinner", 300, { total: 900, people: 3, paidByMe: true }]);
    },
    "Lent Rahul 500": () => {
      const items = entries("Lent Rahul 500");
      assert.deepEqual(items.map((i) => [i.kind, i.person, i.direction, i.amount]), [["loan", "Rahul", "lent", 500]]);
    },
    "Swiggy 249, delivery fee 30, platform fee 10": () =>
      assert.deepEqual(
        entries("Swiggy 249, delivery fee 30, platform fee 10").map((i) => [i.amount, i.fee?.kind ?? null, i.fee?.app ?? null]),
        [[249, null, null], [30, "delivery", "Swiggy"], [10, "platform", "Swiggy"]],
      ),
    "How much on food this week?": () => {
      const r = routeUtterance("How much on food this week?", today);
      assert.equal(r.kind, "query");
      if (r.kind === "query") assert.deepEqual([r.spec.food, r.spec.from, r.spec.to], [true, "2026-11-30", "2026-11-30"]); // a Monday
    },
    "Where can I save?": () => assert.deepEqual(routeUtterance("Where can I save?", today), { kind: "ask", ask: "save" }),
    "How much by month end?": () => assert.deepEqual(routeUtterance("How much by month end?", today), { kind: "ask", ask: "forecast" }),
    "Undo the last one": () => assert.deepEqual(routeUtterance("Undo the last one", today), { kind: "action", action: { type: "undo" } }),
  };
  it("every chip has a check", () => assert.deepEqual(Object.keys(expect).sort(), [...EXAMPLE_PHRASES].sort()));
  for (const phrase of EXAMPLE_PHRASES) it(phrase, () => expect[phrase]());
  it("an amount of 1 still isn't an undo", () => assert.equal(detectAction("undo pen 1"), null));
});
