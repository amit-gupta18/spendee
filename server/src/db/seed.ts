import type { Category, FeeKind, PaymentMode } from "../../../shared/index";
import { CATEGORY_TYPE } from "../../../shared/index";
import { config } from "../config";
import { addDays, todayIn } from "../parser/dates";
import { ExpenseModel, LoanModel } from "./models";

type Row = [string, number, PaymentMode, Category, boolean | null, FeeKind?, string?];

// A believable two weeks for a hostel student: chai, auto, mess, the odd Swiggy order.
const DAYS: Row[][] = [
  [["Chai", 20, "Cash", "Lifestyle Enjoyment", null], ["Auto", 60, "UPI", "Life Infrastructure", true], ["Maggi", 40, "Cash", "Lifestyle Enjoyment", false]],
  [["Mess Fees", 450, "UPI", "Life Infrastructure", true], ["Coffee", 90, "UPI", "Lifestyle Enjoyment", false]],
  [["Printout", 30, "Cash", "Performance & Growth", true], ["Swiggy", 289, "UPI", "Lifestyle Enjoyment", false], ["Swiggy delivery fee", 40, "UPI", "Lifestyle Enjoyment", null, "delivery", "Swiggy"], ["Swiggy platform fee", 10, "UPI", "Lifestyle Enjoyment", null, "platform", "Swiggy"]],
  [["Metro", 40, "UPI", "Life Infrastructure", true], ["Samosa", 30, "Cash", "Lifestyle Enjoyment", null]],
  [["Recharge", 299, "UPI", "Life Infrastructure", true], ["Chai", 20, "Cash", "Lifestyle Enjoyment", null]],
  [["Movie", 250, "UPI", "Lifestyle Enjoyment", false], ["Popcorn", 180, "UPI", "Lifestyle Enjoyment", false]],
  [["Blinkit", 320, "UPI", "Life Infrastructure", true], ["Blinkit handling fee", 15, "UPI", "Life Infrastructure", null, "handling", "Blinkit"], ["Blinkit small cart fee", 25, "UPI", "Life Infrastructure", null, "small cart", "Blinkit"]],
  [["Chai", 20, "Cash", "Lifestyle Enjoyment", null], ["Auto", 80, "Cash", "Life Infrastructure", true], ["Notebook", 60, "Cash", "Performance & Growth", true]],
  [["Zomato", 249, "UPI", "Lifestyle Enjoyment", false], ["Zomato platform fee", 12, "UPI", "Lifestyle Enjoyment", null, "platform", "Zomato"], ["Zomato delivery fee", 35, "UPI", "Lifestyle Enjoyment", null, "delivery", "Zomato"], ["Milk", 32, "Cash", "Life Infrastructure", true]],
  [["SIP", 500, "Bank Transfer", "Future Me", true], ["Momos", 120, "UPI", "Lifestyle Enjoyment", false]],
  [["Metro", 40, "UPI", "Life Infrastructure", true], ["Cold Drink", 40, "Cash", "Lifestyle Enjoyment", false]],
  [["Birthday Gift", 350, "UPI", "Relationships & Generosity", true], ["Chai", 20, "Cash", "Lifestyle Enjoyment", null]],
  [["Auto", 70, "Cash", "Life Infrastructure", true], ["Vada Pav", 30, "Cash", "Lifestyle Enjoyment", false]],
  [["Laundry", 120, "UPI", "Life Infrastructure", true]],
];

export async function seedIfEmpty(): Promise<void> {
  if (!config.seedDemoData) return;
  if ((await ExpenseModel.estimatedDocumentCount()) > 0) return;

  const today = todayIn(config.timezone);
  const docs = DAYS.flatMap((rows, i) =>
    rows.map(([description, amount, paymentMode, category, planned, feeKind, feeApp]) => ({
      date: addDays(today, -(DAYS.length - 1 - i)), // last 14 days, ending today (so "this week" is never empty)
      description,
      amount,
      paymentMode,
      category,
      type: CATEGORY_TYPE[category],
      planned,
      ...(feeKind ? { fee: { kind: feeKind, app: feeApp } } : {}),
      rawTranscript: "(demo data)",
    })),
  );
  await ExpenseModel.insertMany(docs);
  await LoanModel.insertMany([
    { person: "Ankit", amount: 200, direction: "lent", date: addDays(today, -5), settled: false, note: "(demo data)" },
    { person: "Priya", amount: 150, direction: "borrowed", date: addDays(today, -3), settled: false, note: "(demo data)" },
  ]);
  console.log(`[seed] inserted ${docs.length} demo expenses`);
}
