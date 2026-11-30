import { inr } from "@/lib/format";

/** The week headline: label, mega amount, thick progress bar against the weekly limit. */
export function SpendBar({ spent, limit, label, lang = "hinglish" }: { spent: number; limit: number; label?: string; lang?: "hinglish" | "english" }) {
  const h = lang === "hinglish";
  const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
  const tone = pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok";
  return (
    <div className={`spendbar spendbar-${tone}`}>
      <div className="spendbar-top">
        <span className="label">{label ?? (h ? "Is hafte" : "This week")}</span>
        <span className={`pct pct-${tone} num`}>{pct}%</span>
      </div>
      <p className="amount-mega spendbar-amount">{inr(spent)}</p>
      <p className="spendbar-of muted">
        {h ? <>{inr(limit)} ki limit mein se</> : <>of {inr(limit)} this week</>}
      </p>
      <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={h ? "Hafte ki limit" : "Weekly limit used"}>
        <div className={`bar-fill bar-${tone}`} style={{ width: `${Math.min(100, pct)}%` }} />
        <div className="bar-mark" style={{ left: "80%" }} title="80% warning" />
      </div>
      {tone !== "ok" && (
        <p className={`spendbar-note pct-${tone}`}>
          {tone === "over"
            ? h ? `Limit se ${inr(spent - limit)} upar!` : `${inr(spent - limit)} over the limit!`
            : h ? `Dhyaan dein: ${inr(limit - spent)} bacha hai is hafte.` : `Heads up: ${inr(limit - spent)} left this week.`}
        </p>
      )}
    </div>
  );
}
