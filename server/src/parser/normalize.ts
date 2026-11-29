import { applySelfCorrection, normalizeDigitForms, wordsToDigits } from "./numbers";

const FILLERS = /\b(umm+|um+|uhh*|uh+|hmm+|haan toh|matlab|basically|you know|like|accha|acha|achha|achcha|yaar|toh|so yeah|actually|okay so|ok so)\b/g;
const CURRENCY = /\b(rupaye|rupaiye|rupees|rupee|rupay|rupiya|rupya|rupe|rs|inr|bucks|ka rupaya)\b/g;

// Chrome returns Devanagari when the speech language is hi-IN. Map the words that matter
// (numbers, dates, modes, yes/no, loan words) to the Roman forms the parser knows.
const DEVANAGARI: Record<string, string> = {
  "एक": "ek", "दो": "do", "तीन": "teen", "चार": "char", "पांच": "paanch", "पाँच": "paanch", "छह": "chhe", "छः": "chhe",
  "सात": "saat", "आठ": "aath", "नौ": "nau", "दस": "das", "बीस": "bees", "पच्चीस": "pachis", "तीस": "tees",
  "चालीस": "chalis", "पचास": "pachas", "साठ": "saath", "सत्तर": "sattar", "अस्सी": "assi", "नब्बे": "nabbe",
  "सौ": "sau", "हज़ार": "hazaar", "हजार": "hazaar", "लाख": "lakh", "डेढ़": "dedh", "डेढ": "dedh", "ढाई": "dhai",
  "साढ़े": "sade", "साढे": "sade", "सवा": "sava", "पौने": "paune",
  "आज": "aaj", "कल": "kal", "परसों": "parso", "दिन": "din", "पहले": "pehle",
  "कैश": "cash", "नकद": "cash", "नक़द": "cash", "यूपीआई": "upi", "कार्ड": "card",
  "हाँ": "haan", "हां": "haan", "हा": "haan", "जी": "ji", "नहीं": "nahi", "नही": "nahi", "ठीक": "theek",
  "उधार": "udhaar", "को": "ko", "से": "se", "ने": "ne", "दिए": "diye", "दिया": "diya", "लिए": "liye", "लिया": "liya",
  "लोग": "log", "मैंने": "maine", "पे": "pe", "पर": "par", "का": "ka", "के": "ke", "की": "ki", "में": "mein", "था": "tha",
  "रुपये": "rupaye", "रुपए": "rupaye", "रूपये": "rupaye", "और": "aur",
};

function romanizeDevanagari(s: string): string {
  if (!/[\u0900-\u097F]/.test(s)) return s;
  return s
    .replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .split(/(\s+|,)/)
    .map((t) => DEVANAGARI[t] ?? t)
    .join("");
}

/**
 * Lowercase, separate punctuation into " , " tokens, turn spoken numbers into digits,
 * resolve self-corrections and drop fillers. Output is a single-space-separated string.
 */
export function normalize(raw: string): string {
  let s = ` ${romanizeDevanagari(raw).toLowerCase()} `;
  s = s.replace(/₹\s*/g, " ").replace(/\brs\.\s*/g, " ");
  s = s.replace(/\bu\s?\.?\s?p\s?\.?\s?i\b/g, "upi").replace(/\bg-?pay\b/g, "gpay");
  s = s.replace(/[।॥]/g, ","); // Devanagari danda
  s = normalizeDigitForms(s);
  s = s.replace(/&/g, " aur ").replace(/(\d)\s*\/-/g, "$1 ").replace(/[-_/]/g, " ");
  s = s.replace(/\.(?!\d)/g, " , ").replace(/[!?;:"()[\]{}]/g, " , ").replace(/,/g, " , ");
  s = s.replace(/\s+/g, " ").trim();
  s = wordsToDigits(s);
  s = applySelfCorrection(s);
  s = s.replace(FILLERS, " ").replace(CURRENCY, " ");
  s = s.replace(/\s+/g, " ").replace(/(, )+/g, ", ").replace(/^[ ,]+|[ ,]+$/g, "");
  return s;
}

// Words that carry no item meaning. Removed when building descriptions.
export const STOPWORDS = new Set(
  (
    "pe par per ka ke ki ko mein me mai main se diye diya di de dena liya liye li lene kiya kiye kia kiyaa tha thi the hai hain " +
    "hua hue hui gaya gaye gayi gya kharch kharcha kharche spent spend paid pay payed for on a an of in at via through " +
    "by using with maine mene meine humne hamne and aur sab sabhi saare sare all total bas abhi wala wali wale lagaye lage laga " +
    "kar karke karo kiye gave give bought buy kharida kharidi kharide i my me some around approx approximately lagbhag almost just only " +
    "sirf ji hi bhi rupees is it was were that this ye yeh wo woh vo usme uska apna mera meri mere hamara total amount " +
    "add log entry likho likh daal daalo note save karna hai please plz pls na to tak waala waale"
  )
    .split(/\s+/)
    .filter(Boolean),
);

export const titleCase = (s: string) =>
  s
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

/** Split an utterance into clauses on commas and spoken joiners ("aur", "and", "phir"). */
export function segments(norm: string): string[] {
  return norm
    .split(/\s*,\s*|\s+(?:aur|and|plus|phir|fir|then|also|uske baad|uske bad|after that)\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
