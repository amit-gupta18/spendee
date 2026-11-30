import type { AskKind, Insights, ReplyLanguage } from "../../../shared/index";
import { normalize } from "./normalize";
import { formatINR } from "./numbers";

// "Ask Munshi": analysis / advice / forecast questions ("Paise kahan gaye?", "Main kahan bacha sakta hoon?",
// "Month end tak kitna jayega?"). Plain totals ("is hafte kitna gaya") stay with detectQuery in query.ts.

const ASK_RULES: [Exclude<AskKind, "overview">, RegExp[]][] = [
  [
    "goals",
    [
      /\bgoals?\b/,
      /\b(target|targets)\b.*\b(kaisa|kaise|kya haal|progress|how)\b|\b(how|kaisa|kaise)\b.*\b(target|targets)\b/,
      /\bon track\b/,
      /\bkitna (aur )?bachana (hai|padega|hoga)\b/,
      /\bhow much (more )?(do i need|should i|must i|have i) (to )?sav(e|ed)\b/,
    ],
  ],
  [
    "compare",
    [
      /\b(pichle|pichhle|last|previous) (mahine|mahina|month|hafte|hafta|week) (se|ke mukable|ke muqable|ke comparison)\b/,
      /\b(compare|compared|comparison)\b/,
      /\b(zyada|jyada|zada|jada|kam) (kyun|kyu|kyon|kiyu)\b/,
      /\b(zyada|jyada|zada) kharch[a-z]* (ho raha|ho rha|ho rahi|kar raha|kar rha|kar rahi)\b/,
      /\bmore than (last|previous) (month|week)\b/,
      /\bwhy\b.*\b(spend|spending|spent)\b.*\bmore\b/,
    ],
  ],
  [
    "forecast",
    [
      /\bmonth (end|ke end|ke aakhir|ke akhir)\b/,
      /\bend of (the |this )?month\b/,
      /\bmahin[ea] (ke )?(end|aakhir|akhir|ant|khatam)\b/,
      /\bkitna (jayega|jaayega|jaega|jaaega|jayenge|jaayenge|udega|lagega)\b/,
      /\b(predict|prediction|forecast|projection|projected)\b/,
      /\b(limit|budget) (cross|paar|par|exceed)\b/,
      /\b(cross|exceed) (my |the )?(weekly )?(limit|budget)\b/,
    ],
  ],
  [
    "save",
    [
      /\bbacha (sakta|sakti|sakte|sakoon|sakun|skta|skti|lu|loon|lun|paunga|paungi|payenge|paaunga)\b/,
      /\b(kahan|kahaan|kaha|kidhar|kaise|kaisey) (se )?(bacha|bachau|bachaun|bachaoon|bachaye|bachayein|bachaen|bachana|bachane|save)\b/,
      /\b(bachau|bachaun|bachaoon|bachana|bachane|bachayein|bachaen)\b/,
      /\b(salah|advice|tips|suggestion|suggestions|suggest)\b/,
      /\bsave (kar sakta|kar sakti|kar sakte|karun|karu|karoon|kaise|more|money|paise|paisa)\b/,
      /\b(how|where) (can|do|should|could) i save\b/,
      /\bhow to save\b|\bsaving tips?\b/,
      /\b(kharcha|kharch|kharche) kam (kaise|karna|karne|karu|karun)\b/,
    ],
  ],
  [
    "where",
    [
      /\b(kahan|kahaan|kaha|kidhar) (gaye|gaya|gayi|gye|gya|ja rahe|ja raha|jaa rahe|uda|ude|udaye|udaya|nikle|nikal|kharch)\b/,
      /\b(paise|paisa) (kahan|kahaan|kidhar)\b/,
      /\bwhere (did|does|is|has|have) (all )?(my |the )?(money|paisa|paise)\b/,
      /\bwhere did i spend\b|\bwhere my money\b/,
      /\b(breakdown|analysis|analyse|analyze)\b/,
    ],
  ],
];

const TOTAL_QUESTION = /\b(kitna|kitne|kitni|how much)\b/;
const ADVICE = /\b(kaise|kahan|kahaan|tips?|salah|advice|badha|badhau|badhaun|increase)\b/;

