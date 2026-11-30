import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { detectAction } from "../src/parser/actions";
import { parseCommand, plannedAnswer, yesNo } from "../src/parser/commands";
import { addDays, findDate, weekStart } from "../src/parser/dates";
import { parseRules } from "../src/parser/index";
import { normalize } from "../src/parser/normalize";
import { detectQuery, itemPattern, queryLabel } from "../src/parser/query";

const today = "2026-11-29"; // a Sunday
const ctx = { today, lastMode: null, avgAmount: 150 };
const one = (text: string) => {
  const items = parseRules(text, ctx);
  assert.equal(items.length, 1, `expected 1 item for "${text}", got ${JSON.stringify(items)}`);
  return items[0];
};

describe("the five demo phrases", () => {
  it("Momos 200 UPI", () => {
    const i = one("Momos 200 UPI");
    assert.equal(i.kind, "expense");
    assert.equal(i.description, "Momos");
    assert.equal(i.amount, 200);
    assert.equal(i.paymentMode, "UPI");
    assert.equal(i.paymentModeGuessed, false);
    assert.equal(i.category, "Lifestyle Enjoyment");
    assert.equal(i.type, "Want");
    assert.equal(i.date, today);
  });

  it("Chai 20, samosa 30, auto 80, sab cash", () => {
    const items = parseRules("Chai 20, samosa 30, auto 80, sab cash", ctx);
    assert.deepEqual(items.map((i) => [i.description, i.amount, i.paymentMode]), [
      ["Chai", 20, "Cash"],
      ["Samosa", 30, "Cash"],
      ["Auto", 80, "Cash"],
    ]);
  });

  it("same phrase without punctuation (as Web Speech returns it)", () => {
    const items = parseRules("chai 20 samosa 30 auto 80 sab cash", ctx);
    assert.deepEqual(items.map((i) => [i.description, i.amount, i.paymentMode]), [
      ["Chai", 20, "Cash"],
      ["Samosa", 30, "Cash"],
      ["Auto", 80, "Cash"],
    ]);
  });

  it("Kal Swiggy pe 249 diye → yesterday", () => {
    const i = one("Kal Swiggy pe 249 diye");
    assert.equal(i.description, "Swiggy");
    assert.equal(i.amount, 249);
    assert.equal(i.date, "2026-11-28");
  });

  it("Dinner 900, teen log the, maine pay kiya → my share 300", () => {
    const i = one("Dinner 900, teen log the, maine pay kiya");
    assert.equal(i.amount, 300);
    assert.deepEqual(i.split, { total: 900, people: 3, paidByMe: true });
  });

  it("Rahul ko 500 udhaar diye → loan, not expense", () => {
    const i = one("Rahul ko 500 udhaar diye");
    assert.equal(i.kind, "loan");
    assert.equal(i.person, "Rahul");
    assert.equal(i.direction, "lent");
    assert.equal(i.amount, 500);
  });
});

describe("numbers", () => {
  const cases: [string, number][] = [
    ["momos do sau", 200],
    ["pizza dhai sau", 250],
    ["samosa dedh sau", 150],
    ["chai pachas", 50],
    ["recharge sade teen sau", 350],
    ["shoes 1.5k", 1500],
    ["shoes 2k", 2000],
    ["rent 1,500", 1500],
    ["fees dedh hazaar", 1500],
    ["books two hundred and fifty", 250],
    ["coffee ₹120", 120],
    ["coffee rs. 90", 90],
    ["juice paune do sau", 175],
  ];
  for (const [text, amount] of cases) it(`${text} → ${amount}`, () => assert.equal(one(text).amount, amount));

  it("does not treat English 'do' as 2", () => assert.equal(normalize("do it"), "do it"));
  it("does not treat 'ke saath' as 60", () => assert.equal(normalize("dost ke saath"), "dost ke saath"));
});

