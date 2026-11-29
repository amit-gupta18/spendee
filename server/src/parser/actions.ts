import { normalize, STOPWORDS, titleCase } from "./normalize";

// Voice actions on existing data. Both are confirmed before anything changes.
//   "last wala hatao", "undo", "galti ho gayi, pichli entry delete karo"  → undo the last saved batch
//   "Rahul ne 500 wapas kar diye", "maine Priya ko 150 lauta diye"         → settle a loan

const UNDO_RE = /\b(undo|last (?:wala|wali|wale|entry|one|item)|pichla|pichli|pichhli|abhi wala|abhi wali|previous entry|galti se|galat entry|delete last|remove last)\b/;
const UNDO_VERB = /\b(undo|hatao|hata do|hata|hataa|delete|remove|mita|mitao|mita do|cancel|nikalo|galti|galat)\b/;
const SETTLE_RE = /\b(wapas|vapas|waapas|vaapas|returned|return|lauta|lautaye|lautaya|lauta diye|chuka|chukaya|chukaye|chuka diye|settle|settled|paid back|pay back|clear)\b/;
const NOT_NAME = new Set(["maine", "mene", "meine", "i", "humne", "usne", "unhone", "wapas", "vapas", "udhaar", "udhar", "paise", "paisa", "money", "back", "loan"]);

export type DetectedAction =
  | { type: "undo" }
  | { type: "settle"; person: string; direction: "lent" | "borrowed"; amount: number | null };

export function detectAction(text: string): DetectedAction | null {
  const s = normalize(text);
  if (!s) return null;
  if (s === "undo" || (UNDO_RE.test(s) && UNDO_VERB.test(s))) return { type: "undo" };

  if (SETTLE_RE.test(s)) {
    const tokens = s.split(" ");
    const isName = (w?: string) => !!w && /^[a-zऀ-ॿ]+$/.test(w) && !STOPWORDS.has(w) && !NOT_NAME.has(w) && !SETTLE_RE.test(w);
    let person = "";
    for (let i = 0; i < tokens.length && !person; i++) {
      if (["ne", "ko", "se"].includes(tokens[i]) && isName(tokens[i - 1])) person = tokens[i - 1];
      else if (["to", "from"].includes(tokens[i]) && isName(tokens[i + 1])) person = tokens[i + 1];
    }
    if (!person) {
      const first = tokens.find(isName);
      if (first && !/^\d/.test(first)) person = first;
    }
    if (!person) return null;
    // "maine ... lauta diye" / "I paid back" → I returned money I had borrowed.
    const iReturned = /\b(maine|mene|meine|i)\b/.test(s) && !/\b[a-z]+ ne\b/.test(s.replace(/\b(maine|mene|meine)\b/g, ""));
    const num = tokens.find((t) => /^\d+(\.\d+)?$/.test(t));
    return { type: "settle", person: titleCase(person), direction: iReturned ? "borrowed" : "lent", amount: num ? Number(num) : null };
  }
  return null;
}
