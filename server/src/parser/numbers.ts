// Spoken numbers → digits. Handles Hindi/Hinglish words ("do sau", "dhai sau",
// "dedh hazaar", "pachas"), English words ("two hundred fifty"), "1.5k", "2 lakh",
// Indian digit grouping ("1,500") and mid-sentence self-correction ("200 nahi nahi 250").

const UNITS: Record<string, number> = {
  // Hindi / Hinglish (common spellings that speech engines produce)
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, paach: 5,
  chhe: 6, chhah: 6, che: 6, chha: 6, cheh: 6, saat: 7, sat: 7, aath: 8, aat: 8, nau: 9, no: 9,
  das: 10, dus: 10, gyarah: 11, gyara: 11, barah: 12, bara: 12, terah: 13, tera: 13,
  chaudah: 14, chauda: 14, pandrah: 15, pandra: 15, solah: 16, sola: 16, satrah: 17, satra: 17,
  atharah: 18, athara: 18, unnis: 19, unees: 19, bees: 20, bis: 20, ikkis: 21, bais: 22, baais: 22,
  teis: 23, chaubis: 24, pachis: 25, pachees: 25, pachchis: 25, chhabbis: 26, sattais: 27,
  athais: 28, untis: 29, tees: 30, tis: 30, paintis: 35, chalis: 40, chaalis: 40, paintalis: 45,
  pachas: 50, pachaas: 50, pachpan: 55, saath: 60, sath: 60, painsath: 65, sattar: 70, pachattar: 75,
  assi: 80, ashi: 80, pachasi: 85, nabbe: 90, nabbay: 90,
  // English
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const MULTIPLIERS: Record<string, number> = {
  sau: 100, so: 100, hundred: 100,
  hazaar: 1000, hazar: 1000, hajar: 1000, hajaar: 1000, thousand: 1000,
  lakh: 100000, lac: 100000, lakhs: 100000,
};

// Whole-value fractions: "dedh sau" = 150, "dhai hazaar" = 2500.
const FRACTIONS: Record<string, number> = { dedh: 1.5, dhai: 2.5, dhaai: 2.5, adhai: 2.5, dhaii: 2.5 };
// Modifiers on the next number: "sade teen sau" = 350, "sava do sau" = 225, "paune do sau" = 175.
const MODIFIERS: Record<string, number> = {
  sade: 0.5, saade: 0.5, saadhe: 0.5, sadhe: 0.5, sava: 0.25, sawa: 0.25, paune: -0.25, pone: -0.25,
};

/** Words that are numbers only when followed by a multiplier or a people word ("do sau", "teen log"). */
const AMBIGUOUS = new Set(["do", "teen", "tin", "sat", "saath", "sath", "ek", "nau", "no", "che", "so", "tis", "bis", "aat"]);

export const PEOPLE_WORDS = new Set([
  "log", "logon", "loge", "logo", "people", "persons", "person", "friends", "dost", "jan", "jane", "bande", "members", "ppl", "jaan",
]);

/** Words that make the number before them a quantity, not a price: "2 kg", "500 ml", "2 plate". */
export const QUANTITY_UNITS = new Set([
  "kg", "kgs", "kilo", "kilos", "g", "gm", "gms", "gram", "grams", "gramme", "grammes",
  "ml", "litre", "litres", "liter", "liters", "l", "ltr", "ltrs",
  "packet", "packets", "pkt", "piece", "pieces", "pcs", "pc", "dozen", "darjan", "plate", "plates",
]);

const isDigitToken = (t: string) => /^\d+(\.\d+)?$/.test(t);

function tokenValue(t: string): number | null {
  if (isDigitToken(t)) return Number(t);
  if (t in UNITS) return UNITS[t];
  return null;
}

/**
 * Replace runs of number words with digits. Input should already be lowercased
 * and have punctuation separated into its own tokens.
 */
export function wordsToDigits(text: string): string {
  const tokens = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let i = 0;

  while (i < tokens.length) {
    const t = tokens[i];
    const next = tokens[i + 1];
    const startsRun =
      (t in UNITS || t in FRACTIONS || t in MODIFIERS || isDigitToken(t)) &&
      !(AMBIGUOUS.has(t) && !(next && (next in MULTIPLIERS || PEOPLE_WORDS.has(next) || QUANTITY_UNITS.has(next)))) &&
      !(t in MODIFIERS && !(next && (next in UNITS || isDigitToken(next)))) &&
      !((t === "saath" || t === "sath") && ["ke", "ki", "kay"].includes(tokens[i - 1] ?? ""));

    if (!startsRun) {
      out.push(t);
      i++;
      continue;
    }

    let total = 0;
    let current = 0;
    let modifier = 0;
    let consumed = 0;
    let sawDigit = false;
    let j = i;

    for (; j < tokens.length; j++) {
      const w = tokens[j];
      const val = tokenValue(w);
      if (w in MODIFIERS && current === 0) {
        modifier = MODIFIERS[w];
      } else if (w in FRACTIONS && current === 0) {
        current = FRACTIONS[w];
      } else if (val !== null) {
        const digit = isDigitToken(w);
        if (current === 0) {
          current = val + modifier;
        } else if (!digit && !sawDigit && current % 100 === 0 && val < 100) {
          current += val; // "do sau pachas" → 250
        } else if (!digit && !sawDigit && current < 100 && current % 10 === 0 && current >= 20 && val < 10) {
          current += val; // "twenty five" → 25
        } else {
          break; // a separate number ("chai 20 30")
        }
        if (digit) sawDigit = true;
        modifier = 0;
      } else if (w in MULTIPLIERS && (current !== 0 || j > i)) {
        const m = MULTIPLIERS[w];
        if (m === 100) current = (current || 1) * 100;
        else {
          total += (current || 1) * m;
          current = 0;
        }
      } else if (w === "and" && j > i && tokens[j - 1] in MULTIPLIERS && tokens[j + 1] && tokens[j + 1] in UNITS) {
        // "two hundred and fifty"
      } else {
        break;
      }
      consumed++;
    }

    const value = total + current;
    if (consumed === 0) {
      out.push(t);
      i++;
      continue;
    }
    out.push(String(Math.round(value * 100) / 100));
    i = j;
  }
  return out.join(" ");
}

/** "1.5k" → "1500", "2 lakh" handled by wordsToDigits, "1,500" → "1500". */
export function normalizeDigitForms(text: string): string {
  return text
    .replace(/(\d{1,3})((?:,\d{2,3})+)(?![\d])/g, (m, a: string, rest: string) => {
      // Indian grouping 1,50,000 or western 1,500 – only when there is no space after the comma.
      return /^(,\d{2})*,\d{3}$/.test(rest) || /^(,\d{3})+$/.test(rest) ? a + rest.replace(/,/g, "") : m;
    })
    // "jacket 1, 200": a pause inside a thousands group. Not before "ka" ("chai 20, 200 ka momos").
    .replace(/\b(\d{1,2}),\s(\d{3})\b(?![.,]?\d)(?!\s+(?:ka|ke|ki|wala|wali|wale)\b)/g, "$1$2")
    .replace(/(\d+(?:\.\d+)?)\s?k\b/g, (_, n: string) => String(Math.round(Number(n) * 1000)))
    .replace(/(\d+(?:\.\d+)?)\s?(lakh|lac|lakhs)\b/g, (_, n: string) => String(Math.round(Number(n) * 100000)));
}

const CORRECTION = "(?:nahi|nahin|nai|na|no|not|sorry|i mean|matlab|wait|galat|oops|actually|balki)";

/** "200, nahi nahi, 250" → "250". Keeps only the last number of a corrected run. */
export function applySelfCorrection(text: string): string {
  const re = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*,?\\s*(?:${CORRECTION}\\s*,?\\s*)+(\\d+(?:\\.\\d+)?)`, "g");
  let prev = "";
  let cur = text;
  while (prev !== cur) {
    prev = cur;
    cur = cur.replace(re, "$2");
  }
  return cur;
}

export const formatINR = (n: number) =>
  "₹" + Math.round(n).toLocaleString("en-IN", { maximumFractionDigits: 0 });