describe("speech quirks", () => {
  it("drops fillers", () => {
    const i = one("umm momos matlab 200 upi");
    assert.equal(i.description, "Momos");
    assert.equal(i.amount, 200);
  });
  it("self-correction: 200, nahi nahi, 250", () => assert.equal(one("chai 200, nahi nahi, 250").amount, 250));
  it("self-correction: sorry", () => assert.equal(one("auto 60 sorry 70").amount, 70));
  it("'aur' splits items", () => assert.equal(parseRules("chai 20 aur samosa 30", ctx).length, 2));
  it("amount before item: 200 ka momos", () => assert.equal(one("200 ka momos").description, "Momos"));
  it("u p i spelled out", () => assert.equal(one("momos 200 u p i").paymentMode, "UPI"));
  it("gpay → UPI", () => assert.equal(one("coffee 90 gpay se").paymentMode, "UPI"));
  it("credit card", () => assert.equal(one("shoes 2000 credit card").paymentMode, "Credit Card"));
});

describe("dates", () => {
  it("parso → 2 days ago", () => assert.equal(one("parso auto 80").date, "2026-11-27"));
  it("last friday", () => assert.equal(one("last friday movie 250").date, "2026-11-27"));
  it("pichle shukravar", () => assert.equal(one("pichle shukravar movie 250").date, "2026-11-27"));
  it("3 din pehle", () => assert.equal(one("3 din pehle groceries 300").date, "2026-11-26"));
  it("yesterday", () => assert.equal(one("yesterday coffee 90").date, "2026-11-28"));
  it("date applies to every item", () => {
    const items = parseRules("kal chai 20, samosa 30", ctx);
    assert.deepEqual(items.map((i) => i.date), ["2026-11-28", "2026-11-28"]);
  });
  it("week starts on Monday", () => assert.equal(weekStart(today), "2026-11-23"));
  it("addDays across months", () => assert.equal(addDays("2026-12-01", -1), "2026-11-30"));
  it("no date phrase", () => assert.equal(findDate(["momos", "200"], today), null));
});

describe("defaults, splits, loans", () => {
  it("missing mode → last used, flagged", () => {
    const [i] = parseRules("momos 200", { ...ctx, lastMode: "Cash" });
    assert.equal(i.paymentMode, "Cash");
    assert.equal(i.paymentModeGuessed, true);
  });
  it("missing amount → null", () => assert.equal(one("momos").amount, null));
  it("partly understood keeps clear items", () => {
    const items = parseRules("chai 20, samosa, auto 80", ctx);
    assert.deepEqual(items.map((i) => i.amount), [20, null, 80]);
  });
  it("big amount is suspicious", () => assert.equal(one("laptop 45000").suspicious, true));
  it("10x average is suspicious", () => assert.equal(one("dinner 1600").suspicious, true));
  it("someone else paid", () => {
    const i = one("dinner 1200 4 log rahul ne pay kiya");
    assert.deepEqual(i.split, { total: 1200, people: 4, paidByMe: false });
    assert.equal(i.amount, 300);
  });
  it("borrowed", () => {
    const i = one("Priya se 300 udhaar liye");
    assert.equal(i.kind, "loan");
    assert.equal(i.direction, "borrowed");
    assert.equal(i.person, "Priya");
  });
  it("English loan", () => {
    const i = one("lent 400 to aman");
    assert.equal(i.direction, "lent");
    assert.equal(i.person, "Aman");
  });
  it("impulse tag", () => assert.equal(one("chips 40 mann kiya").planned, false));
  it("planned tag", () => assert.equal(one("books 300 plan tha").planned, true));
  it("categories", () => {
    assert.equal(one("sip 500").type, "Saving");
    assert.equal(one("rent 5000").category, "Life Infrastructure");
    assert.equal(one("birthday gift 300").category, "Relationships & Generosity");
    assert.equal(one("udemy course 499").category, "Performance & Growth");
  });
});

