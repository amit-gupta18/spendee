import { applySelfCorrection, normalizeDigitForms, wordsToDigits } from "./numbers";

const FILLERS = /\b(umm+|um+|uhh*|uh+|hmm+|haan toh|matlab|basically|you know|like|accha|acha|achha|achcha|yaar|toh|so yeah|actually|okay so|ok so)\b/g;
const CURRENCY = /\b(rupaye|rupaiye|rupees|rupee|rupay|rupiya|rupya|rupe|rs|inr|bucks|ka rupaya)\b/g;

/**
 * Lowercase, separate punctuation into " , " tokens, turn spoken numbers into digits,
 * resolve self-corrections and drop fillers. Output is a single-space-separated string.
 */
export function normalize(raw: string): string {
  let s = ` ${raw.toLowerCase()} `;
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
