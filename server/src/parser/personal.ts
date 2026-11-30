import type { LifeStage, ProfilePatch } from "../../../shared/index";
import { addDays } from "./dates";
import { normalize, titleCase } from "./normalize";

// Personal set-up by voice, English and Hinglish. Everything here is confirmed before it is saved.
//   "Save 50000 for a Goa trip by June" / "Goa trip ke liye June tak 50000 bachana hai"  → new goal
//   "Put 2000 in Goa trip" / "Goa trip mein 2000 daalo"                                  → add to a goal
//   "My salary is 40000" / "Meri salary 40000 hai" / "I get 8000 pocket money a month"    → monthly income
//   "I'm a student" / "Main fresher hoon" / "I'm a working professional"                 → life stage
//   "My payday is the 1st" / "Salary 5 tarikh ko aati hai"                                 → payday
// Ordinary entries never match: "momos 200", "salary se 500 ka recharge", "SIP 500 bachat ke liye".

export type DetectedPersonal =
  | { type: "goal-new"; name: string; target: number; deadline: string | null }
  | { type: "goal-add"; name: string; amount: number }
  | { type: "profile"; patch: ProfilePatch };

const N = "(\\d+(?:\\.\\d+)?)";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_RE = /^(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)$/;

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-based
const endOfMonth = (y: number, m: number) => `${y}-${pad(m)}-${pad(lastDay(y, m))}`;

/** Same day N months later, clamped to the month's last day. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const idx = y * 12 + (m - 1) + months;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  return `${ny}-${pad(nm)}-${pad(Math.min(d, lastDay(ny, nm)))}`;
}

/**
 * A goal deadline from words: "june" / "june 2027" → the last day of the next June,
 * "6 months" / "6 mahine" → six months from today, "next month" / "agle mahine" → the end of next month,
 * "year end" / "saal ke end" → 31 December. Returns null when nothing matches.
 */
export function parseDeadline(phrase: string, today: string): string | null {
  const s = phrase.trim();
  if (!s) return null;
  const [ty, tm] = today.split("-").map(Number);
  const tokens = s.split(" ");
  const mi = tokens.findIndex((t) => MONTH_RE.test(t));
  if (mi >= 0) {
    const m = MONTHS.findIndex((name) => name.startsWith(tokens[mi].slice(0, 3))) + 1;
    const yearTok = tokens.find((t) => /^20\d\d$/.test(t));
    const y = yearTok ? Number(yearTok) : m >= tm ? ty : ty + 1;
    return endOfMonth(y, m);
  }
  const months = s.match(/\b(\d+) (months?|mahine|mahino|mahina|mahinon)\b/);
  if (months) return addMonths(today, Number(months[1]));
  const years = s.match(/\b(\d+) (years?|saal)\b/);
  if (years) return addMonths(today, 12 * Number(years[1]));
  if (/\b(next|agle|agla) (month|mahine|mahina)\b/.test(s)) {
    const next = addMonths(`${ty}-${pad(tm)}-01`, 1);
    return endOfMonth(Number(next.slice(0, 4)), Number(next.slice(5, 7)));
  }
  if (/\b(next|agle|agla) (year|saal)\b/.test(s)) return addMonths(today, 12);
  if (/\b(year end|end of (the )?year|saal ke (end|aakhir|akhir)|saal khatam)\b/.test(s)) return `${ty}-12-31`;
  if (/\b(next|agle|agla) (week|hafte|hafta)\b/.test(s)) return addDays(today, 7);
  return null;
}

// Words around a goal name that are not part of it.
const NAME_NOISE = new Set(["a", "an", "the", "my", "mera", "meri", "mere", "apna", "apni", "apne", "new", "naya", "nayi", "goal", "goals", "fund", "wala", "wali", "wale", "ke", "ka", "ki", "liye", "for", "of"]);

export function cleanGoalName(words: string): string {
  const kept = words.split(" ").filter((w) => w && !NAME_NOISE.has(w) && !/^\d/.test(w));
  return titleCase(kept.join(" ")).slice(0, 60);
}

/** Lowercase key for matching a spoken goal name against saved ones ("my goa trip goal" ~ "Goa Trip"). */
export const goalKey = (name: string) => cleanGoalName(normalize(name)).toLowerCase();

const SAVE_VERB = "(?:save|save up|saving|collect|set aside|put aside|keep aside|start saving)";
const HI_SAVE_VERB = "(?:bachana|bachane|bachaana|bachaane|bachaunga|bachaungi|save karna|save karne|save karunga|save karungi|jodna|jodne|jama karna|jama karne)";
const AUX = "(?: hai| hain| he| h| chahta hoon| chahti hoon| chahta hu| chahti hu| hoga| padega)?";

