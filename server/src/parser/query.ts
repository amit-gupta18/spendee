import type { Category, PaymentMode, ReplyLanguage, SpendType } from "../../../shared/index";
import { addDays, monthStart, weekStart } from "./dates";
import { normalize } from "./normalize";
import { findPaymentMode } from "./payment";

// Voice questions: "Is hafte khane pe kitna gaya?", "Aaj kitna kharcha hua?", "How much on travel this month?"

export interface QuerySpec {
  from: string;
  to: string;
  periodLabel: { hinglish: string; english: string };
  food?: boolean;
  category?: Category;
  type?: SpendType;
  paymentMode?: PaymentMode;
  loans?: boolean;
  fees?: boolean;
}

const QUESTION = /\b(kitna|kitne|kitni|how much|kya kharcha|kharcha batao|hisaab batao|hisab batao|summary|total kya|what did i spend|how much did i|batao)\b/;

export function detectQuery(text: string, today: string): QuerySpec | null {
  const s = normalize(text);
  if (!QUESTION.test(s)) return null;
  // "momos 200 kitne ka" is not a question about history; a real question has no fresh amount.
  if (/\b\d+\b/.test(s) && !/\b\d+\s+(din|days)\b/.test(s)) return null;

  let spec: QuerySpec;
  if (/\b(aaj|today)\b/.test(s)) spec = { from: today, to: today, periodLabel: { hinglish: "Aaj", english: "Today" } };
  else if (/\b(kal|yesterday)\b/.test(s)) {
    const y = addDays(today, -1);
    spec = { from: y, to: y, periodLabel: { hinglish: "Kal", english: "Yesterday" } };
  } else if (/\b(pichle|pichhle|last)\s+(hafte|hafta|week)\b/.test(s)) {
    const ws = addDays(weekStart(today), -7);
    spec = { from: ws, to: addDays(ws, 6), periodLabel: { hinglish: "Pichle hafte", english: "Last week" } };
  } else if (/\b(mahine|mahina|month|mahene)\b/.test(s)) {
    spec = { from: monthStart(today), to: today, periodLabel: { hinglish: "Is mahine", english: "This month" } };
  } else {
    spec = { from: weekStart(today), to: today, periodLabel: { hinglish: "Is hafte", english: "This week" } };
  }

  const fees = /\b(fee|fees|charges|charge|platform|delivery charge|delivery fee|hidden)\b/.test(s);
  if (fees) {
    spec.fees = true;
    // fee questions default to the whole month, not just this week
    if (!/\b(aaj|today|kal|yesterday|hafte|hafta|week)\b/.test(s)) spec = { ...spec, from: monthStart(today), to: today, periodLabel: { hinglish: "Is mahine", english: "This month" } };
    return spec;
  }

  if (/\b(khana|khane|khaana|khaane|food|khane peene|khana peena|eating)\b/.test(s)) spec.food = true;
  else if (/\b(travel|auto|cab|transport|aane jaane|safar|commute)\b/.test(s)) spec.category = "Life Infrastructure";
  else if (/\b(udhaar|udhar|loan|kisko|kiske)\b/.test(s)) spec.loans = true;
  else if (/\b(need|zaroorat|zarurat|zaroori)\b/.test(s)) spec.type = "Need";
  else if (/\b(want|shauk|enjoy|masti|fun)\b/.test(s)) spec.type = "Want";
  else if (/\b(saving|savings|bachat|future)\b/.test(s)) spec.type = "Saving";
  else if (/\b(padhai|study|books|course)\b/.test(s)) spec.category = "Performance & Growth";
  else if (/\b(gift|family|dost|friends)\b/.test(s)) spec.category = "Relationships & Generosity";

  const pm = findPaymentMode(s);
  if (pm) spec.paymentMode = pm.mode;
  return spec;
}

export function queryLabel(spec: QuerySpec, lang: ReplyLanguage): string {
  const h = lang === "hinglish";
  if (spec.fees) return h ? "app fees mein" : "on app fees";
  if (spec.food) return h ? "khane pe" : "on food";
  if (spec.category === "Life Infrastructure") return h ? "zaroori cheezon aur travel pe" : "on essentials and travel";
  if (spec.category) return h ? `${spec.category} pe` : `on ${spec.category}`;
  if (spec.type) return h ? `${spec.type} pe` : `on ${spec.type}s`;
  if (spec.paymentMode) return h ? `${spec.paymentMode} se` : `by ${spec.paymentMode}`;
  return "";
}
