import type { PaymentMode } from "../../../shared/index";

// Ordered: more specific phrases first. Matched against the normalized, space-separated text.
const RULES: [RegExp, PaymentMode][] = [
  [/\b(credit card|credit|cc)\b/, "Credit Card"],
  [/\b(debit card|debit|atm card)\b/, "Debit Card"],
  [/\b(bank transfer|neft|imps|rtgs|net banking|netbanking|transfer|bank se)\b/, "Bank Transfer"],
  [/\b(upi|gpay|g pay|google pay|phonepe|phone pe|paytm|bhim|scan|qr|online|cred)\b/, "UPI"],
  [/\b(cash|nakad|naqad|kesh|khulle|nagad|cash me|haath se)\b/, "Cash"],
  [/\b(card)\b/, "Debit Card"],
];

export interface PaymentHit {
  mode: PaymentMode;
  phrase: string;
  /** "sab cash" / "all upi": applies to every item in the utterance */
  all: boolean;
}

export function findPaymentMode(text: string): PaymentHit | null {
  for (const [re, mode] of RULES) {
    const m = text.match(re);
    if (m) {
      const before = text.slice(0, m.index).trim().split(/\s+/).pop() ?? "";
      return { mode, phrase: m[0], all: /^(sab|sabhi|all|saare|sare|everything|baaki)$/.test(before) };
    }
  }
  return null;
}

export function stripPaymentMode(text: string): string {
  let out = text;
  for (const [re] of RULES) out = out.replace(new RegExp(re.source, "g"), " ");
  return out.replace(/\s+/g, " ").trim();
}
