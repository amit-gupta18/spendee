import { APP_NAME, type ParsedItem, type ReplyLanguage, type Summary } from "../../../shared/index";
import { addDays, daysBetween } from "./dates";
import { formatINR } from "./numbers";

const H = (lang: ReplyLanguage) => lang === "hinglish";
const rupees = (n: number, lang: ReplyLanguage) => `${Math.round(n)} ${H(lang) ? "rupaye" : "rupees"}`;
const WEEKDAY_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function whenText(date: string, today: string, lang: ReplyLanguage): string {
  if (date === today) return "";
  if (date === addDays(today, -1)) return H(lang) ? "kal" : "yesterday";
  const ago = daysBetween(date, today);
  if (ago > 1 && ago < 7) return (H(lang) ? "" : "on ") + WEEKDAY_EN[new Date(date + "T00:00:00Z").getUTCDay()];
  return H(lang) ? `${ago} din pehle` : `${ago} days ago`;
}

export function describeItem(item: ParsedItem, today: string, lang: ReplyLanguage, withMode = true): string {
  const when = whenText(item.date, today, lang);
  if (item.kind === "loan") {
    const amt = item.amount === null ? (H(lang) ? "kitne" : "some money") : rupees(item.amount, lang);
    const base = item.direction === "lent"
      ? H(lang) ? `${item.person} ko ${amt} udhaar diye` : `Lent ${amt} to ${item.person}`
      : H(lang) ? `${item.person} se ${amt} udhaar liye` : `Borrowed ${amt} from ${item.person}`;
    return [base, when].filter(Boolean).join(", ");
  }
  const parts = [item.description];
  if (item.split && item.amount !== null) {
    const others = item.split.total - item.amount;
    parts.push(H(lang) ? `total ${rupees(item.split.total, lang)}, ${item.split.people} log` : `total ${rupees(item.split.total, lang)} for ${item.split.people}`);
    parts.push(H(lang) ? `aapka hissa ${rupees(item.amount, lang)}` : `your share ${rupees(item.amount, lang)}`);
    parts.push(
      item.split.paidByMe
        ? H(lang) ? `${formatINR(others)} aapko milenge` : `${formatINR(others)} is owed to you`
        : H(lang) ? `aapko ${formatINR(item.amount)} dene hain` : `you owe ${formatINR(item.amount)}`,
    );
  } else if (item.amount !== null) {
    parts.push(rupees(item.amount, lang));
  }
  if (withMode && item.paymentMode && !item.paymentModeGuessed) parts.push(item.paymentMode);
  if (when) parts.push(when);
  return parts.join(", ");
}

/** "Momos, 200 rupaye, UPI. Save karun?" plus the follow-up question that matters most. */
export function confirmReply(items: ParsedItem[], today: string, lang: ReplyLanguage): string {
  const missing = items.find((i) => i.amount === null);
  const clear = items.filter((i) => i.amount !== null);

  if (missing) {
    const label = missing.kind === "loan" ? missing.person ?? "Udhaar" : missing.description;
    const ask = H(lang) ? `${label} kitne ka tha?` : `How much was ${label}?`;
    if (clear.length === 0) return ask;
    const ok = clear.map((i) => describeItem(i, today, lang, false)).join("; ");
    return H(lang) ? `${ok} theek hai. ${ask}` : `Got ${ok}. ${ask}`;
  }

  const suspicious = items.find((i) => i.suspicious && i.amount !== null);
  if (suspicious) {
    const amt = suspicious.split?.total ?? suspicious.amount!;
    const smaller = amt >= 1000 ? Math.round(amt / 10) : null;
    const desc = suspicious.description;
    if (smaller)
      return H(lang)
        ? `${desc}: ${formatINR(amt)} sahi hai ya ${formatINR(smaller)}?`
        : `${desc}: is it ${formatINR(amt)} or ${formatINR(smaller)}?`;
    return H(lang) ? `${desc}, ${formatINR(amt)}. Pakka? Save karun?` : `${desc}, ${formatINR(amt)}. Sure? Shall I save?`;
  }

  const modes = new Set(items.map((i) => i.paymentMode));
  const sameMode = modes.size === 1 && items.length > 1 && !items[0].paymentModeGuessed;
  const lines = items.map((i) => describeItem(i, today, lang, !sameMode));
  let text = items.length > 1
    ? `${H(lang) ? `${items.length} entries` : `${items.length} entries`}: ${lines.join("; ")}${sameMode ? (H(lang) ? `, sab ${items[0].paymentMode}` : `, all ${items[0].paymentMode}`) : ""}.`
    : `${lines[0]}.`;
  const fees = items.filter((i) => i.fee && i.amount !== null);
  if (fees.length) {
    const feeTotal = fees.reduce((sum, i) => sum + (i.amount ?? 0), 0);
    const orderTotal = items.filter((i) => !i.fee && i.kind === "expense").reduce((sum, i) => sum + (i.amount ?? 0), 0);
    const pct = orderTotal > 0 ? Math.round((feeTotal / orderTotal) * 100) : null;
    text += H(lang)
      ? ` Fees ${formatINR(feeTotal)}${pct !== null ? `, order ka ${pct}% extra` : ""}.`
      : ` Fees: ${formatINR(feeTotal)}${pct !== null ? `, ${pct}% on top of the order` : ""}.`;
  }
  const guessed = items.find((i) => i.paymentModeGuessed && i.kind === "expense");
  if (guessed) text += H(lang) ? ` ${guessed.paymentMode} maan liya.` : ` I assumed ${guessed.paymentMode}.`;
  return `${text} ${H(lang) ? "Save karun?" : "Shall I save?"}`;
}

