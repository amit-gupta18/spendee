"use client";

import { CATEGORIES, CATEGORY_TYPE, PAYMENT_MODES, type Category, type Expense, type Loan, type PaymentMode, type SpendType } from "@shared/index";
import { type MouseEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptySay, ExpenseList } from "@/components/ExpenseList";
import { api } from "@/lib/api";
import { useHealth } from "@/lib/data";
import { dayLabel, inr } from "@/lib/format";

/** Two-tap delete: the first tap arms it ("Pakka?") for 3s, the second tap deletes. No native confirm(). */
function TwoTapDelete({ onConfirm, label, armedLabel = "Pakka?", className = "", armedClassName = "", ariaLabel, disabled }: {
  onConfirm: () => void;
  label: ReactNode;
  armedLabel?: string;
  className?: string;
  armedClassName?: string;
  ariaLabel: string;
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const click = (ev: MouseEvent) => {
    ev.stopPropagation();
    if (timer.current) clearTimeout(timer.current);
    if (armed) {
      setArmed(false);
      onConfirm();
      return;
    }
    setArmed(true);
    timer.current = setTimeout(() => setArmed(false), 3000);
  };
  return (
    <button
      type="button"
      className={armed ? `btn btn-danger armed ${armedClassName}` : className}
      onClick={click}
      disabled={disabled}
      aria-label={armed ? `${ariaLabel}: tap again to confirm` : ariaLabel}
    >
      {armed ? armedLabel : label}
    </button>
  );
}

const SPEND_TYPES: SpendType[] = ["Need", "Want", "Saving"];
const TYPE_SEG: Record<SpendType, string> = { Need: "seg-need", Want: "seg-want", Saving: "seg-saving" };

/** Desktop side panel: where the money went, computed from the already-loaded list. Hidden on phones. */
function Breakdown({ expenses, total }: { expenses: Expense[]; total: number }) {
  const { byType, topCats } = useMemo(() => {
    const t = new Map<SpendType, number>();
    const c = new Map<Category, number>();
    for (const e of expenses) {
      t.set(e.type, (t.get(e.type) ?? 0) + e.amount);
      c.set(e.category, (c.get(e.category) ?? 0) + e.amount);
    }
    return {
      byType: SPEND_TYPES.map((type) => ({ type, amount: t.get(type) ?? 0 })),
      topCats: [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5),
    };
  }, [expenses]);
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

  return (
    <section className="card hisaab-breakdown" aria-label="Breakdown">
      <div className="bd-block">
        <h2 className="label bd-title">Need · Want · Saving</h2>
        <div className="bd-stack" aria-hidden>
          {byType.map((x) => x.amount > 0 && <span key={x.type} className={TYPE_SEG[x.type]} style={{ flexGrow: x.amount }} />)}
        </div>
        <ul className="bd-list">
          {byType.map((x) => (
            <li key={x.type}>
              <span className={`dot ${TYPE_SEG[x.type]}`} aria-hidden />
              <span className="bd-name">{x.type}</span>
              <span className="bd-amt num">{inr(x.amount)}</span>
              <span className="bd-pct num">{pct(x.amount)}%</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="bd-block">
        <h2 className="label bd-title">Top categories</h2>
        <ul className="bd-cats">
          {topCats.map(([cat, amount]) => (
            <li key={cat}>
              <span className="bd-cat-line">
                <span className="bd-name">{cat}</span>
                <span className="bd-amt num">{inr(amount)}</span>
                <span className="bd-pct num">{pct(amount)}%</span>
              </span>
              <span className="bd-bar" aria-hidden>
                <span className={TYPE_SEG[CATEGORY_TYPE[cat]] ?? ""} style={{ width: `${Math.max(pct(amount), 2)}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function EditExpense({ e, onDone }: { e: Expense; onDone: (changed: boolean) => void }) {
  const [form, setForm] = useState({ description: e.description, amount: String(e.amount), paymentMode: e.paymentMode, category: e.category, date: e.date });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onDone(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDone]);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await api.updateExpense(e._id, { ...form, amount: Number(form.amount) });
      onDone(true);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    await api.deleteExpense(e._id).catch(() => {});
    onDone(true);
  };

  return (
    <div className="sheet-backdrop" onClick={() => onDone(false)}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Edit entry" onClick={(ev) => ev.stopPropagation()}>
        <div className="sheet-handle" aria-hidden />
        <div className="sheet-head">
          <span className="sheet-title">Edit entry</span>
          <button type="button" className="icon-btn" onClick={() => onDone(false)} aria-label="Close">✕</button>
        </div>
        {e.rawTranscript && e.rawTranscript !== "(demo data)" && <p className="said">Bola tha: “{e.rawTranscript}”</p>}
        <div className="form sheet-form">
          <label>Kya<input value={form.description} onChange={(ev) => setForm({ ...form, description: ev.target.value })} /></label>
          <label>Kitna
            <span className="money-input">
              <span className="money-prefix" aria-hidden>₹</span>
              <input inputMode="decimal" aria-label="Kitna (₹)" value={form.amount} onChange={(ev) => setForm({ ...form, amount: ev.target.value })} />
            </span>
          </label>
          <div className="form-pair">
            <label>Kaise
              <select value={form.paymentMode} onChange={(ev) => setForm({ ...form, paymentMode: ev.target.value as PaymentMode })}>
                {PAYMENT_MODES.map((m) => <option key={m}>{m}</option>)}
              </select>
            </label>
            <label>Kab<input type="date" value={form.date} onChange={(ev) => setForm({ ...form, date: ev.target.value })} /></label>
          </div>
          <label>Category
            <select value={form.category} onChange={(ev) => setForm({ ...form, category: ev.target.value as Category })}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>
        {error && <p className="ci-warn">{error}</p>}
        <div className="sheet-actions stack">
          <button type="button" className="btn btn-primary btn-lg" onClick={save} disabled={busy}>Save</button>
          <TwoTapDelete
            className="btn btn-ghost delete-btn"
            armedClassName="delete-btn"
            label="Delete"
            armedLabel={`Pakka? ${inr(e.amount)} delete`}
            ariaLabel={`Delete ${e.description}`}
            onConfirm={remove}
            disabled={busy}
          />
        </div>
      </div>
    </div>
  );
}

export default function ExpensesPage() {
  const { health, offline } = useHealth();
  const ready = health?.db === "up";
  const [tab, setTab] = useState<"expenses" | "loans">("expenses");
  const [expenses, setExpenses] = useState<Expense[] | null>(null);
  const [loans, setLoans] = useState<Loan[] | null>(null);
  const [editing, setEditing] = useState<Expense | null>(null);

  const load = useCallback(() => {
    api.expenses(500).then(setExpenses).catch(() => setExpenses([]));
    api.loans().then(setLoans).catch(() => setLoans([]));
  }, []);
  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  const toggleSettled = async (l: Loan) => {
    await api.updateLoan(l._id, { settled: !l.settled }).catch(() => {});
    load();
  };
  const deleteLoan = async (l: Loan) => {
    await api.deleteLoan(l._id).catch(() => {});
    load();
  };
  const closeEdit = useCallback(
    (changed: boolean) => {
      setEditing(null);
      if (changed) load();
    },
    [load],
  );

  const total = expenses?.reduce((s, e) => s + e.amount, 0) ?? 0;
  const open = loans?.filter((l) => !l.settled) ?? [];
  const toGet = open.filter((l) => l.direction === "lent").reduce((s, l) => s + l.amount, 0);
  const toGive = open.filter((l) => l.direction === "borrowed").reduce((s, l) => s + l.amount, 0);

  return (
    <div className="hisaab">
      <div className="hisaab-head">
        <h1 className="title">Hisaab</h1>
        {offline && <div className="notice notice-error">Server offline. Retrying…</div>}
        <div className="tabs hisaab-tabs" role="tablist">
          <button id="tab-expenses" role="tab" aria-selected={tab === "expenses"} aria-controls="panel-expenses" className={tab === "expenses" ? "active" : ""} onClick={() => setTab("expenses")}>
            Kharche {expenses && <span className="tab-count num">{expenses.length}</span>}
          </button>
          <button id="tab-loans" role="tab" aria-selected={tab === "loans"} aria-controls="panel-loans" className={tab === "loans" ? "active" : ""} onClick={() => setTab("loans")}>
            Udhaar {loans && <span className="tab-count num">{open.length}</span>}
          </button>
        </div>
      </div>

      {tab === "expenses" && (
        <div id="panel-expenses" role="tabpanel" aria-labelledby="tab-expenses" className="hisaab-grid">
          <div className="hisaab-side">
            <section className="card card-haldi hisaab-hero">
              <span className="label">Total kharcha</span>
              <span className="amount-mega">{expenses ? inr(total) : "…"}</span>
              <span className="muted hero-sub">{expenses ? `${expenses.length} entries · tap to edit` : "Loading…"}</span>
            </section>
            {expenses && expenses.length > 0 && <Breakdown expenses={expenses} total={total} />}
          </div>
          {expenses && (
            <section className="card hisaab-list">
              <ExpenseList expenses={expenses} onSelect={setEditing} columns />
            </section>
          )}
        </div>
      )}

      {tab === "loans" && (
        <div id="panel-loans" role="tabpanel" aria-labelledby="tab-loans">
          <section className="card card-haldi hisaab-hero">
            <div className="loan-split">
              <div className="loan-tile">
                <span className="label">Aapko milenge</span>
                <span className="loan-tile-amt num pos">{loans ? inr(toGet) : "…"}</span>
              </div>
              <div className="loan-tile">
                <span className="label">Aapko dene hain</span>
                <span className="loan-tile-amt num neg">{loans ? inr(toGive) : "…"}</span>
              </div>
            </div>
            <span className="muted hero-sub">{loans ? `${open.length} open · ${loans.length - open.length} settled` : "Loading…"}</span>
          </section>
          {loans && (
            <section className={`card hisaab-list ${loans.length > 0 ? "loans-list" : ""}`}>
              {loans.length === 0 ? (
                <EmptySay title="Koi udhaar nahi" lead="Kisi ko diya ya liya? Boliye:" say={["Rahul ko 500 udhaar diye", "Priya se 200 liye"]} />
              ) : (
                <ul className="rows loan-grid">
                  {loans.map((l) => (
                    <li key={l._id} className={`row loan-row ${l.settled ? "settled" : ""}`}>
                      <span className="row-bar" data-dir={l.direction} aria-hidden />
                      <div className="row-main">
                        <span className="row-person">{l.person}</span>
                        <span className="row-sub">
                          {l.direction === "lent" ? "Aapko milenge" : "Aapko dene hain"} · {dayLabel(l.date)}
                          {l.settled && " · settled ✓"}
                        </span>
                      </div>
                      <span className={`row-amount num ${l.direction === "lent" ? "pos" : "neg"}`}>{inr(l.amount)}</span>
                      <div className="row-actions">
                        <button type="button" className={`btn btn-small ${l.settled ? "btn-ghost" : ""}`} onClick={() => toggleSettled(l)}>
                          {l.settled ? "Undo" : "Settle"}
                        </button>
                        <TwoTapDelete className="icon-btn" armedClassName="btn-small" label="✕" ariaLabel={`Delete ${l.person}`} onConfirm={() => deleteLoan(l)} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}

      {editing && <EditExpense e={editing} onDone={closeEdit} />}
    </div>
  );
}