function goalNew(s: string, today: string): DetectedPersonal | null {
  // English: "(i want to) save 50000 for a goa trip (by june)", "new goal 50000 for a bike in 6 months"
  let m = s.match(new RegExp(`^(?:i (?:want|need|have|plan|would like) to |i wanna |help me |let's |lets |please )?(?:${SAVE_VERB}|(?:new |set (?:a |up a )?|create (?:a )?|add (?:a )?|make (?:a )?)?goal(?: of| to save)?) ${N} (?:for|towards|to buy|to get|for buying) (.+)$`));
  if (m) {
    const target = Number(m[1]);
    let rest = m[2];
    let deadline: string | null = null;
    const dl = rest.match(/ (?:by|before|till|until|in|within) (.+)$/);
    if (dl) {
      deadline = parseDeadline(dl[1], today);
      if (deadline) rest = rest.slice(0, dl.index);
    }
    const name = cleanGoalName(rest);
    return name && target > 0 ? { type: "goal-new", name, target, deadline } : null;
  }
  // English, name first: "new goal goa trip 50000 by june", "goal , laptop 60000"
  m = s.match(new RegExp(`^(?:new |set (?:a |up a )?|create (?:a )?|add (?:a )?)?goal (?:, )?([a-z][a-z ]*?) ${N}(?: (?:by|before|till|until|in|within) (.+))?$`));
  if (m) {
    const name = cleanGoalName(m[1]);
    const deadline = m[3] ? parseDeadline(m[3], today) : null;
    return name ? { type: "goal-new", name, target: Number(m[2]), deadline } : null;
  }
  // Hinglish: "goa trip ke liye (june tak) 50000 bachana hai", "50000 bachana hai goa trip ke liye june tak"
  m = s.match(new RegExp(`^(.+?) (?:ke liye|keliye|ke lie|ke vaaste|ke waste) (?:(.+?) (?:tak|mein|me) )?${N} ${HI_SAVE_VERB}${AUX}$`));
  if (m) {
    const name = cleanGoalName(m[1]);
    const deadline = m[2] ? parseDeadline(m[2], today) : null;
    return name ? { type: "goal-new", name, target: Number(m[3]), deadline } : null;
  }
  m = s.match(new RegExp(`^${N} ${HI_SAVE_VERB}${AUX} (.+?) (?:ke liye|keliye|ke lie)(?: (.+?) (?:tak|mein|me))?$`));
  if (m) {
    const name = cleanGoalName(m[2]);
    const deadline = m[3] ? parseDeadline(m[3], today) : null;
    return name ? { type: "goal-new", name, target: Number(m[1]), deadline } : null;
  }
  return null;
}

function goalAdd(s: string): DetectedPersonal | null {
  // English: "put 2000 in goa trip", "add 2000 to my goa trip goal", "move 500 into the laptop fund"
  let m = s.match(new RegExp(`^(?:put|add|move|transfer|deposit|keep|set aside|put aside) ${N} (?:in|into|to|towards|toward|for) (.+)$`));
  // Hinglish: "goa trip mein 2000 daalo", "goa trip goal mein 2000 add karo"
  if (!m) {
    const h = s.match(new RegExp(`^(.+?) (?:mein|me|main) ${N} (?:daalo|daal do|dalo|daal diye|daale|dale|daal|jodo|jod do|jod diye|add karo|add kar do|add kiye|jama karo|jama kar do|jama kiye|rakho|rakh do|rakhe)${AUX}$`));
    if (h) m = [h[0], h[2], h[1]] as unknown as RegExpMatchArray;
  }
  if (!m) return null;
  const name = cleanGoalName(m[2]);
  const amount = Number(m[1]);
  return name && amount > 0 ? { type: "goal-add", name, amount } : null;
}

const INCOME_WORD = "(salary|income|allowance|stipend|pocket money|take home|in hand|tankhwah|tankha|kamai|pay)";
const PER_MONTH = "(?: (?:per|a|every|each|in a|har) (?:month|mahine|mahina)| monthly| pm| mahina| mahine)?";

