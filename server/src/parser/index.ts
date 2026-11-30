import type { Fee, ParsedItem, PaymentMode } from "../../../shared/index";
import { LARGE_AMOUNT } from "../config";
import { categorize } from "./categories";
import { findDate } from "./dates";
import { detectFee, feeDescription, findApp, findIncludedFee } from "./fees";
import { normalize, segments, STOPWORDS, titleCase } from "./normalize";
import { QUANTITY_UNITS } from "./numbers";
import { findPaymentMode, stripPaymentMode } from "./payment";
import { findLoan, findPlanned, findSplit } from "./splitLoan";

export interface ParseContext {
  today: string; // YYYY-MM-DD
  lastMode?: PaymentMode | null;
  avgAmount?: number | null; // average expense amount, for "10x average" checks
}

interface Draft {
  description: string;
  amount: number | null;
  mode: PaymentMode | null;
  date: string | null;
  segIndex: number;
  loan?: { direction: "lent" | "borrowed"; person: string };
  planned: boolean | null;
  fee?: Fee;
}

const isNum = (t: string) => /^\d+(\.\d+)?$/.test(t);
const contentWords = (tokens: string[]) => tokens.filter((t) => !isNum(t) && !STOPWORDS.has(t) && t.length > 0);
const isContent = (t?: string) => !!t && !isNum(t) && !STOPWORDS.has(t);

/**
 * Quantities are not prices: "2 kg aloo 60" → "aloo 60", "paneer 250 grams 90" → "paneer 90",
 * "2 samose 30" → "samose 30" (a small count right before an item that has its own price later).
 */
function dropQuantities(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (isNum(t) && QUANTITY_UNITS.has(tokens[i + 1] ?? "")) {
      i++; // skip the unit too
      continue;
    }
    const n = Number(t);
    const isCount =
      isNum(t) && Number.isInteger(n) && n >= 1 && n <= 12 &&
      !isContent(out[out.length - 1]) && isContent(tokens[i + 1]) && tokens.slice(i + 2).some(isNum);
    if (!isCount) out.push(t);
  }
  return out;
}

/**
 * Rule-based Hinglish parser. Works with no API key and no network.
 * Returns one ParsedItem per expense/loan heard, in spoken order.
 */