/**
 * Is this an analysis / advice / forecast question for the assistant? Returns which kind, or null.
 * An entry ("momos 200") never qualifies: any amount in the sentence means it's not a question about history.
 */
export function detectAsk(text: string): Exclude<AskKind, "overview"> | null {
  const s = normalize(text);
  if (!s) return null;
  if (/\b\d+(\.\d+)?\b(?! ?(din|days?|%|percent))/.test(s)) return null;
  for (const [kind, patterns] of ASK_RULES) if (patterns.some((p) => p.test(s))) return kind;
  // "bachat kaise badhaun" is advice; "bachat pe kitna gaya" is a plain total for detectQuery.
  if (/\b(bachat|savings?)\b/.test(s) && (ADVICE.test(s) || !TOTAL_QUESTION.test(s))) return "save";
  return null;
}

// ---------- rule-based answers (no AI, or AI busy) ----------

const MONTH_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthName = (date: string) => `${MONTH_EN[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

/** "Goa Trip: ₹12,000 of ₹50,000. Needs ₹6,334 a month to make June 2027; you're short by ₹1,200 a month." */
export function goalsAnswer(ins: Insights, lang: ReplyLanguage): { reply: string; total: number } {
  const h = lang === "hinglish";
  const goals = ins.goals;
  if (goals.length === 0) {
    return {
      reply: h
        ? 'Abhi koi goal nahi hai. Boliye: "Goa trip ke liye June tak 50000 bachana hai".'
        : 'You have no goals yet. Say something like "Save 50000 for a Goa trip by June".',
      total: 0,
    };
  }
  const lines = goals.slice(0, 3).map((g) => {
    const head = h ? `${g.name}: ${formatINR(g.saved)} / ${formatINR(g.target)}` : `${g.name}: ${formatINR(g.saved)} of ${formatINR(g.target)}`;
    if (g.status === "done") return h ? `${head}, poora ho gaya!` : `${head}, done!`;
    if (g.status === "no-deadline") return h ? `${head}, koi deadline nahi.` : `${head}, no deadline.`;
    const need = h
      ? `${monthName(g.deadline!)} tak ${formatINR(g.perMonth!)} mahina chahiye`
      : `needs ${formatINR(g.perMonth!)} a month to make ${monthName(g.deadline!)}`;
    const status =
      g.status === "on-track" ? (h ? "sahi raaste par" : "you're on track")
      : g.status === "behind" ? (h ? `${formatINR(g.shortBy)} mahina kam pad raha hai` : `you're short by ${formatINR(g.shortBy)} a month`)
      : "";
    return `${head}, ${need}${status ? (h ? `, ${status}` : `; ${status}`) : ""}.`;
  });
  const more = goals.length > 3 ? (h ? ` Aur ${goals.length - 3} goals.` : ` And ${goals.length - 3} more.`) : "";
  const noIncome = ins.profile.monthlyIncome === null && goals.some((g) => g.status === "unknown")
    ? (h ? " Income bataoge to pace check kar paunga." : " Tell me your income and I can check your pace.")
    : "";
  return { reply: lines.join(" ") + more + noIncome, total: goals.reduce((s, g) => s + g.saved, 0) };
}

/** " That's 62% of your ₹40,000 income." / " That's ₹2,000 more than your ₹30,000 income!" */
function incomeLine(ins: Insights, lang: ReplyLanguage): string {
  const h = lang === "hinglish";
  const p = ins.profile;
  if (!p.monthlyIncome || p.incomeLeft === null) return "";
  const spend = ins.forecast.projectedMonthEnd;
  if (p.incomeLeft < 0) {
    return h
      ? ` Ye aapki ${formatINR(p.monthlyIncome)} income se ${formatINR(-p.incomeLeft)} zyada hai!`
      : ` That's ${formatINR(-p.incomeLeft)} more than your ${formatINR(p.monthlyIncome)} income!`;
  }
  const pct = Math.round((spend / p.monthlyIncome) * 100);
  return h
    ? ` Ye income ka ${pct}% hai, ${formatINR(p.incomeLeft)} bachenge.`
    : ` That's ${pct}% of your income, leaving ${formatINR(p.incomeLeft)}.`;
}

