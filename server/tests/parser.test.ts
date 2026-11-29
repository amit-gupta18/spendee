import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseCommand } from "../src/parser/commands";
import { addDays, findDate, weekStart } from "../src/parser/dates";
import { parseRules } from "../src/parser/index";
import { normalize } from "../src/parser/normalize";
import { detectQuery } from "../src/parser/query";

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