describe("voice commands on the confirm card", () => {
  const base = parseRules("Momos 200 UPI", ctx);
  const cctx = { today, lang: "hinglish" as const, avgAmount: 150 };

  it("haan saves", () => assert.equal(parseCommand("haan", base, cctx).action, "save"));
  it("yes saves", () => assert.equal(parseCommand("yes save it", base, cctx).action, "save"));
  it("nahi cancels", () => assert.equal(parseCommand("nahi", base, cctx).action, "cancel"));
  it("rehne do cancels", () => assert.equal(parseCommand("rehne do", base, cctx).action, "cancel"));
  it("300 tha edits only the amount", () => {
    const r = parseCommand("300 tha", base, cctx);
    assert.equal(r.action, "edit");
    assert.equal(r.items[0].amount, 300);
    assert.equal(r.items[0].paymentMode, "UPI");
  });
  it("cash mein tha edits only the mode", () => {
    const r = parseCommand("cash mein tha", base, cctx);
    assert.equal(r.items[0].paymentMode, "Cash");
    assert.equal(r.items[0].amount, 200);
  });
  it("nahi, 250 tha is an edit, not a cancel", () => {
    const r = parseCommand("nahi, 250 tha", base, cctx);
    assert.equal(r.action, "edit");
    assert.equal(r.items[0].amount, 250);
  });
  it("answer to 'kitne ka tha?' fills the missing amount", () => {
    const r = parseCommand("dedh sau", parseRules("momos", ctx), cctx);
    assert.equal(r.items[0].amount, 150);
  });
  it("named item edit in a multi-item card", () => {
    const r = parseCommand("samosa 40 tha", parseRules("chai 20, samosa 30, auto 80", ctx), cctx);
    assert.deepEqual(r.items.map((i) => i.amount), [20, 40, 80]);
  });
  it("unrelated speech asks again", () => assert.equal(parseCommand("what is this", base, cctx).action, "unknown"));
  it("reply asks to save", () => assert.match(parseCommand("300 tha", base, cctx).reply, /Save karun\?$/));
});

describe("voice questions", () => {
  it("Is hafte khane pe kitna gaya?", () => {
    const q = detectQuery("Is hafte khane pe kitna gaya?", today)!;
    assert.equal(q.food, true);
    assert.equal(q.from, "2026-11-23");
  });
  it("aaj kitna kharcha hua", () => assert.equal(detectQuery("aaj kitna kharcha hua", today)!.from, today));
  it("an entry is not a question", () => assert.equal(detectQuery("momos 200 upi", today), null));
});

describe("Devanagari (Chrome hi-IN output)", () => {
  it("मोमोज दो सौ यूपीआई", () => {
    const i = one("मोमोज दो सौ यूपीआई");
    assert.equal(i.amount, 200);
    assert.equal(i.paymentMode, "UPI");
  });
  it("कल चाय ५० कैश", () => {
    const i = one("कल चाय ५० कैश");
    assert.equal(i.amount, 50);
    assert.equal(i.date, "2026-11-28");
    assert.equal(i.paymentMode, "Cash");
  });
  it("राहुल को ५०० उधार दिए", () => {
    const i = one("राहुल को ५०० उधार दिए");
    assert.equal(i.kind, "loan");
    assert.equal(i.person, "राहुल");
    assert.equal(i.direction, "lent");
  });
  it("हाँ saves", () => assert.equal(parseCommand("हाँ", parseRules("momos 200", ctx), { today, lang: "hinglish", avgAmount: 150 }).action, "save"));
});