const WEEKDAY_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekday = (date: string) => WEEKDAY_EN[new Date(date + "T00:00:00Z").getUTCDay()];

function tip(ins: Insights, lang: ReplyLanguage): string {
  const l = ins.levers[0];
  if (!l) return "";
  return lang === "hinglish"
    ? ` Tip: ${l.title.hinglish}, lagbhag ${formatINR(l.monthly)} mahina bachega.`
    : ` Tip: ${l.title.english}, roughly ${formatINR(l.monthly)} a month saved.`;
}

function weekLine(ins: Insights, lang: ReplyLanguage): string {
  const w = ins.forecast.week;
  const h = lang === "hinglish";
  if (w.limit <= 0) return "";
  if (w.crossedAlready) return h ? ` Is hafte ki limit ${formatINR(w.limit)} paar ho chuki hai.` : ` You're already past this week's ${formatINR(w.limit)} limit.`;
  if (w.willCross) {
    const when = w.crossDate ? (h ? ` ${weekday(w.crossDate)} tak` : ` by ${weekday(w.crossDate)}`) : "";
    return h ? ` Is pace se hafte ki limit${when} cross ho jayegi.` : ` At this pace you'll cross the weekly limit${when}.`;
  }
  return h ? ` Is hafte limit ke andar rahoge.` : ` You'll stay within this week's limit.`;
}

