import type { CommandResult, ParsedItem, ReplyLanguage } from "../../../shared/index";
import { categorize } from "./categories";
import { findDate } from "./dates";
import { isSuspicious, parseRules } from "./index";
import { normalize, STOPWORDS } from "./normalize";
import { findPaymentMode } from "./payment";
import { confirmReply, REPLIES } from "./reply";
import { findPlanned, findSplit } from "./splitLoan";

const YES = /\b(haan|han|haa|ha|haanji|hanji|yes|yeah|yep|yup|ya|save|save karo|ok|okay|okk|theek|thik|sahi|kar do|kardo|karo|done|confirm|correct|bilkul|right|sure|chalega|perfect|hmm haan|ji haan|haan ji)\b/g;
const NO = /\b(nahi|nahin|nai|no|nope|cancel|mat|rehne do|rahne do|chhodo|chodo|chhod do|discard|hatao|hata do|stop|band karo|galat|wrong)\b/g;

// "aur coke 40", "coke 40 bhi add karo": the user is adding, not correcting.
const ADD_CUE = /\b(aur|and|plus|bhi|add|also|ek aur)\b/;
// Words that make a parsed "item" really a yes/no/correction ("nahi 250 tha", "haan 300").
const NOT_ITEM = new RegExp(`^(?:${YES.source.replace(/\\b/g, "")}|${NO.source.replace(/\\b/g, "")}|sorry|wait|oops|balki|i)$`);

const lastIndex = (re: RegExp, s: string) => {
  let idx = -1;
  for (const m of s.matchAll(re)) idx = m.index ?? idx;
  return idx;
};

/** Plain yes / no / neither, for confirming actions (undo, settle). */
export function yesNo(text: string): "yes" | "no" | null {
  const norm = normalize(text);
  const yes = lastIndex(YES, norm);
  const no = lastIndex(NO, norm);
  if (no >= 0 && no > yes) return "no";
  if (yes >= 0) return "yes";
  return null;
}

/** Answer to "Plan tha ya mann kiya?" → true (planned), false (impulse), "skip", or null (not an answer). */
export function plannedAnswer(text: string): boolean | "skip" | null {
  const s = normalize(text);
  if (/\b(mann|man kiya|dil|impulse|aise hi|random|craving|bas aise|achanak)\b/.test(s)) return false;
  if (/\b(plan|planned|plan tha|zaroori|zaruri|zarurat|need|soch ke|socha tha|budget)\b/.test(s)) return true;
  if (/\b(pata nahi|nahi pata|skip|chhodo|chodo|rehne do|dont know|not sure|baad mein)\b/.test(s)) return "skip";
  return null;
}

interface Ctx {
  today: string;
  lang: ReplyLanguage;
  avgAmount?: number | null;
}

/**
 * Handle what the user says while a confirmation card is open:
 * "haan" saves, "nahi" cancels, "300 tha" changes only the amount,
 * "cash mein tha" changes only the payment mode, "kal tha" changes only the date.
 */
