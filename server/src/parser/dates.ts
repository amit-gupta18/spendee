// Dates are plain "YYYY-MM-DD" strings in the user's local timezone (Asia/Kolkata by default).
// That keeps grouping by day/week trivial and avoids UTC-midnight bugs.

export function todayIn(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday */
export const weekdayOf = (date: string) => new Date(date + "T00:00:00Z").getUTCDay();

/** Monday of the week containing `date`. */
export function weekStart(date: string): string {
  const wd = weekdayOf(date);
  return addDays(date, wd === 0 ? -6 : 1 - wd);
}

export const monthStart = (date: string) => date.slice(0, 8) + "01";

export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + "T00:00:00Z").getTime() - new Date(a + "T00:00:00Z").getTime()) / 86400000);
}

const WEEKDAYS: [RegExp, number][] = [
  [/^(sunday|sun|ravivar|raviwar|itvaar|itwar|itwaar)$/, 0],
  [/^(monday|mon|somvar|somwar)$/, 1],
  [/^(tuesday|tue|tues|mangalvar|mangalwar)$/, 2],
  [/^(wednesday|wed|budhvar|budhwar)$/, 3],
  [/^(thursday|thu|thurs|guruvar|guruwar|veervar|brihaspativar)$/, 4],
  [/^(friday|fri|shukravar|shukrawar)$/, 5],
  [/^(saturday|sat|shanivar|shaniwar)$/, 6],
];

const weekdayNumber = (t: string) => WEEKDAYS.find(([re]) => re.test(t))?.[1];

export interface DateHit {
  date: string;
  /** token indexes that formed the date phrase, to strip from descriptions */
  used: number[];
}

/** Find a relative date phrase in tokens: aaj, kal, parso, "3 din pehle", "last friday", "pichle shukravar". */
export function findDate(tokens: string[], today: string): DateHit | null {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const next = tokens[i + 1];
    const prev = tokens[i - 1];

    if (t === "aaj" || t === "today" || t === "aj") return { date: today, used: [i] };
    if (t === "kal" || t === "yesterday" || t === "kall") {
      const used = [i];
      if (next === "raat" || next === "night" || next === "subah" || next === "shaam") used.push(i + 1);
      return { date: addDays(today, -1), used };
    }
    if (t === "parso" || t === "parson" || t === "parsoon") return { date: addDays(today, -2), used: [i] };
    if (t === "day" && next === "before" && tokens[i + 2] === "yesterday") return { date: addDays(today, -2), used: [i, i + 1, i + 2] };

    if (/^\d+$/.test(t) && next && /^(din|days?|dino)$/.test(next) && /^(pehle|pahle|ago|back|pehale)$/.test(tokens[i + 2] ?? "")) {
      return { date: addDays(today, -Number(t)), used: [i, i + 1, i + 2] };
    }

    const wd = weekdayNumber(t);
    // "sat" is also "7"/"saat" in Hinglish; only treat it as Saturday when prefixed by last/pichle
    if (wd !== undefined && !(t === "sat" && !(prev && /^(last|pichle|pichhle|previous)$/.test(prev)))) {
      const hasPrefix = prev !== undefined && /^(last|pichle|pichhle|previous|pichla)$/.test(prev);
      let diff = (weekdayOf(today) - wd + 7) % 7;
      if (diff === 0 && hasPrefix) diff = 7;
      const used = hasPrefix ? [i - 1, i] : [i];
      if (next === "ko") used.push(i + 1);
      return { date: addDays(today, -diff), used };
    }

    if ((t === "last" || t === "pichle" || t === "pichhle") && next && /^(week|hafte|hafta)$/.test(next)) {
      return { date: addDays(today, -7), used: [i, i + 1] };
    }
  }
  return null;
}
