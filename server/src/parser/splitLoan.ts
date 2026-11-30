import { titleCase, STOPWORDS } from "./normalize";

// ---------- Splits: "Dinner 900, teen log the, maine pay kiya" ----------

// "teen log the", "3 people", "three of us" (normalized to "3 of us")
const PEOPLE_RE = /\b(\d+)\s+(?:log|logon|loge|logo|people|persons|friends|dost|jan|jane|bande|members|ppl|jaan|of us)\b/;
const SPLIT_IN_RE = /\b(?:split|divide|baanta|bata|baant)\w*\s+(?:in|into|between|among|mein|me)?\s*(\d+)\b|\b(\d+)\s+(?:mein|me|main|ways?)\s+(?:split|divide|baanta|baant)\w*\b/;
const HUM_RE = /\b(?:hum|we were|we are)\s+(\d+)\b/;
const PAID_BY_ME_RE = /\b(?:maine|mene|meine|i)\s+(?:hi\s+)?(?:pay|paid|diya|diye|kiya|bhara|bhare|bill (?:diya|bhara|pay kiya)|covered)\b(?:\s+(?:kiya|tha|thi))?/;
const PAID_BY_OTHER_RE = /\b([a-z]+)\s+ne\s+(?:pay|paid|diya|diye|bhara|bhare|bill)\b(?:\s+(?:kiya|tha|thi|diya))?|\b([a-z]+)\s+paid\b/;

export interface SplitHit {
  people?: number;
  paidByMe?: boolean;
  payer?: string;
  rest: string;
}

export function findSplit(seg: string): SplitHit {
  let rest = seg;
  const hit: SplitHit = { rest };
  const pm = rest.match(PEOPLE_RE) ?? rest.match(SPLIT_IN_RE) ?? rest.match(HUM_RE);
  if (pm) {
    const n = Number(pm[1] ?? pm[2]);
    if (n >= 2 && n <= 50) hit.people = n;
    rest = rest.replace(pm[0], " ");
  }
  const me = rest.match(PAID_BY_ME_RE);
  if (me) {
    hit.paidByMe = true;
    rest = rest.replace(me[0], " ");
  } else {
    const other = rest.match(PAID_BY_OTHER_RE);
    const name = other && (other[1] ?? other[2]);
    if (other && name && !["maine", "mene", "meine", "i", "humne"].includes(name)) {
      hit.paidByMe = false;
      hit.payer = titleCase(name);
      rest = rest.replace(other[0], " ");
    }
  }
  hit.rest = rest.replace(/\s+/g, " ").trim();
  return hit;
}

// ---------- Loans: "Rahul ko 500 udhaar diye", "Priya se 200 udhaar liye" ----------

const LOAN_RE = /\b(udhaar|udhar|udhari|udhaari|loan|lent|lend|borrow|borrowed|qarz|karz|karza|karja)\b/;

export interface LoanHit {
  direction: "lent" | "borrowed";
  person: string;
  rest: string;
}

export function findLoan(seg: string): LoanHit | null {
  if (!LOAN_RE.test(seg)) return null;
  const tokens = seg.split(" ");
  let direction: "lent" | "borrowed";
  if (/\b(borrow|borrowed)\b/.test(seg)) direction = "borrowed";
  else if (/\b(lent|lend)\b/.test(seg)) direction = "lent";
  else if (/\b(ko|to|diye|diya|di|de|gave)\b/.test(seg)) direction = "lent";
  else if (/\b(se|from|liye|liya|li|mile|mila)\b/.test(seg)) direction = "borrowed";
  else direction = "lent";

  let person = "";
  const isName = (w?: string) => !!w && /^[a-z\u0900-\u097F]+$/.test(w) && !STOPWORDS.has(w) && !LOAN_RE.test(w);
  for (let i = 0; i < tokens.length; i++) {
    if (["ko", "se", "ne"].includes(tokens[i]) && isName(tokens[i - 1])) {
      person = tokens[i - 1];
      break;
    }
    if (["to", "from"].includes(tokens[i]) && isName(tokens[i + 1])) {
      person = tokens[i + 1];
      break;
    }
  }
  if (!person) {
    const lentIdx = tokens.findIndex((t) => /^(lent|borrowed|borrow|lend)$/.test(t));
    if (lentIdx >= 0 && isName(tokens[lentIdx + 1])) person = tokens[lentIdx + 1];
  }
  const rest = tokens.filter((t) => t !== person && !LOAN_RE.test(t)).join(" ");
  return { direction, person: person ? titleCase(person) : "Someone", rest };
}

// ---------- Impulse vs planned: "plan tha" / "mann kiya" ----------

const PLANNED_RE = /\b(plan(?:ned)?\s+(?:tha|thi|kiya|kiya tha)|planned|zaroori tha|zaruri tha|zaroori|zaruri|need tha|necessary)\b/;
const IMPULSE_RE = /\b(mann kiya|man kiya|mann hua|man hua|dil kiya|impulse|aise hi|bas aise|random|craving|mood tha)\b/;

export function findPlanned(seg: string): { planned: boolean | null; rest: string } {
  const p = seg.match(PLANNED_RE);
  if (p) return { planned: true, rest: seg.replace(p[0], " ").replace(/\s+/g, " ").trim() };
  const i = seg.match(IMPULSE_RE);
  if (i) return { planned: false, rest: seg.replace(i[0], " ").replace(/\s+/g, " ").trim() };
  return { planned: null, rest: seg };
}
