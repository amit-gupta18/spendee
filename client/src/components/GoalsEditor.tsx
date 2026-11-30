"use client";

import type { Goal, GoalPlan } from "@shared/index";
import { useState } from "react";
import { GoalBar, goalNeed, goalStatus } from "@/components/GoalsCard";
import { api } from "@/lib/api";
import { inr, longDate } from "@/lib/format";

interface Draft {
  name: string;
  target: string;
  saved: string;
  deadline: string;
}

const EMPTY: Draft = { name: "", target: "", saved: "", deadline: "" };
const digits = (s: string) => s.replace(/\D/g, "");

function GoalForm({ draft, setDraft, onSubmit, onCancel, submitLabel, busy, showSaved }: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  submitLabel: string;
  busy: boolean;
  showSaved: boolean;
}) {
  return (
    <form
      className="form goal-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <label>
        Goal
        <input value={draft.name} maxLength={60} placeholder="Goa trip" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      </label>
      <div className="form-pair">
        <label>
          Target
          <span className="money-input">
            <span className="money-prefix" aria-hidden>₹</span>
            <input inputMode="numeric" placeholder="50000" aria-label="Target (₹)" value={draft.target} onChange={(e) => setDraft({ ...draft, target: digits(e.target.value) })} />
          </span>
        </label>
        <label>
          By (optional)
          <input type="date" value={draft.deadline} onChange={(e) => setDraft({ ...draft, deadline: e.target.value })} />
        </label>
      </div>
      {showSaved && (
        <label>
          Saved so far
          <span className="money-input">
            <span className="money-prefix" aria-hidden>₹</span>
            <input inputMode="numeric" placeholder="0" aria-label="Saved so far (₹)" value={draft.saved} onChange={(e) => setDraft({ ...draft, saved: digits(e.target.value) })} />
          </span>
        </label>
      )}
      <div className="inline goal-form-actions">
        <button type="submit" className="btn btn-primary" disabled={busy || !draft.name.trim() || !Number(draft.target)}>{submitLabel}</button>
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

/** Settings: list, add, edit and delete savings goals, with progress and the ₹/month each needs. */
export function GoalsEditor({ goals, plans, onChange, flash }: {
  goals: Goal[];
  plans: GoalPlan[];
  onChange: () => void;
  flash: (text: string, ok: boolean) => void;
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [edit, setEdit] = useState<Draft>(EMPTY);
  const [armed, setArmed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const planOf = (id: string) => plans.find((p) => p.id === id);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      flash(ok, true);
      onChange();
      return true;
    } catch (e) {
      flash((e as Error).message, false);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    const ok = await run(() => api.addGoal({ name: draft.name.trim(), target: Number(draft.target), deadline: draft.deadline || null }), "Goal added ✓");
    if (ok) setDraft(EMPTY);
  };
  const save = async (id: string) => {
    const ok = await run(
      () => api.updateGoal(id, { name: edit.name.trim(), target: Number(edit.target), saved: Number(edit.saved || 0), deadline: edit.deadline || null }),
      "Goal saved ✓",
    );
    if (ok) setEditing(null);
  };
  const remove = (id: string) => {
    if (armed !== id) {
      setArmed(id);
      setTimeout(() => setArmed((a) => (a === id ? null : a)), 3000);
      return;
    }
    setArmed(null);
    void run(() => api.deleteGoal(id), "Goal deleted");
  };

  return (
    <>
      {goals.length === 0 ? (
        <p className="muted small">No goals yet. Add one below, or say “Save 50000 for a Goa trip by June”.</p>
      ) : (
        <ul className="goal-list goal-list-settings">
          {goals.map((g) => {
            const plan = planOf(g._id);
            if (editing === g._id) {
              return (
                <li key={g._id} className="goal goal-editing">
                  <GoalForm draft={edit} setDraft={setEdit} onSubmit={() => save(g._id)} onCancel={() => setEditing(null)} submitLabel="Save" busy={busy} showSaved />
                </li>
              );
            }
            const st = plan ? goalStatus(plan, false) : null;
            const need = plan ? goalNeed(plan, false) : null;
            return (
              <li key={g._id} className="goal">
                <div className="goal-top">
                  <span className="goal-name">{g.name}</span>
                  <span className="goal-pct num">{plan?.percent ?? Math.min(100, Math.floor((g.saved / g.target) * 100))}%</span>
                </div>
                <p className="goal-amounts">
                  <strong className="num">{inr(g.saved)}</strong> <span className="muted">of {inr(g.target)}{g.deadline ? ` · by ${longDate(g.deadline)}` : ""}</span>
                </p>
                {plan && <GoalBar g={plan} h={false} />}
                {need && <p className="goal-need small">{need}</p>}
                {st && <span className={`badge goal-status goal-status-${st.tone}`}>{st.text}</span>}
                <div className="goal-actions">
                  <button
                    type="button"
                    className="btn btn-small btn-ghost"
                    onClick={() => {
                      setEditing(g._id);
                      setEdit({ name: g.name, target: String(g.target), saved: String(g.saved ?? 0), deadline: g.deadline ?? "" });
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className={`btn btn-small ${armed === g._id ? "btn-danger armed" : "btn-ghost"}`}
                    onClick={() => remove(g._id)}
                    disabled={busy}
                    aria-label={armed === g._id ? `Delete ${g.name}: tap again to confirm` : `Delete ${g.name}`}
                  >
                    {armed === g._id ? "Sure? Delete" : "Delete"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <h3 className="label goal-add-title">Add a goal</h3>
      <GoalForm draft={draft} setDraft={setDraft} onSubmit={add} submitLabel="Add goal" busy={busy} showSaved={false} />
    </>
  );
}
