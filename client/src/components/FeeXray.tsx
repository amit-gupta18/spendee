import type { FeeXray as FeeXrayData } from "@shared/index";
import { inr } from "@/lib/format";

/** "You paid ₹640 in app fees this month." Platform, delivery and handling fees made visible. */
export function FeeXray({ fees, lang }: { fees: FeeXrayData; lang: "hinglish" | "english" }) {
  const h = lang === "hinglish";
  const head = (
    <div className="card-head">
      <div>
        <p className="label fee-kicker">{h ? "Chhupe hue charges" : "Hidden fees"}</p>
        <h2>🧾 Fee X-ray</h2>
      </div>
      {fees.month > 0 && <span className="badge badge-red">{h ? "is mahine" : "this month"}</span>}
    </div>
  );
  if (fees.month <= 0) {
    return (
      <section className="card fee-card fee-empty">
        {head}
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
      {head}
      <div className="fee-hero">
        <p className="fee-big">
          <strong className="fee-total num">{inr(fees.month)}</strong>
          <span>{h ? "sirf app fees mein gaye" : "paid in app fees alone"}</span>
        </p>
        <p className="fee-sub small">
          {fees.percent !== null && (h ? `App orders pe ${fees.percent}% extra · ` : `${fees.percent}% on top of app orders · `)}
          {h ? `itne mein ${Math.floor(fees.month / 20)} chai aa jaati` : `that's ${Math.floor(fees.month / 20)} cups of chai`}
        </p>
      </div>
      <ul className="fee-apps">
        {fees.byApp.map((a) => (
          <li key={a.app}>
            <span className="fee-app">{a.app}</span>
            <span className="fee-track"><span style={{ width: `${(a.amount / max) * 100}%` }} /></span>
            <span className="fee-amt num">{inr(a.amount)}</span>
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
