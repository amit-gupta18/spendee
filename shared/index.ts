// Single source of truth shared by client and server.
// The product name is not final: change it here and it updates the UI,
// spoken replies and API responses everywhere.
export const APP_NAME = "Munshi";
export const APP_TAGLINE = "Bolo, aur hisaab ho gaya.";
export const APP_TAGLINE_EN = "Just say it. Your expenses, tracked.";

// The "Try:" chips on Home. English-first; each one is checked against the rule parser and router
// in server/tests/ask.test.ts, so they all work with no OpenAI key.
export const EXAMPLE_PHRASES = [
  "Momos 200 UPI",
  "Chai 20, samosa 30, auto 80, all cash",
  "Swiggy 249 yesterday",
  "Dinner 900, three of us, I paid",
  "Lent Rahul 500",
  "Swiggy 249, delivery fee 30, platform fee 10",
  "How much on food this week?",
  "Where can I save?",
  "How much by month end?",
  "Undo the last one",
];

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
  | { type: "settle"; person: string; direction: "lent" | "borrowed"; amount: number; outstanding: number }
  // "Save 50000 for a Goa trip by June"
  | { type: "goal-new"; name: string; target: number; deadline: string | null }
  // "Put 2000 in Goa trip": adds to the goal's saved amount
  | { type: "goal-add"; goalId: string; name: string; amount: number; saved: number; target: number }
  // "My salary is 40000", "I'm a student", "Payday is the 1st"
  | { type: "profile"; patch: ProfilePatch };

/** Asked right after saving a "Want": "Plan tha ya mann kiya?" */
export interface FollowUp {
  type: "planned";
  ids: string[];
}

export type ParseResult =
  | { type: "entries"; items: ParsedItem[]; reply: string; source: "ai" | "rules"; transcript: string }
  | { type: "query"; reply: string; total: number; matches: Expense[]; source: "ai" | "rules"; transcript: string }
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

export const LIFE_STAGES = ["student", "fresher", "professional"] as const;
export type LifeStage = (typeof LIFE_STAGES)[number];

/** Who the user is. Every field is optional: Munshi works without it and adapts when it's there. */
export interface Profile {
  lifeStage: LifeStage | null;
  monthlyIncome: number | null; // allowance or salary, ₹ per month
  payday: number | null; // day of the month the money arrives, 1–31
}
export type ProfilePatch = Partial<Profile>;

/** A savings goal: "Goa trip, ₹50,000 by June". */
export interface Goal {
  _id: string;
  name: string;
  target: number; // ₹
  saved: number; // ₹ put aside so far
  deadline: string | null; // YYYY-MM-DD
  createdAt: string;
}

export interface Settings extends Profile {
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

/** A text the server already wrote in both reply languages. */
export interface Bilingual {
  hinglish: string;
  english: string;
}

export interface ItemTotal {
  name: string;
  count: number;
  total: number;
}

/** One way to spend less. `monthly` is an ESTIMATE in ₹/month, computed from the user's own entries. */
export interface SavingsLever {
  kind: "fees" | "impulse" | "lifestyle" | "repeat";
  monthly: number; // estimated ₹ saved per month
  basis: number; // the ₹ the estimate is taken from (last 30 days, or the excess over last month)
  share: number; // fraction of `basis` assumed avoidable (1, 0.5, 0.3 …)
  title: Bilingual;
}

/** Forward-looking numbers and "where did it go", from GET /api/insights. All ₹ amounts are rounded. */
export interface Insights {
  today: string;
  forecast: {
    monthToDate: number;
    entriesThisMonth: number;
    daysElapsed: number;
    daysInMonth: number;
    dailyPace: number; // month-to-date ÷ days elapsed (one-offs excluded)
    recentDailyPace: number; // last 7 days ÷ 7 (one-offs excluded)
    oneOffs: number; // entries ≥ ₹5,000 this month: counted once, never extrapolated
    simpleProjection: number;
    projectedMonthEnd: number;
    lastMonthTotal: number;
    lastMonthToDate: number; // last month up to the same day, for a fair comparison
    week: {
      spent: number;
      projected: number;
      limit: number;
      willCross: boolean;
      crossedAlready: boolean;
      crossDate: string | null; // YYYY-MM-DD the limit is (or was) crossed, if within this week
    };
  };
  where: {
    byCategory: { category: Category; amount: number }[];
    byType: Record<SpendType, number>;
    topItems: ItemTotal[]; // this month, top 5 items / merchants by total
    smallRepeats: { count: number; total: number; items: ItemTotal[] }; // ≤ ₹100 spends repeated 3+ times
  };
  levers: SavingsLever[]; // sorted by `monthly`, ₹0 levers dropped
  loans: {
    owedToMe: number;
    iOwe: number;
    owedBy: { person: string; amount: number }[]; // people who owe you, top 3
    owe: { person: string; amount: number }[]; // people you owe, top 3
  };
  profile: ProfileInsights;
  goals: GoalPlan[];
  tips: Bilingual[]; // tuned to the life stage, at most 3
}

/** Numbers that need the profile. Each is null when the income (or what it needs) is unknown. */
export interface ProfileInsights extends Profile {
  savingsRate: number | null; // (income − projected month spend) ÷ income, e.g. 0.18 = 18%
  incomeLeft: number | null; // income − projected month spend (negative = overshoot)
  goalsPerMonth: number; // Σ required ₹/month across active goals
  suggestedWeeklyLimit: number | null; // (income − goalsPerMonth) × 12 ÷ 52, rounded down to ₹50
}

export type GoalStatus = "done" | "on-track" | "behind" | "no-deadline" | "unknown";

/** A goal plus what it takes to reach it. */
export interface GoalPlan {
  id: string;
  name: string;
  target: number;
  saved: number;
  remaining: number; // target − saved, never below 0
  percent: number; // saved ÷ target, 0–100
  deadline: string | null;
  monthsLeft: number | null; // paydays (or 1sts) left before the deadline, at least 1
  perMonth: number | null; // remaining ÷ monthsLeft
  pace: number | null; // ₹/month available for this goal at the current pace
  status: GoalStatus;
  shortBy: number; // perMonth − pace when behind, else 0
}

export type AskKind = "forecast" | "save" | "where" | "compare" | "goals" | "overview";

/** POST /api/ask */
export interface AskResult {
  reply: string;
  kind: AskKind;
  total: number; // the headline ₹ number for the answer card
  source: "ai" | "rules";
}

export interface Health {
  ok: boolean;
  ai: "on" | "off";
  db: "up" | "down";
  appName: string;
}