export function parseCommand(text: string, items: ParsedItem[], ctx: Ctx): CommandResult {
  const norm = normalize(text);
  if (!norm) return { action: "unknown", items, reply: REPLIES.empty(ctx.lang) };

  const tokens = norm.split(" ");
  const next = items.map((i) => ({ ...i, split: i.split ? { ...i.split } : undefined }));
  let edited = false;

  // Which item is being talked about? Match on description words or the loan person.
  const named = next.filter((i) =>
    tokens.some((t) => t.length > 2 && !STOPWORDS.has(t) && (i.description.toLowerCase().split(" ").includes(t) || i.person?.toLowerCase() === t)),
  );

  // A new item while the card is open: "aur coke 40" appends instead of overwriting an amount.
  if (named.length === 0) {
    const fallbackTarget = next.find((i) => i.amount === null) ?? next.find((i) => i.suspicious) ?? (next.length === 1 ? next[0] : undefined);
    const added = parseRules(text, { today: ctx.today, lastMode: next[next.length - 1]?.paymentMode, avgAmount: ctx.avgAmount }).filter(
      (i) => i.amount !== null && i.description !== "Kharcha" && !i.description.toLowerCase().split(" ").some((w) => NOT_ITEM.test(w)),
    );
    if (added.length && (ADD_CUE.test(norm) || !fallbackTarget)) {
      const all = [...next, ...added];
      return { action: "edit", items: all, reply: confirmReply(all, ctx.today, ctx.lang) };
    }
  }

  // Payment mode edit: "cash mein tha", "sab upi tha"
  const pm = findPaymentMode(norm);
  if (pm) {
    const targets = named.length ? named : next;
    for (const i of targets) {
      i.paymentMode = pm.mode;
      i.paymentModeGuessed = false;
    }
    edited = true;
  }

  // Date edit: "kal tha", "parso ka hai"
  const dh = findDate(tokens, ctx.today);
  if (dh) {
    for (const i of named.length ? named : next) i.date = dh.date;
    edited = true;
  }

  // Split edit: "4 log the"
  const sp = findSplit(norm);
  const tokensNoPeople = sp.people ? sp.rest.split(" ") : tokens;
  if (sp.people) {
    const target = named[0] ?? next.find((i) => i.split) ?? (next.length === 1 ? next[0] : undefined);
    if (target && target.kind === "expense") {
      const total = target.split?.total ?? target.amount;
      if (total !== null) {
        target.split = { total, people: sp.people, paidByMe: sp.paidByMe ?? target.split?.paidByMe ?? true };
        target.amount = Math.round(total / sp.people);
        edited = true;
      }
    }
  }

  // Impulse vs planned. "haan, mann kiya" tags and saves in one go.
  const pl = findPlanned(norm);
  let onlyPlanned = false;
  if (pl.planned !== null) {
    for (const i of named.length ? named : next) if (!i.fee) i.planned = pl.planned;
    onlyPlanned = !edited;
    edited = true;
  }

  // Amount edit: "300 tha", "samosa 40 tha", "dedh sau" (answer to "kitne ka tha?")
  const nums = tokensNoPeople.filter((t, idx) => /^\d+(\.\d+)?$/.test(t) && !(dh && dh.used.includes(idx)));
  if (nums.length > 0) {
    const amount = Number(nums[nums.length - 1]);
    const target =
      named[0] ??
      next.find((i) => i.amount === null) ??
      next.find((i) => i.suspicious) ??
      (next.length === 1 ? next[0] : undefined);
    if (!target) return { action: "unknown", items, reply: REPLIES.whichItem(ctx.lang) };
    if (target.split) {
      target.split.total = amount;
      target.amount = Math.round(amount / target.split.people);
    } else {
      target.amount = amount;
    }
    target.suspicious = false; // the user just said the number explicitly
    target.confidence = Math.max(target.confidence, 0.9);
    edited = true;
  }

  // Description edit when the item had none: "momos" for a "Kharcha" item
  if (!edited && next.length === 1 && next[0].description === "Kharcha") {
    const yesOne = new RegExp(`^(?:${YES.source})$`);
    const noOne = new RegExp(`^(?:${NO.source})$`);
    const words = tokens.filter((t) => !STOPWORDS.has(t) && !yesOne.test(t) && !noOne.test(t));
    if (words.length) {
      next[0].description = words.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
      const cat = categorize(next[0].description);
      next[0].category = cat.category;
      next[0].type = cat.type;
      edited = true;
    }
  }

  if (edited && onlyPlanned && nums.length === 0 && yesNo(norm) === "yes") {
    return { action: "save", items: next, reply: "" };
  }
  if (edited) {
    for (const i of next) if (i.suspicious) i.suspicious = isSuspicious(i.split?.total ?? i.amount, ctx.avgAmount);
    return { action: "edit", items: next, reply: confirmReply(next, ctx.today, ctx.lang) };
  }

  const yes = lastIndex(YES, norm);
  const no = lastIndex(NO, norm);
  if (no >= 0 && no > yes) {
    // "samosa hatao" / "samosa nahi tha" drops just that item; a bare "nahi" cancels the whole card.
    if (named.length > 0 && named.length < next.length) {
      const rest = next.filter((i) => !named.includes(i));
      const removed = named.map((i) => (i.kind === "loan" ? i.person ?? i.description : i.description)).join(", ");
      const prefix = ctx.lang === "hinglish" ? `${removed} hata diya.` : `Removed ${removed}.`;
      return { action: "edit", items: rest, reply: `${prefix} ${confirmReply(rest, ctx.today, ctx.lang)}` };
    }
    return { action: "cancel", items, reply: REPLIES.cancelled(ctx.lang) };
  }
  if (yes >= 0) return { action: "save", items, reply: "" };
  return { action: "unknown", items, reply: REPLIES.confirmHelp(ctx.lang) };
}
