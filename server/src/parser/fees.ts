import type { FeeKind } from "../../../shared/index";
import { titleCase } from "./normalize";

// Fee X-ray: apps hide platform, delivery and handling charges inside the order total.
// "Swiggy 249, delivery fee 30, platform fee 10" → the order plus two separate fee entries.
// "Zepto 320 jisme 45 fees" → Zepto 275 + Zepto fees 45.

export const APPS = [
  "swiggy", "zomato", "blinkit", "zepto", "instamart", "bigbasket", "bb now", "dunzo", "uber", "ola", "rapido",
  "bookmyshow", "district", "amazon", "flipkart", "myntra", "ajio", "meesho", "irctc", "makemytrip", "redbus",
  "dominos", "eatsure", "magicpin", "swiggy genie", "porter", "urban company", "paytm", "cred", "airtel", "jio",
];
const APP_RE = new RegExp(`\\b(${APPS.join("|")})\\b`);

const KIND_WORDS: [RegExp, FeeKind][] = [
  [/\b(delivery|deliver)\b/, "delivery"],
  [/\b(platform)\b/, "platform"],
  [/\b(handling)\b/, "handling"],
  [/\b(convenience|booking|service)\b/, "convenience"],
  [/\b(packaging|packing|package)\b/, "packaging"],
  [/\b(small cart|small order|low order)\b/, "small cart"],
  [/\b(surge|rain|late night|peak)\b/, "surge"],
];

const FEE_WORD = /\b(fee|fees|charge|charges|chaarj|tax)\b/;

/** First app named anywhere in the utterance, used to label fees spoken without one. */
const APP_DISPLAY: Record<string, string> = {
  bookmyshow: "BookMyShow", bigbasket: "BigBasket", "bb now": "BB Now", makemytrip: "MakeMyTrip", irctc: "IRCTC",
  redbus: "RedBus", eatsure: "EatSure", magicpin: "Magicpin", cred: "CRED", ajio: "AJIO",
};

export function findApp(norm: string): string | null {
  const m = norm.match(APP_RE);
  return m ? APP_DISPLAY[m[1]] ?? titleCase(m[1]) : null;
}

export function feeKindOf(seg: string): FeeKind | null {
  for (const [re, kind] of KIND_WORDS) if (re.test(seg)) return kind;
  return null;
}

/**
 * Is this clause a fee? A specific kind ("delivery fee", "platform charge") always is.
 * A generic "fees" only counts when an app was mentioned ("college fees" is not an app fee),
 * and a bare kind word ("40 delivery") only with an app in context.
 */
export function detectFee(seg: string, app: string | null): FeeKind | null {
  const kind = feeKindOf(seg);
  const hasFeeWord = FEE_WORD.test(seg);
  if (kind && hasFeeWord) return kind;
  if (!app) return null;
  if (kind) return kind;
  if (hasFeeWord && !/\b(college|school|exam|tuition|coaching|mess|hostel|course|form|admission|semester|library)\b/.test(seg)) return "other";
  return null;
}

export const FEE_LABEL: Record<FeeKind, string> = {
  delivery: "delivery fee",
  platform: "platform fee",
  handling: "handling fee",
  convenience: "convenience fee",
  packaging: "packaging fee",
  "small cart": "small cart fee",
  surge: "surge fee",
  other: "fees",
};

export function feeDescription(app: string | null, kind: FeeKind): string {
  return `${app ?? "App"} ${FEE_LABEL[kind]}`;
}

/** Remove fee words so they don't end up in descriptions. */
export function stripFeeWords(seg: string): string {
  let s = seg.replace(FEE_WORD, " ");
  for (const [re] of KIND_WORDS) s = s.replace(re, " ");
  return s.replace(/\s+/g, " ").trim();
}

const INCLUDED_RE = /(\d+(?:\.\d+)?)\s+(?:jisme|jismein|jisme se|including|incl|inclusive of|with|mein se|me se)\s+(\d+(?:\.\d+)?)\s+((?:[a-z]+\s+)?)(?:ka\s+|ki\s+)?(fee|fees|charge|charges)\b/;

/** "320 jisme 45 fees" → total 320, of which 45 were fees. */
export function findIncludedFee(seg: string): { total: number; fee: number; kind: FeeKind; rest: string } | null {
  const m = seg.match(INCLUDED_RE);
  if (!m) return null;
  const total = Number(m[1]);
  const fee = Number(m[2]);
  if (!(fee > 0 && fee < total)) return null;
  const kind = feeKindOf(m[3] ?? "") ?? "other";
  return { total, fee, kind, rest: seg.replace(m[0], String(total - fee)) };
}
