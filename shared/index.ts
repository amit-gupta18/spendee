// Single source of truth shared by client and server.
// The product name is not final: change it here and it updates the UI,
// spoken replies and API responses everywhere.
export const APP_NAME = "Munshi";
export const APP_TAGLINE = "Bolo, aur hisaab ho gaya.";

export const PAYMENT_MODES = ["UPI", "Cash", "Credit Card", "Debit Card", "Bank Transfer"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const CATEGORIES = [
  "Life Infrastructure",
  "Performance & Growth",
  "Future Me",
  "Relationships & Generosity",
  "Lifestyle Enjoyment",
] as const;
export type Category = (typeof CATEGORIES)[number];

export type SpendType = "Need" | "Want" | "Saving";

export const CATEGORY_TYPE: Record<Category, SpendType> = {
  "Life Infrastructure": "Need",
  "Performance & Growth": "Need",
  "Future Me": "Saving",
  "Relationships & Generosity": "Want",
  "Lifestyle Enjoyment": "Want",
};

export type ReplyLanguage = "hinglish" | "english";

export interface Split {
  total: number;
  people: number;
  paidByMe: boolean;
}

/** One thing the parser understood from an utterance. */
export interface ParsedItem {
  kind: "expense" | "loan";
  description: string;
  amount: number | null; // null = not heard, must ask
  paymentMode: PaymentMode | null;
  paymentModeGuessed: boolean; // true when filled from "last used" (highlight in UI)
  category: Category;
  type: SpendType;
  date: string; // YYYY-MM-DD (local date, Asia/Kolkata by default)
  split?: Split;
  person?: string; // loans
  direction?: "lent" | "borrowed"; // loans
  planned?: boolean | null; // impulse vs planned (null = not asked)
  suspicious?: boolean; // big amount, needs a double check
  confidence: number; // 0..1
}

export type ParseResult =
  | { type: "entries"; items: ParsedItem[]; reply: string; source: "ai" | "rules"; transcript: string }
  | { type: "query"; reply: string; total: number; matches: Expense[]; source: "rules"; transcript: string }
  | { type: "empty" | "unknown"; reply: string; source: "rules"; transcript: string };

export type CommandAction = "save" | "cancel" | "edit" | "unknown";

export interface CommandResult {
  action: CommandAction;
  items: ParsedItem[];
  reply: string;
}

export interface Expense {
  _id: string;
  date: string;
  description: string;
  amount: number;
  paymentMode: PaymentMode;
  category: Category;
  type: SpendType;
  split?: Split;
  planned?: boolean | null;
  rawTranscript?: string;
  createdAt: string;
}

export interface Loan {
  _id: string;
  person: string;
  amount: number;
  direction: "lent" | "borrowed";
  date: string;
  settled: boolean;
  note?: string;
}

export interface Settings {
  weeklyLimit: number;
  replyLanguage: ReplyLanguage;
  speechLang: "en-IN" | "hi-IN";
  voiceOut: "browser" | "openai";
}

export interface Summary {
  today: number;
  week: number;
  month: number;
  weeklyLimit: number;
  weekPercent: number;
  byType: Record<SpendType, number>; // this month
  byCategory: { category: Category; amount: number }[]; // this month
  owedToMe: number;
  iOwe: number;
  impulsePercent: number | null; // of entries tagged planned/impulse this month
  last7Days: { date: string; amount: number }[];
}

export interface Health {
  ok: boolean;
  ai: "on" | "off";
  db: "up" | "down";
  appName: string;
}