export function parseRules(text: string, ctx: ParseContext): ParsedItem[] {
  const norm = normalize(text);
  if (!norm) return [];

  const drafts: Draft[] = [];
  let globalMode: PaymentMode | null = null;
  let allMode: PaymentMode | null = null;
  let globalDate: string | null = null;
  let globalPlanned: boolean | null = null;
  const split: { people?: number; paidByMe?: boolean; payer?: string; segIndex?: number } = {};
  const contextApp = findApp(norm);
  // Who a fee belongs to: the app named in the utterance, else the item spoken just before it.
  const feeOwner = (seg: string) => findApp(seg) ?? contextApp ?? [...drafts].reverse().find((d) => !d.fee && !d.loan && d.description)?.description ?? null;

  segments(norm).forEach((rawSeg, segIndex) => {
    let seg = rawSeg;

    // 1. split info ("teen log the", "maine pay kiya")
    const sp = findSplit(seg);
    if (sp.people) {
      split.people = sp.people;
      split.segIndex = segIndex;
    }
    if (sp.paidByMe !== undefined) {
      split.paidByMe = sp.paidByMe;
      split.payer = sp.payer;
    }
    seg = sp.rest;

    // 2. impulse vs planned
    const pl = findPlanned(seg);
    seg = pl.rest;

    // 3. date
    let tokens = seg.split(" ").filter(Boolean);
    const dh = findDate(tokens, ctx.today);
    let segDate: string | null = null;
    if (dh) {
      segDate = dh.date;
      tokens = tokens.filter((_, i) => !dh.used.includes(i));
    }
    seg = tokens.join(" ");

    // 4. payment mode
    const pm = findPaymentMode(seg);
    if (pm) seg = stripPaymentMode(seg);

    // 5. loan
    const loan = findLoan(seg);
    if (loan) seg = loan.rest;

    // 6. fee included in a total: "zepto 320 jisme 45 fees"
    const included = loan ? null : findIncludedFee(seg);
    if (included) seg = included.rest;

    tokens = dropQuantities(seg.split(" ").filter(Boolean));
    const amountIdx = tokens.map((t, i) => (isNum(t) ? i : -1)).filter((i) => i >= 0);

    if (amountIdx.length === 0) {
      const words = contentWords(tokens);
      // Clause with no amount: either a modifier ("sab cash", "kal") or an item missing its amount ("momos").
      if (segDate && !globalDate) globalDate = segDate;
      if (pl.planned !== null) globalPlanned = pl.planned;
      if (pm) {
        if (pm.all || words.length === 0) allMode = pm.mode;
        else globalMode = pm.mode;
      }
      const feeKind = words.length > 0 && !loan ? detectFee(seg, contextApp) : null;
      if (feeKind) {
        const app = feeOwner(seg);
        drafts.push({ description: feeDescription(app, feeKind), amount: null, mode: pm?.mode ?? null, date: segDate, segIndex, planned: null, fee: { kind: feeKind, app: app ?? "Other" } });
      } else if (words.length > 0 && !loan) {
        drafts.push({ description: titleCase(words.join(" ")), amount: null, mode: pm?.mode ?? null, date: segDate, segIndex, planned: pl.planned });
      } else if (loan) {
        drafts.push({ description: "", amount: null, mode: null, date: segDate, segIndex, loan, planned: null });
      }
      return;
    }

    if (segDate && !globalDate) globalDate = segDate;

    // Group words around numbers. "chai 20 samosa 30" → prefix mode; "200 ka momos" → suffix mode.
    const chunks: string[][] = [];
    let start = 0;
    for (const idx of amountIdx) {
      chunks.push(tokens.slice(start, idx));
      start = idx + 1;
    }
    chunks.push(tokens.slice(start));
    const prefixMode = contentWords(chunks[0]).length > 0 || contentWords(chunks[chunks.length - 1]).length === 0;

    const segStart = drafts.length;
    amountIdx.forEach((idx, k) => {
      let chunk = prefixMode ? chunks[k] : chunks[k + 1];
      let words = contentWords(chunk);
      // trailing description after the last number in prefix mode ("chai 20 samosa 30 wala nashta") is ignored
      if (prefixMode && k === amountIdx.length - 1 && words.length === 0) {
        chunk = chunks[k + 1];
        words = contentWords(chunk);
      }
      const feeKind = loan ? null : detectFee(chunk.join(" "), contextApp);
      const feeApp = feeKind ? feeOwner(chunk.join(" ")) : null;
      drafts.push({
        description: feeKind ? feeDescription(feeApp, feeKind) : titleCase(words.join(" ")),
        fee: feeKind ? { kind: feeKind, app: feeApp ?? "Other" } : undefined,
        amount: Number(tokens[idx]),
        mode: pm && !pm.all ? pm.mode : null,
        date: segDate,
        segIndex,
        loan: loan ? { direction: loan.direction, person: loan.person } : undefined,
        planned: pl.planned,
      });
    });
    if (included) {
      const owner = drafts[segStart];
      const app = findApp(rawSeg) ?? contextApp ?? owner?.description ?? null;
      drafts.push({
        description: feeDescription(app, included.kind),
        amount: included.fee,
        mode: owner?.mode ?? null,
        date: segDate,
        segIndex,
        planned: null,
        fee: { kind: included.kind, app: app ?? "Other" },
      });
    }
    if (pm?.all) allMode = pm.mode;
    // A mode spoken once in a multi-item clause applies to all of its items.
  });

  // Apply split to the right item: same clause as the people count, else the only/last priced item.
  let splitTarget: Draft | undefined;
  if (split.people) {
    const priced = drafts.filter((d) => d.amount !== null && !d.loan && !d.fee);
    splitTarget = priced.find((d) => d.segIndex === split.segIndex) ?? priced[priced.length - 1];
  }

  return drafts.map((d): ParsedItem => {
    const explicitMode = d.mode ?? allMode ?? globalMode;
    const paymentMode = explicitMode ?? ctx.lastMode ?? "UPI";
    const date = d.date ?? globalDate ?? ctx.today;
    const planned = d.planned ?? globalPlanned;

    if (d.loan) {
      return {
        kind: "loan",
        description: d.loan.direction === "lent" ? `Udhaar diya: ${d.loan.person}` : `Udhaar liya: ${d.loan.person}`,
        amount: d.amount,
        paymentMode,
        paymentModeGuessed: !explicitMode,
        category: "Relationships & Generosity",
        type: "Want",
        date,
        person: d.loan.person,
        direction: d.loan.direction,
        planned: null,
        confidence: d.amount === null ? 0.4 : d.loan.person === "Someone" ? 0.6 : 0.9,
      };
    }

    const description = d.description || "Kharcha";
    // A fee belongs to the same bucket as the order it was charged on.
    const cat = d.fee ? categorize(d.fee.app) : categorize(description);
    let amount = d.amount;
    let itemSplit: ParsedItem["split"];
    if (d === splitTarget && amount !== null && split.people) {
      itemSplit = { total: amount, people: split.people, paidByMe: split.paidByMe ?? true };
      amount = Math.round(amount / split.people);
    }

    let confidence = 0.95;
    if (amount === null) confidence = 0.4;
    if (!d.description) confidence -= 0.35;
    if (!cat.matched && !d.fee) confidence -= 0.15;

    return {
      kind: "expense",
      description,
      amount,
      paymentMode,
      paymentModeGuessed: !explicitMode,
      category: cat.category,
      type: cat.type,
      date,
      split: itemSplit,
      planned: d.fee ? null : planned,
      fee: d.fee,
      suspicious: isSuspicious(itemSplit?.total ?? amount, ctx.avgAmount),
      confidence: Math.max(0.1, Math.round(confidence * 100) / 100),
    };
  });
}

export function isSuspicious(amount: number | null, avg?: number | null): boolean {
  if (amount === null) return false;
  if (amount > LARGE_AMOUNT) return true;
  return !!avg && avg > 0 && amount >= 10 * avg && amount >= 1000;
}

export { normalize } from "./normalize";
