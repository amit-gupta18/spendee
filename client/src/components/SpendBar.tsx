import { inr } from "@/lib/format";

export function SpendBar({ spent, limit }: { spent: number; limit: number }) {
  const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
  const tone = pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok";
  return (
    <div className="spendbar">
      <div className="spendbar-head">
        <span>
          <strong>{inr(spent)}</strong> <span className="muted">of {inr(limit)} this week</span>
        </span>
        <span className={`pct pct-${tone}`}>{pct}%</span>
      </div>
      <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={`bar-fill bar-${tone}`} style={{ width: `${Math.min(100, pct)}%` }} />
        <div className="bar-mark" style={{ left: "80%" }} title="80% warning" />
      </div>
      {tone !== "ok" && (
        <p className={`spendbar-note pct-${tone}`}>
          {tone === "over" ? `Limit se ${inr(spent - limit)} upar!` : `Dhyaan dein: ${inr(limit - spent)} bacha hai is hafte.`}
        </p>
      )}
    </div>
  );
}
