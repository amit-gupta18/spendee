import type { ParsedItem } from "../../../shared/index";
import { CATEGORY_TYPE } from "../../../shared/index";
import { ExpenseModel, LoanModel } from "../db/models";

/** Persist confirmed items. Items still missing an amount are skipped and reported back. */
export async function saveItems(items: ParsedItem[], rawTranscript: string) {
  const ready = items.filter((i) => typeof i.amount === "number" && i.amount > 0);
  const skipped = items.filter((i) => !(typeof i.amount === "number" && i.amount > 0)).map((i) => i.description);
  let expenses = 0;
  let loans = 0;

  for (const i of ready) {
    if (i.kind === "loan") {
      await LoanModel.create({ person: i.person || "Someone", amount: i.amount, direction: i.direction ?? "lent", date: i.date, note: rawTranscript });
      loans++;
      continue;
    }
    await ExpenseModel.create({
      date: i.date,
      description: i.description,
      amount: i.amount,
      paymentMode: i.paymentMode ?? "UPI",
      category: i.category,
      type: CATEGORY_TYPE[i.category],
      split: i.split,
      planned: i.planned ?? null,
      rawTranscript,
    });
    expenses++;
    // A split also creates a loan: others owe me, or I owe the payer.
    if (i.split && i.split.people > 1) {
      const others = i.split.total - (i.amount as number);
      if (i.split.paidByMe && others > 0) {
        await LoanModel.create({
          person: `${i.description} split (${i.split.people - 1} log)`,
          amount: others,
          direction: "lent",
          date: i.date,
          note: rawTranscript,
        });
      } else if (!i.split.paidByMe) {
        await LoanModel.create({ person: `${i.description} split`, amount: i.amount, direction: "borrowed", date: i.date, note: rawTranscript });
      }
    }
  }
  return { expenses, loans, skipped, saved: ready.length };
}
