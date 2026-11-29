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

export const FEE_KINDS = ["delivery", "platform", "handling", "convenience", "packaging", "small cart", "surge", "other"] as const;
export type FeeKind = (typeof FEE_KINDS)[number];

/** Fee X-ray: a hidden charge on an app order, logged separately from the order itself. */
export interface Fee {
  kind: FeeKind;
  app: string;
}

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
  fee?: Fee;
  confidence: number; // 0..1
}

/** Things the user can ask for by voice that change existing data. Always confirmed first. */
export type PendingAction =
  | { type: "undo"; batchId: string; label: string; count: number }
  | { type: "settle"; person: string; direction: "lent" | "borrowed"; amount: number; outstanding: number };

/** Asked right after saving a "Want": "Plan tha ya mann kiya?" */
export interface FollowUp {
  type: "planned";
  ids: string[];
}

export type ParseResult =
  | { type: "entries"; items: ParsedItem[]; reply: string; source: "ai" | "rules"; transcript: string }
  | { type: "query"; reply: string; total: number; matches: Expense[]; source: "rules"; transcript: string }
  | { type: "action"; action: PendingAction; reply: string; source: "rules"; transcript: string }
  | { type: "empty" | "unknown"; reply: string; source: "rules"; transcript: string };

export type CommandAction = "save" | "cancel" | "edit" | "unknown";

export interface CommandResult {
  action: CommandAction;
  items: ParsedItem[];
  reply: string;
  pendingAction?: PendingAction;
  followUp?: FollowUp;
  summary?: Summary;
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
  fee?: Fee;
  batchId?: string;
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
  askImpulse: boolean; // ask "Plan tha ya mann kiya?" after saving a Want
}

export interface FeeXray {
  month: number; // total app fees this month
  count: number;
  appSpend: number; // orders + fees on apps that charged fees
  percent: number | null; // fees as % of that app spend
  byApp: { app: string; amount: number }[];
  byKind: { kind: FeeKind; amount: number }[];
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
  fees: FeeXray;
}

export interface Health {
  ok: boolean;
  ai: "on" | "off";
  db: "up" | "down";
  appName: string;
}
