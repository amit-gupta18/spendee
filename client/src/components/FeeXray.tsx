import type { FeeXray as FeeXrayData } from "@shared/index";
import { inr } from "@/lib/format";

/** "You paid ₹640 in app fees this month." Platform, delivery and handling fees made visible. */
export function FeeXray({ fees, lang }: { fees: FeeXrayData; lang: "hinglish" | "english" }) {
  const h = lang === "hinglish";
  if (fees.month <= 0) {
    return (
      <section className="card fee-card">
        <h2>🧾 Fee X-ray</h2>
        <p className="muted small">
          {h
            ? "App orders ke hidden charges bhi boliye, jaise: “Swiggy 249, delivery fee 30, platform fee 10”."
            : "Mention hidden app charges too, e.g. “Swiggy 249, delivery fee 30, platform fee 10”."}
        </p>
      </section>
    );
  }
  const max = Math.max(...fees.byApp.map((a) => a.amount), 1);
  return (
    <section className="card fee-card">
      <div className="card-head">
        <h2>🧾 Fee X-ray</h2>
        <span className="muted small">{h ? "is mahine" : "this month"}</span>
      </div>
      <p className="fee-big">
        <strong>{inr(fees.month)}</strong> {h ? "sirf app fees mein gaye" : "paid in app fees alone"}
      </p>
      <p className="muted small">
        {fees.percent !== null && (h ? `App orders pe ${fees.percent}% extra · ` : `${fees.percent}% on top of app orders · `)}
        {h ? `itne mein ${Math.floor(fees.month / 20)} chai aa jaati` : `that's ${Math.floor(fees.month / 20)} cups of chai`}
      </p>
      <ul className="fee-apps">
        {fees.byApp.map((a) => (
          <li key={a.app}>
            <span className="fee-app">{a.app}</span>
            <span className="fee-track"><span style={{ width: `${(a.amount / max) * 100}%` }} /></span>
            <span className="fee-amt">{inr(a.amount)}</span>
          </li>
        ))}
      </ul>
      <div className="legend">
        {fees.byKind.map((k) => (
          <span key={k.kind} className="chip chip-fee">{k.kind === "other" ? "other fees" : `${k.kind}`} {inr(k.amount)}</span>
        ))}
      </div>
    </section>
  );
}