describe("fee X-ray", () => {
  it("Swiggy 249, delivery fee 30, platform fee 10", () => {
    const items = parseRules("Swiggy 249, delivery fee 30, platform fee 10", ctx);
    assert.deepEqual(items.map((i) => [i.description, i.amount, i.fee?.kind ?? null]), [
      ["Swiggy", 249, null],
      ["Swiggy delivery fee", 30, "delivery"],
      ["Swiggy platform fee", 10, "platform"],
    ]);
    assert.equal(items[1].fee?.app, "Swiggy");
  });
  it("fee included in total: Zepto 320 jisme 45 fees", () => {
    const items = parseRules("Zepto 320 jisme 45 fees", ctx);
    assert.deepEqual(items.map((i) => [i.description, i.amount]), [["Zepto", 275], ["Zepto fees", 45]]);
  });
  it("bare 'delivery 30' after an app", () => {
    const items = parseRules("swiggy pe 249 diye delivery 30", ctx);
    assert.equal(items[1].fee?.kind, "delivery");
  });
  it("fees take the order's category", () => {
    const items = parseRules("Blinkit 132 handling charge 15", ctx);
    assert.equal(items[1].category, "Life Infrastructure");
  });
  it("college fees is not an app fee", () => {
    const i = one("college fees 5000");
    assert.equal(i.fee, undefined);
    assert.equal(i.category, "Performance & Growth");
  });
  it("mess fees is a need, not an app fee", () => {
    const i = one("mess fees 450");
    assert.equal(i.fee, undefined);
    assert.equal(i.category, "Life Infrastructure");
  });
  it("split ignores the service charge", () => {
    const items = parseRules("Dinner 900, service charge 90, teen log the", ctx);
    assert.equal(items[0].split?.people, 3);
    assert.equal(items[1].split, undefined);
    assert.equal(items[1].fee?.kind, "convenience");
  });
  it("confirm reply mentions fee share", () => {
    const r = parseCommand("swiggy 249 tha", parseRules("Swiggy 249, delivery fee 30, platform fee 10", ctx), { today, lang: "hinglish", avgAmount: 150 });
    assert.match(r.reply, /Fees ₹40/);
  });
  it("question about fees", () => {
    const q = detectQuery("app fees mein kitna gaya", today)!;
    assert.equal(q.fees, true);
    assert.equal(q.from, "2026-11-01");
  });
});

describe("voice actions", () => {
  it("last wala hatao → undo", () => assert.deepEqual(detectAction("last wala hatao"), { type: "undo" }));
  it("undo", () => assert.deepEqual(detectAction("undo"), { type: "undo" }));
  it("galti ho gayi pichli entry delete karo", () => assert.equal(detectAction("galti ho gayi pichli entry delete karo")?.type, "undo"));
  it("Rahul ne 500 wapas kar diye → settle lent", () =>
    assert.deepEqual(detectAction("Rahul ne 500 wapas kar diye"), { type: "settle", person: "Rahul", direction: "lent", amount: 500 }));
  it("maine Priya ko 150 lauta diye → settle borrowed", () =>
    assert.deepEqual(detectAction("maine Priya ko 150 lauta diye"), { type: "settle", person: "Priya", direction: "borrowed", amount: 150 }));
  it("Ankit ne paise wapas kiye (no amount)", () => assert.deepEqual(detectAction("Ankit ne paise wapas kiye"), { type: "settle", person: "Ankit", direction: "lent", amount: null }));
  it("a normal entry is not an action", () => assert.equal(detectAction("momos 200 upi"), null));
  it("a loan is not a settlement", () => assert.equal(detectAction("Rahul ko 500 udhaar diye"), null));
});

describe("impulse follow-up", () => {
  it("mann kiya → impulse", () => assert.equal(plannedAnswer("bas mann kiya"), false));
  it("plan tha → planned", () => assert.equal(plannedAnswer("plan tha"), true));
  it("pata nahi → skip", () => assert.equal(plannedAnswer("pata nahi"), "skip"));
  it("a new entry is not an answer", () => assert.equal(plannedAnswer("chai 20"), null));
  it("'haan, mann kiya' saves and tags in one go", () => {
    const r = parseCommand("haan, mann kiya", parseRules("Momos 200 UPI", ctx), { today, lang: "hinglish", avgAmount: 150 });
    assert.equal(r.action, "save");
    assert.equal(r.items[0].planned, false);
  });
  it("yes/no helper", () => {
    assert.equal(yesNo("haan kar do"), "yes");
    assert.equal(yesNo("nahi rehne do"), "no");
    assert.equal(yesNo("pata nahi kya"), "no");
  });
});

