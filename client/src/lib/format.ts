export const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function dayLabel(date: string, lang: "hinglish" | "english" = "english", today = localToday()): string {
  const h = lang === "hinglish";
  if (date === today) return h ? "Aaj" : "Today";
  const t = new Date(today + "T00:00:00");
  const d = new Date(date + "T00:00:00");
  const diff = Math.round((t.getTime() - d.getTime()) / 86400000);
  if (diff === 1) return h ? "Kal" : "Yesterday";
  if (diff > 1 && diff < 7) return d.toLocaleDateString("en-IN", { weekday: "long" });
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export const shortDay = (date: string) => new Date(date + "T00:00:00").toLocaleDateString("en-IN", { weekday: "narrow" });

/** "30 Jun 2027" */
export const longDate = (date: string) => new Date(date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