/** A short spoken answer from the insights alone. Never throws, never needs the network. */
export function ruleAnswer(kind: AskKind, ins: Insights, lang: ReplyLanguage): { reply: string; total: number } {
  const h = lang === "hinglish";
  const f = ins.forecast;
  const w = ins.where;

  if (kind === "goals") return goalsAnswer(ins, lang);

  if (f.entriesThisMonth === 0 && kind !== "save") {
    return {
      reply: h ? "Is mahine abhi koi entry nahi hai. Kuch kharche boliye, phir hisaab bataunga." : "No entries this month yet. Log a few spends and I'll work it out.",
      total: 0,
    };
  }

  if (kind === "forecast") {
    const last = f.lastMonthTotal > 0 ? (h ? ` Pichle mahine ${formatINR(f.lastMonthTotal)} tha.` : ` Last month was ${formatINR(f.lastMonthTotal)}.`) : "";
    const reply = h
      ? `Is pace se mahine ke end tak lagbhag ${formatINR(f.projectedMonthEnd)} jayega, abhi tak ${formatINR(f.monthToDate)}.${incomeLine(ins, lang) || last}${weekLine(ins, lang)}`
      : `At this pace you'll spend about ${formatINR(f.projectedMonthEnd)} by month end, ${formatINR(f.monthToDate)} so far.${incomeLine(ins, lang) || last}${weekLine(ins, lang)}`;
    return { reply, total: f.projectedMonthEnd };
  }

  if (kind === "save") {
    const top = ins.levers.slice(0, 2);
    const p = ins.profile;
    // With an income: the savings rate, and a weekly limit that leaves room for the goals.
    const rate =
      p.savingsRate !== null
        ? h
          ? ` Is pace se aap income ka ${Math.round(p.savingsRate * 100)}% bacha rahe ho.`
          : ` At this pace you're saving ${Math.round(p.savingsRate * 100)}% of your income.`
        : "";
    const limit =
      p.suggestedWeeklyLimit !== null && p.goalsPerMonth > 0
        ? h
          ? ` Goals ke liye weekly limit ${formatINR(p.suggestedWeeklyLimit)} rakho.`
          : ` A weekly limit of ${formatINR(p.suggestedWeeklyLimit)} leaves room for your goals.`
        : "";
    const tip = ins.tips[0] ? ` ${ins.tips[0][lang]}` : "";
    if (top.length === 0) {
      return {
        reply: (h ? "Abhi koi bada leak nahi dikh raha." : "I don't see a big leak yet.") + rate + limit + (tip || (h ? " Kuch aur entries ke baad sahi salah de paunga." : " Log a few more spends and I'll have better advice.")),
        total: 0,
      };
    }
    const total = ins.levers.slice(0, 3).reduce((s, l) => s + l.monthly, 0);
    const [a, b] = top;
    const reply = h
      ? `Sabse bada mauka: ${a.title.hinglish}, lagbhag ${formatINR(a.monthly)} mahina.` +
        (b ? ` Doosra: ${b.title.hinglish}, lagbhag ${formatINR(b.monthly)}.` : "") +
        ` Andazan ${formatINR(total)} har mahine bach sakte hain.`
      : `Biggest win: ${a.title.english}, about ${formatINR(a.monthly)} a month.` +
        (b ? ` Next: ${b.title.english}, about ${formatINR(b.monthly)}.` : "") +
        ` That's an estimated ${formatINR(total)} a month.`;
    return { reply: reply + rate + limit, total };
  }

  if (kind === "compare") {
    if (f.lastMonthTotal <= 0) {
      return {
        reply: h
          ? `Pichle mahine ka data nahi hai, isliye compare nahi kar sakta. Is mahine ab tak ${formatINR(f.monthToDate)}.`
          : `There's no data for last month to compare with. This month so far: ${formatINR(f.monthToDate)}.`,
        total: f.monthToDate,
      };
    }
    const diff = f.monthToDate - f.lastMonthToDate;
    const more = diff > 0;
    const same = Math.abs(diff) < Math.max(50, f.lastMonthToDate * 0.05);
    const verdict = same
      ? h ? "lagbhag barabar" : "about the same"
      : h ? `${formatINR(Math.abs(diff))} ${more ? "zyada" : "kam"}` : `${formatINR(Math.abs(diff))} ${more ? "more" : "less"}`;
    const reply = h
      ? `Is mahine ab tak ${formatINR(f.monthToDate)}, pichle mahine isi din tak ${formatINR(f.lastMonthToDate)}: ${verdict}. ` +
        `Is pace se mahina ${formatINR(f.projectedMonthEnd)} pe khatam hoga, pichla ${formatINR(f.lastMonthTotal)} tha.` +
        (more && !same ? tip(ins, lang) : "")
      : `This month so far ${formatINR(f.monthToDate)}, versus ${formatINR(f.lastMonthToDate)} by this day last month: ${verdict}. ` +
        `At this pace the month ends near ${formatINR(f.projectedMonthEnd)}, against ${formatINR(f.lastMonthTotal)} last month.` +
        (more && !same ? tip(ins, lang) : "");
    return { reply, total: f.monthToDate };
  }

  // "where" and "overview"
  const [c1, c2] = w.byCategory;
  const cats = c1
    ? h
      ? `sabse zyada ${c1.category} (${formatINR(c1.amount)})${c2 ? `, phir ${c2.category} (${formatINR(c2.amount)})` : ""}`
      : `mostly ${c1.category} (${formatINR(c1.amount)})${c2 ? `, then ${c2.category} (${formatINR(c2.amount)})` : ""}`
    : "";
  const items = w.topItems.slice(0, 2).map((i) => `${i.name} ${formatINR(i.total)}`).join(", ");
  const rep = w.smallRepeats.items[0];
  if (kind === "overview") {
    const reply = h
      ? `Is mahine ${formatINR(f.monthToDate)} gaye, ${cats}. Mahine ke end tak lagbhag ${formatINR(f.projectedMonthEnd)} jayega.${tip(ins, lang)}`
      : `You've spent ${formatINR(f.monthToDate)} this month, ${cats}. Month end looks like about ${formatINR(f.projectedMonthEnd)}.${tip(ins, lang)}`;
    return { reply, total: f.monthToDate };
  }
  const reply = h
    ? `Is mahine ${formatINR(f.monthToDate)} gaye, ${cats}.` +
      (items ? ` Top: ${items}.` : "") +
      (rep ? ` ${rep.count} baar ${rep.name} milke ${formatINR(rep.total)}.` : "") +
      tip(ins, lang)
    : `You've spent ${formatINR(f.monthToDate)} this month, ${cats}.` +
      (items ? ` Top: ${items}.` : "") +
      (rep ? ` ${rep.count}× ${rep.name} added up to ${formatINR(rep.total)}.` : "") +
      tip(ins, lang);
  return { reply, total: f.monthToDate };
}