describe("audit regressions", () => {
  const cctx = { today, lang: "hinglish" as const, avgAmount: 150 };
  const pairs = (text: string) => parseRules(text, ctx).map((i) => [i.description, i.amount]);

  it("a count before an item is not an extra expense", () =>
    assert.deepEqual(pairs("chai 20 aur 2 samose 30"), [["Chai", 20], ["Samose", 30]]));
  it("2 kg aloo 60", () => assert.deepEqual(pairs("2 kg aloo 60"), [["Aloo", 60]]));
  it("dedh kilo aloo 40", () => assert.deepEqual(pairs("dedh kilo aloo 40"), [["Aloo", 40]]));
  it("do kilo aloo 40", () => assert.deepEqual(pairs("do kilo aloo 40"), [["Aloo", 40]]));
  it("500 ml doodh 30", () => assert.deepEqual(pairs("500 ml doodh 30"), [["Doodh", 30]]));
  it("paneer 250 grams 90", () => assert.deepEqual(pairs("paneer 250 grams 90"), [["Paneer", 90]]));
  it("2 plate chowmein keeps the other item", () =>
    assert.deepEqual(pairs("momos 200 aur 2 plate chowmein 120"), [["Momos", 200], ["Chowmein", 120]]));
  it("jacket 1, 200 is ₹1,200", () => assert.deepEqual(pairs("jacket 1, 200"), [["Jacket", 1200]]));
  it("chai 20, 200 ka momos stays two items", () => assert.deepEqual(pairs("chai 20, 200 ka momos"), [["Chai", 20], ["Momos", 200]]));
  it("chai 20, samosa 30, auto 80 is still 3 items", () =>
    assert.deepEqual(pairs("chai 20, samosa 30, auto 80"), [["Chai", 20], ["Samosa", 30], ["Auto", 80]]));

  const three = () => parseRules("chai 20, samosa 30, auto 80", ctx);
  it("samosa hatao removes only samosa", () => {
    const r = parseCommand("samosa hatao", three(), cctx);
    assert.equal(r.action, "edit");
    assert.deepEqual(r.items.map((i) => i.description), ["Chai", "Auto"]);
  });
  it("samosa nahi tha removes only samosa", () =>
    assert.deepEqual(parseCommand("samosa nahi tha", three(), cctx).items.map((i) => i.description), ["Chai", "Auto"]));
  it("nahi with no item still cancels", () => assert.equal(parseCommand("nahi", three(), cctx).action, "cancel"));
  it("removing the only item cancels", () => assert.equal(parseCommand("momos hatao", parseRules("momos 200", ctx), cctx).action, "cancel"));
  it("aur coke 40 appends", () => {
    const r = parseCommand("aur coke 40", parseRules("momos 200", ctx), cctx);
    assert.equal(r.action, "edit");
    assert.deepEqual(r.items.map((i) => [i.description, i.amount]), [["Momos", 200], ["Coke", 40]]);
  });
  it("aur coke 40 appends to a multi-item card", () =>
    assert.deepEqual(parseCommand("aur coke 40", three(), cctx).items.map((i) => i.amount), [20, 30, 80, 40]));
  it("nahi, 250 tha is still a correction", () =>
    assert.deepEqual(parseCommand("nahi, 250 tha", parseRules("momos 200", ctx), cctx).items.map((i) => i.amount), [250]));

  it("galti se ... 40 is not undo", () => assert.equal(detectAction("galti se 2 baar chai le li 40"), null));
  it("Amazon return 500 is not a settle", () => assert.equal(detectAction("Amazon return 500"), null));
  it("phone clear karna 200 recharge is not a settle", () => assert.equal(detectAction("phone clear karna 200 recharge"), null));

  it("pichle mahine is last month", () => {
    const q = detectQuery("pichle mahine kitna gaya", today)!;
    assert.deepEqual([q.from, q.to, q.periodLabel.english], ["2026-10-01", "2026-10-31", "Last month"]);
  });
  it("momos ka kitna hua filters on momos", () => {
    const q = detectQuery("momos ka kitna hua", today)!;
    assert.equal(q.item, "momos");
    assert.match("Momos", itemPattern(q.item!));
    assert.equal(queryLabel(q, "hinglish"), "Momos pe");
  });
  it("a plain question has no item filter", () => assert.equal(detectQuery("is hafte kitna gaya", today)!.item, undefined));
});
