import type { Expense, ReplyLanguage } from "@shared/index";
import { dayLabel, inr } from "@/lib/format";

/** `columns`: from 720px the row lays out as a table line (description | category | mode | amount). Phones keep the stacked row. */
export function ExpenseRow({ e, onClick, columns = false }: { e: Expense; onClick?: () => void; columns?: boolean }) {
  const clickable = Boolean(onClick);
  return (
    <li
      className={`row ${clickable ? "clickable" : ""} ${columns ? "row-cols" : ""}`}
      onClick={onClick}
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={
        clickable
          ? (ev) => {
              if (ev.key === "Enter" || ev.key === " ") {
                ev.preventDefault();
                onClick?.();
              }
            }
          : undefined
      }
    >
      <span className="row-bar" data-type={e.type} title={e.type} aria-hidden />
      <span className="sr-only">{e.type}: </span>
      <div className="row-main">
        <span className="row-title">
          <span className="row-name">{e.description}</span>
          {e.split && <span className="chip small-chip">÷{e.split.people}</span>}
          {e.planned === false && <span className="chip small-chip chip-impulse">⚡</span>}
          {e.fee && <span className="chip small-chip chip-fee">🧾 fee</span>}
        </span>
        <span className="row-sub">
          {e.category} · {e.paymentMode}
        </span>
      </div>
      {columns && (
        <>
          <span className="row-col row-cat">{e.category}</span>
          <span className="row-col row-mode">{e.paymentMode}</span>
        </>
      )}
      <span className="row-amount num">{inr(e.amount)}</span>
    </li>
  );
}

/** Friendly empty state that tells the user what to say. */
export function EmptySay({ title, lead, say }: { title: string; lead: string; say: string[] }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      <p className="muted">{lead}</p>
      <p className="say-row">
        {say.map((s) => (
          <span key={s} className="say">“{s}”</span>
        ))}
      </p>
    </div>
  );
}

/** Column header for the table layout; visual only (each row already reads as one button). */
function RowHead({ h }: { h: boolean }) {
  return (
    <div className="row-head" aria-hidden>
      <span />
      <span>{h ? "Kya" : "What"}</span>
      <span>Category</span>
      <span>{h ? "Kaise" : "Paid by"}</span>
      <span className="row-head-amt">{h ? "Kitna" : "Amount"}</span>
    </div>
  );
}

export function ExpenseList({ expenses, onSelect, groupByDay = true, columns = false, lang = "english" }: {
  expenses: Expense[];
  onSelect?: (e: Expense) => void;
  groupByDay?: boolean;
  columns?: boolean;
  lang?: ReplyLanguage;
}) {
  const h = lang === "hinglish";
  if (expenses.length === 0)
    return h
      ? <EmptySay title="Abhi koi entry nahi" lead="Mic dabaiye aur boliye, jaise:" say={["chai 20 cash", "momos 200 UPI"]} />
      : <EmptySay title="No entries yet" lead="Tap the mic and say something like:" say={["chai 20 cash", "momos 200 UPI"]} />;
  if (!groupByDay)
    return (
      <>
        {columns && <RowHead h={h} />}
        <ul className="rows">
          {expenses.map((e) => (
            <ExpenseRow key={e._id} e={e} columns={columns} onClick={onSelect && (() => onSelect(e))} />
          ))}
        </ul>
      </>
    );
  const groups = new Map<string, Expense[]>();
  for (const e of expenses) groups.set(e.date, [...(groups.get(e.date) ?? []), e]);
  return (
    <div className="day-groups">
      {columns && <RowHead h={h} />}
      {[...groups.entries()].map(([date, list]) => (
        <section key={date} className="day-group">
          <h3 className="day-head">
            <span className="label">{dayLabel(date, lang)}</span>
            <span className="day-total num">{inr(list.reduce((s, e) => s + e.amount, 0))}</span>
          </h3>
          <ul className="rows">
            {list.map((e) => (
              <ExpenseRow key={e._id} e={e} columns={columns} onClick={onSelect && (() => onSelect(e))} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
