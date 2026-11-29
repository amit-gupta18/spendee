"use client";

import { CATEGORIES, PAYMENT_MODES, type Category, type Expense, type Loan, type PaymentMode } from "@shared/index";
import { useCallback, useEffect, useState } from "react";
import { ExpenseList } from "@/components/ExpenseList";
import { api } from "@/lib/api";
import { useHealth } from "@/lib/data";
import { dayLabel, inr } from "@/lib/format";

function EditExpense({ e, onDone }: { e: Expense; onDone: (changed: boolean) => void }) {
  const [form, setForm] = useState({ description: e.description, amount: String(e.amount), paymentMode: e.paymentMode, category: e.category, date: e.date });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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
    if (!confirm(`"${e.description}" (${inr(e.amount)}) delete karein?`)) return;
    setBusy(true);
    await api.deleteExpense(e._id).catch(() => {});
    onDone(true);
  };

  return (
    <div className="sheet-backdrop" onClick={() => onDone(false)}>
      <div className="sheet" onClick={(ev) => ev.stopPropagation()}>
        <div className="sheet-head">
          <span className="sheet-title">Edit entry</span>
          <button className="link" onClick={() => onDone(false)}>✕</button>
        </div>
        {e.rawTranscript && e.rawTranscript !== "(demo data)" && <p className="muted small">Bola tha: “{e.rawTranscript}”</p>}
        <div className="form">
          <label>Kya<input value={form.description} onChange={(ev) => setForm({ ...form, description: ev.target.value })} /></label>
          <label>Kitna (₹)<input inputMode="decimal" value={form.amount} onChange={(ev) => setForm({ ...form, amount: ev.target.value })} /></label>
          <label>Kaise
            <select value={form.paymentMode} onChange={(ev) => setForm({ ...form, paymentMode: ev.target.value as PaymentMode })}>
              {PAYMENT_MODES.map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
          <label>Category
            <select value={form.category} onChange={(ev) => setForm({ ...form, category: ev.target.value as Category })}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label>Kab<input type="date" value={form.date} onChange={(ev) => setForm({ ...form, date: ev.target.value })} /></label>
        </div>
        {error && <p className="ci-warn">{error}</p>}
        <div className="sheet-actions">
          <button className="btn btn-danger" onClick={remove} disabled={busy}>Delete</button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>Save</button>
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
    if (!confirm(`${l.person} wali entry delete karein?`)) return;
    await api.deleteLoan(l._id).catch(() => {});
    load();
  };

  const total = expenses?.reduce((s, e) => s + e.amount, 0) ?? 0;
  const open = loans?.filter((l) => !l.settled) ?? [];

  return (
    <div>
      <h1 className="title">Hisaab</h1>
      {offline && <div className="notice notice-error">Server offline. Retrying…</div>}
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "expenses"} className={tab === "expenses" ? "active" : ""} onClick={() => setTab("expenses")}>
          Kharche {expenses && <span className="muted">({expenses.length})</span>}
        </button>
        <button role="tab" aria-selected={tab === "loans"} className={tab === "loans" ? "active" : ""} onClick={() => setTab("loans")}>
          Udhaar {loans && <span className="muted">({open.length})</span>}
        </button>
      </div>

      {tab === "expenses" && (
        <section className="card">
          <p className="muted small">{expenses ? `${expenses.length} entries · ${inr(total)} total · tap to edit` : "Loading…"}</p>
          {expenses && <ExpenseList expenses={expenses} onSelect={setEditing} />}
        </section>
      )}

      {tab === "loans" && (
        <section className="card">
          {loans?.length === 0 && <p className="muted center">Koi udhaar nahi. Boliye: “Rahul ko 500 udhaar diye”.</p>}
          <ul className="rows">
            {loans?.map((l) => (
              <li key={l._id} className={`row ${l.settled ? "settled" : ""}`}>
                <div className="row-main">
                  <span className="row-title">{l.person}</span>
                  <span className="row-sub">
                    {l.direction === "lent" ? "Aapko milenge" : "Aapko dene hain"} · {dayLabel(l.date)}
                    {l.settled && " · settled ✓"}
                  </span>
                </div>
                <span className={`row-amount ${l.direction === "lent" ? "pos" : "neg"}`}>{inr(l.amount)}</span>
                <div className="row-actions">
                  <button className="btn btn-small" onClick={() => toggleSettled(l)}>{l.settled ? "Undo" : "Settle"}</button>
                  <button className="btn btn-small btn-ghost" onClick={() => deleteLoan(l)} aria-label="Delete">✕</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {editing && (
        <EditExpense
          e={editing}
          onDone={(changed) => {
            setEditing(null);
            if (changed) load();
          }}
        />
      )}
    </div>
  );
}
