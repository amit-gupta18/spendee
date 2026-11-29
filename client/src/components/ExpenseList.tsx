import type { Expense } from "@shared/index";
import { dayLabel, inr } from "@/lib/format";

const TYPE_CLASS = { Need: "tag-need", Want: "tag-want", Saving: "tag-saving" } as const;

export function ExpenseRow({ e, onClick }: { e: Expense; onClick?: () => void }) {
  return (
    <li className={`row ${onClick ? "clickable" : ""}`} onClick={onClick}>
      <div className="row-main">
        <span className="row-title">
          {e.description}
          {e.split && <span className="chip small-chip">÷{e.split.people}</span>}
          {e.planned === false && <span className="chip small-chip chip-impulse">⚡</span>}
          {e.fee && <span className="chip small-chip chip-fee">🧾 fee</span>}
        </span>
        <span className="row-sub">
          <span className={`dot ${TYPE_CLASS[e.type]}`} /> {e.category} · {e.paymentMode}
        </span>
      </div>
      <span className="row-amount">{inr(e.amount)}</span>
    </li>
  );
}

export function ExpenseList({ expenses, onSelect, groupByDay = true }: { expenses: Expense[]; onSelect?: (e: Expense) => void; groupByDay?: boolean }) {
  if (expenses.length === 0) return <p className="muted center">Abhi koi entry nahi. Mic dabaiye aur boliye!</p>;
  if (!groupByDay)
    return (
      <ul className="rows">
        {expenses.map((e) => (
          <ExpenseRow key={e._id} e={e} onClick={onSelect && (() => onSelect(e))} />
        ))}
      </ul>
    );
  const groups = new Map<string, Expense[]>();
  for (const e of expenses) groups.set(e.date, [...(groups.get(e.date) ?? []), e]);
  return (
    <div>
      {[...groups.entries()].map(([date, list]) => (
        <section key={date} className="day-group">
          <h3 className="day-head">
            <span>{dayLabel(date)}</span>
            <span className="muted">{inr(list.reduce((s, e) => s + e.amount, 0))}</span>
          </h3>
          <ul className="rows">
            {list.map((e) => (
              <ExpenseRow key={e._id} e={e} onClick={onSelect && (() => onSelect(e))} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
