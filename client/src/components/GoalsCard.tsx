"use client";

import type { GoalPlan, Insights, ReplyLanguage } from "@shared/index";
import Link from "next/link";
import { inr, longDate } from "@/lib/format";

type Tone = "ok" | "warn" | "over" | "quiet";

/** The status in words (never colour alone), plus a tone for the badge and the bar. */
export function goalStatus(g: GoalPlan, h: boolean): { text: string; tone: Tone } {
  switch (g.status) {
    case "done":
      return { text: h ? "Poora ho gaya 🎉" : "Reached 🎉", tone: "ok" };
    case "on-track":
      return { text: h ? "✓ Sahi raaste par" : "✓ On track", tone: "ok" };
    case "behind":
      return { text: h ? `${inr(g.shortBy)}/mahina kam` : `Short by ${inr(g.shortBy)}/month`, tone: "warn" };
    case "no-deadline":
      return { text: h ? "Koi deadline nahi" : "No deadline", tone: "quiet" };
    default:
      return { text: h ? "Pace check ke liye income batao" : "Add your income to check pace", tone: "quiet" };
  }
}

/** "₹6,000/month to reach it by 30 Jun 2027" */
export function goalNeed(g: GoalPlan, h: boolean): string | null {
  if (g.status === "done" || !g.deadline || g.perMonth === null) return null;
  return h ? `${longDate(g.deadline)} tak ${inr(g.perMonth)}/mahina` : `${inr(g.perMonth)}/month to reach it by ${longDate(g.deadline)}`;
}

export function GoalBar({ g, h }: { g: GoalPlan; h: boolean }) {
  const tone = goalStatus(g, h).tone;
  return (
    <div
      className="bar goal-bar"
      role="progressbar"
      aria-valuenow={g.percent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={h ? `${g.name}: ${g.percent}% jama` : `${g.name}: ${g.percent}% saved`}
    >
      <div className={`bar-fill ${tone === "warn" ? "bar-warn" : "bar-ok"}`} style={{ width: `${g.percent}%` }} />
    </div>
  );
}

/** Home: goal progress, the ₹/month each needs and whether the current pace gets there. */
export function GoalsCard({ insights, lang, onUseLimit }: { insights: Insights; lang: ReplyLanguage; onUseLimit?: (limit: number) => void }) {
  const h = lang === "hinglish";
  const p = insights.profile;
  const goals = insights.goals;
  const limitNow = insights.forecast.week.limit;
  const suggested = p.suggestedWeeklyLimit;

  return (
    <section className="card goals-card" aria-label={h ? "Goals" : "Your goals"}>
      <div className="card-head">
        <div>
          <p className="label goals-kicker">{h ? "Bachat ke goals" : "Saving for"}</p>
          <h2>🎯 {h ? "Goals" : "Your goals"}</h2>
        </div>
        <Link href="/settings#goals" className="link">{h ? "Badlo →" : "Manage →"}</Link>
      </div>

      {(p.savingsRate !== null || suggested !== null) && (
        <div className="goals-profile">
          {p.savingsRate !== null && (
            <div className="goals-stat">
              <span className="label">{h ? "Bachat dar" : "Savings rate"}</span>
              <strong className={`num ${p.savingsRate < 0 ? "neg" : ""}`}>{Math.round(p.savingsRate * 100)}%</strong>
              <span className="small muted">{h ? "is pace se, income ka" : "of income, at this pace"}</span>
            </div>
          )}
          {suggested !== null && (
            <div className="goals-stat">
              <span className="label">{h ? "Sahi weekly limit" : "Suggested weekly limit"}</span>
              <strong className="num">{inr(suggested)}</strong>
              {onUseLimit && suggested !== limitNow ? (
                <button type="button" className="link goals-use" onClick={() => onUseLimit(suggested)}>
                  {h ? `Ye limit rakho (abhi ${inr(limitNow)})` : `Use it (now ${inr(limitNow)})`}
                </button>
              ) : (
                <span className="small muted">{h ? "goals ke baad" : "after your goals"}</span>
              )}
            </div>
          )}
        </div>
      )}

      {goals.length === 0 ? (
        <div className="goals-empty">
          <p>{h ? "Abhi koi goal nahi." : "No goals yet."}</p>
          <p className="muted small">
            {h ? "Boliye: " : "Say: "}
            <kbd className="say">{h ? "Goa trip ke liye June tak 50000 bachana hai" : "Save 50000 for a Goa trip by June"}</kbd>
          </p>
        </div>
      ) : (
        <ul className="goal-list">
          {goals.map((g) => {
            const st = goalStatus(g, h);
            const need = goalNeed(g, h);
            return (
              <li key={g.id} className="goal">
                <div className="goal-top">
                  <span className="goal-name">{g.name}</span>
                  <span className="goal-pct num">{g.percent}%</span>
                </div>
                <p className="goal-amounts">
                  <strong className="num">{inr(g.saved)}</strong> <span className="muted">{h ? `/ ${inr(g.target)}` : `of ${inr(g.target)}`}</span>
                </p>
                <GoalBar g={g} h={h} />
                {need && <p className="goal-need small">{need}</p>}
                <span className={`badge goal-status goal-status-${st.tone}`}>{st.text}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
