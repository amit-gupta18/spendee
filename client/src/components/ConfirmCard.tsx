"use client";

import { PAYMENT_MODES, type ParsedItem, type PaymentMode } from "@shared/index";
import { dayLabel, inr } from "@/lib/format";
import type { Phase } from "@/lib/useVoice";

interface Props {
  items: ParsedItem[];
  reply: string;
  phase: Phase;
  source: "ai" | "rules";
  lang: "hinglish" | "english";
  onChange: (index: number, patch: Partial<ParsedItem>) => void;
  onRemove: (index: number) => void;
  onSave: () => void;
  onCancel: () => void;
  onListen: () => void;
}

const TYPE_CLASS = { Need: "tag-need", Want: "tag-want", Saving: "tag-saving" } as const;

export function ConfirmCard({ items, reply, phase, source, lang, onChange, onRemove, onSave, onCancel, onListen }: Props) {
  const h = lang === "hinglish";
  const ready = items.filter((i) => i.amount !== null).length;
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Confirm entries">
      <div className="sheet">
        <div className="sheet-head">
          <span className="sheet-title">{h ? "Sahi hai?" : "Is this right?"}</span>
          <span className="muted small">{source === "ai" ? "✦ smart parse" : "rule parser"}</span>
        </div>
        {reply && <p className="assistant-line">🗣️ {reply}</p>}

        <ul className="confirm-list">
          {items.map((it, i) => (
            <li key={i} className={`confirm-item ${it.amount === null ? "needs" : ""} ${it.suspicious ? "suspicious" : ""}`}>
              <div className="ci-main">
                <input
                  className="ci-desc"
                  value={it.kind === "loan" ? it.person ?? "" : it.description}
                  aria-label="Description"
                  onChange={(e) =>
                    it.kind === "loan"
                      ? onChange(i, { person: e.target.value, description: `${it.direction === "lent" ? "Udhaar diya" : "Udhaar liya"}: ${e.target.value}` })
                      : onChange(i, { description: e.target.value })
                  }
                />
                <label className="ci-amount">
                  <span>₹</span>
                  <input
                    inputMode="numeric"
                    placeholder={h ? "kitna?" : "how much?"}
                    value={it.amount ?? ""}
                    aria-label="Amount"
                    onChange={(e) => {
                      const n = Number(e.target.value.replace(/[^\d.]/g, ""));
                      onChange(i, { amount: e.target.value === "" || !Number.isFinite(n) ? null : n, suspicious: false });
                    }}
                  />
                </label>
              </div>
              <div className="ci-meta">
                {it.kind === "loan" ? (
                  <span className="tag tag-loan">{it.direction === "lent" ? (h ? "Udhaar diya" : "Lent") : h ? "Udhaar liya" : "Borrowed"}</span>
                ) : (
                  <span className={`tag ${TYPE_CLASS[it.type]}`}>{it.type}</span>
                )}
                <select
                  className={`chip-select ${it.paymentModeGuessed ? "guessed" : ""}`}
                  value={it.paymentMode ?? "UPI"}
                  onChange={(e) => onChange(i, { paymentMode: e.target.value as PaymentMode })}
                  aria-label="Payment mode"
                  title={it.paymentModeGuessed ? (h ? "Pichli baar wala mode maana hai" : "Assumed from your last entry") : undefined}
                >
                  {PAYMENT_MODES.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
                <span className="chip">{dayLabel(it.date)}</span>
                {it.kind === "expense" && <span className="muted small">{it.category}</span>}
                {it.fee && <span className="chip chip-fee">🧾 {it.fee.kind === "other" ? "fee" : `${it.fee.kind} fee`}</span>}
                {it.kind === "expense" && !it.fee && it.type === "Want" && (
                  <button
                    type="button"
                    className={`chip chip-toggle ${it.planned === false ? "chip-impulse" : ""}`}
                    onClick={() => onChange(i, { planned: it.planned === null || it.planned === undefined ? false : it.planned === false ? true : null })}
                    title={h ? "Plan tha ya mann kiya?" : "Planned or impulse?"}
                  >
                    {it.planned === false ? "⚡ mann kiya" : it.planned === true ? "✓ plan tha" : h ? "plan / mann?" : "planned?"}
                  </button>
                )}
                <button type="button" className="ci-remove" onClick={() => onRemove(i)} aria-label="Remove item">✕</button>
              </div>
              {it.split && it.amount !== null && (
                <p className="ci-split">
                  {h ? "Total" : "Total"} {inr(it.split.total)} ÷ {it.split.people} = <strong>{inr(it.amount)}</strong> {h ? "aapka" : "yours"} ·{" "}
                  {it.split.paidByMe
                    ? `${inr(it.split.total - it.amount)} ${h ? "aapko milenge" : "owed to you"}`
                    : `${h ? "aapko dene hain" : "you owe"} ${inr(it.amount)}`}
                </p>
              )}
              {it.amount === null && <p className="ci-warn">{h ? `${it.description} kitne ka tha? Boliye ya likhiye.` : `How much was ${it.description}?`}</p>}
              {it.suspicious && <p className="ci-warn">{h ? "Bada amount hai, ek baar check kar lijiye." : "That's a big amount, please double-check."}</p>}
            </li>
          ))}
        </ul>

        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {h ? "Nahi" : "Cancel"}
          </button>
          <button type="button" className={`btn btn-mic ${phase === "listening" ? "on" : ""}`} onClick={onListen} aria-label="Answer by voice">
            🎙️
          </button>
          <button type="button" className="btn btn-primary" onClick={onSave} disabled={ready === 0}>
            {h ? `Haan, save${ready > 1 ? ` (${ready})` : ""}` : `Save${ready > 1 ? ` (${ready})` : ""}`}
          </button>
        </div>
        <p className="hint">
          {phase === "listening" ? (h ? "Sun raha hoon… " : "Listening… ") : ""}
          {h ? "Boliye: “haan”, “nahi”, “300 tha”, “cash mein tha”, “kal tha”" : "Say: “yes”, “no”, “it was 300”, “cash”, “yesterday”"}
        </p>
      </div>
    </div>
  );
}