export function savedReply(summary: Summary, lang: ReplyLanguage, savedCount: number, skipped: string[], feesSaved = 0, askPlanned = false): string {
  const parts: string[] = [];
  parts.push(H(lang) ? (savedCount > 1 ? `${savedCount} entries saved.` : "Saved.") : savedCount > 1 ? `Saved ${savedCount} entries.` : "Saved.");
  if (skipped.length) parts.push(H(lang) ? `${skipped.join(", ")} chhod diya, amount nahi mila.` : `Skipped ${skipped.join(", ")}: no amount.`);
  parts.push(
    H(lang)
      ? `Is hafte ${formatINR(summary.week)} out of ${formatINR(summary.weeklyLimit)} kharch hua.`
      : `This week you've spent ${formatINR(summary.week)} of ${formatINR(summary.weeklyLimit)}.`,
  );
  if (summary.week > summary.weeklyLimit) {
    const over = summary.week - summary.weeklyLimit;
    parts.push(H(lang) ? `Limit se ${formatINR(over)} upar chale gaye!` : `You're ${formatINR(over)} over your limit!`);
  } else if (summary.weekPercent >= 80) {
    parts.push(H(lang) ? `Dhyaan dijiye, limit ka ${summary.weekPercent}% ho gaya.` : `Heads up: ${summary.weekPercent}% of your weekly limit is used.`);
  }
  if (feesSaved > 0 && summary.fees.month > 0) {
    parts.push(H(lang) ? `Is mahine sirf app fees mein ${formatINR(summary.fees.month)} gaye.` : `This month you've paid ${formatINR(summary.fees.month)} in app fees alone.`);
  }
  if (askPlanned) parts.push(H(lang) ? "Waise, plan tha ya mann kiya?" : "By the way, was it planned or an impulse?");
  return parts.join(" ");
}

export const REPLIES = {
  empty: (lang: ReplyLanguage) => (H(lang) ? "Thoda shor hai, phir se boliye ya type kariye." : "It's a bit noisy. Please say it again or type it."),
  unknown: (lang: ReplyLanguage) => (H(lang) ? "Samajh nahi aaya. Aise boliye: 'chai 20 cash'." : "Sorry, I didn't get that. Try saying: 'chai 20 cash'."),
  cancelled: (lang: ReplyLanguage) => (H(lang) ? "Theek hai, cancel kar diya." : "Okay, cancelled."),
  confirmHelp: (lang: ReplyLanguage) =>
    H(lang) ? "Haan ya nahi boliye. Kuch badalna ho to boliye, jaise '300 tha' ya 'cash mein tha'." : "Say yes or no. To change something, say e.g. 'it was 300' or 'it was cash'.",
  whichItem: (lang: ReplyLanguage) => (H(lang) ? "Kaunsa item? Jaise 'samosa 40 tha' boliye." : "Which item? Say e.g. 'samosa was 40'."),
  greeting: (lang: ReplyLanguage) => (H(lang) ? `Namaste! Main ${APP_NAME}. Boliye, kya kharcha hua?` : `Hi! I'm ${APP_NAME}. Tell me what you spent.`),
};