function income(s: string): number | null {
  const pats = [
    // "my (monthly) salary is 40000 (a month)", "my pocket money is 5000"
    new RegExp(`^(?:my|our) (?:monthly )?${INCOME_WORD}(?: is| =| of)?(?: about| around| roughly)? ${N}${PER_MONTH}$`),
    // "i earn 40000 (a month)", "i get 8000 pocket money a month", "i make 40000 per month"
    new RegExp(`^i (?:earn|make|get|receive|take home)(?: about| around)? ${N}${PER_MONTH}(?: (?:as )?(?:my )?${INCOME_WORD})?${PER_MONTH}$`),
    // "meri salary 40000 hai", "mera stipend 15000 hai", "meri salary 40000 milti hai"
    new RegExp(`^(?:meri|mera|mere|apni|hamari) (?:monthly )?${INCOME_WORD} (?:hai )?${N}(?: (?:ki|ka))?(?: hai| h| he| milti hai| milta hai| aati hai| aata hai)?${PER_MONTH}$`),
    // "mujhe (har mahine) 5000 pocket money milti hai", "mujhe 40000 salary milti hai"
    new RegExp(`^mujhe(?: har mahine| monthly)? ${N} (?:ki |ka )?${INCOME_WORD} (?:milti|milta|aati|aata) hai${PER_MONTH}$`),
  ];
  for (const re of pats) {
    const m = s.match(re);
    if (!m) continue;
    const num = m.slice(1).find((g) => g !== undefined && /^\d/.test(g));
    const n = Number(num);
    if (n > 0) return n;
  }
  return null;
}

function payday(s: string): number | null {
  const m =
    s.match(/^(?:my |meri )?(?:payday|pay day|salary day|salary date)(?: is| hai)?(?: on)?(?: the)? (\d+|first|last)(?:st|nd|rd|th)?(?: of (?:every|each|the) month)?(?: hai| ko)?$/) ??
    s.match(/^i (?:get|am|m) paid on (?:the )?(\d+|first|last)(?:st|nd|rd|th)?(?: of (?:every|each|the) month)?$/) ??
    s.match(/^(?:meri )?(?:salary|pocket money|allowance|stipend) (\d+)(?: tarikh| tareekh| date) ko (?:aati|milti|aata|milta) hai$/);
  if (!m) return null;
  const d = m[1] === "first" ? 1 : m[1] === "last" ? 31 : Number(m[1]);
  return d >= 1 && d <= 31 ? d : null;
}

function lifeStage(s: string): LifeStage | null {
  if (/\d/.test(s)) return null;
  const I = "(?:i am|i'm|im|i m|main|mai|me|mein)";
  const tail = "(?: hoon| hu| hun| hai| h| abhi)?$";
  if (new RegExp(`^${I} (?:a |an |ek |abhi )?(?:college |university |school |final year |engineering |mba |phd |grad |)(?:student|studying)${tail}`).test(s)) return "student";
  if (/^(?:main|mai|me) (?:college mein |college me )?padh(?:ta|ti|ai kar(?:ta|ti)) (?:hoon|hu|hun)$/.test(s)) return "student";
  if (new RegExp(`^${I} (?:a |an |ek )?(?:fresher|new joiner|intern)${tail}`).test(s)) return "fresher";
  if (/^i (?:just |recently )?(?:started|joined|got) (?:my )?(?:first )?(?:job|working|work)$/.test(s)) return "fresher";
  if (/^(?:meri |abhi )?(?:pehli |first )?(?:job|naukri) (?:lagi|lagi hai|lag gayi|lag gayi hai|shuru hui)$/.test(s)) return "fresher";
  if (new RegExp(`^${I} (?:a |an |ek )?(?:working professional|professional|salaried|working|employee|an employee|software engineer|engineer)${tail}`).test(s)) return "professional";
  if (/^(?:main|mai) (?:job|naukri) kar(?:ta|ti) (?:hoon|hu|hun)$/.test(s)) return "professional";
  return null;
}

/** Goal or profile set-up spoken in a sentence, or null. Needs the whole utterance to be about it. */
export function detectPersonal(text: string, today: string): DetectedPersonal | null {
  const s = normalize(text).replace(/ ,/g, "").replace(/\s+/g, " ").trim();
  if (!s) return null;
  const g = goalNew(s, today) ?? goalAdd(s);
  if (g) return g;
  const inc = income(s);
  if (inc !== null) return { type: "profile", patch: { monthlyIncome: Math.round(inc) } };
  const pd = payday(s);
  if (pd !== null) return { type: "profile", patch: { payday: pd } };
  const ls = lifeStage(s);
  if (ls) return { type: "profile", patch: { lifeStage: ls } };
  return null;
}
