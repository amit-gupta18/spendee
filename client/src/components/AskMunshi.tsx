import type { Insights } from "@shared/index";
import { inr } from "@/lib/format";

const STAGE_TIPS = {
  student: { english: "Tips for students", hinglish: "Students ke liye tips" },
  fresher: { english: "Tips for your first job", hinglish: "Pehli job ke tips" },
  professional: { english: "Tips for professionals", hinglish: "Professionals ke liye tips" },
} as const;

const weekdayName = (date: string) => new Date(date + "T00:00:00").toLocaleDateString("en-IN", { weekday: "long" });

/** "Aage ka hisaab" / "Ask Munshi": month-end forecast, this week vs the limit, top savings levers, question chips. */
export function AskMunshi({
  insights,
  lang,
  onAsk,
  disabled,
}: {
  insights: Insights;
  lang: "hinglish" | "english";
  onAsk: (question: string) => void;
  disabled?: boolean;
}) {
  const h = lang === "hinglish";
  const f = insights.forecast;
  const w = f.week;
  const questions = h
    ? ["Main kahan bacha sakta hoon?", "Month end tak kitna jayega?", "Paise kahan gaye?", "Pichle mahine se zyada kharch ho raha hai kya?"]
    : ["Where can I save?", "How much by month end?", "Where did my money go?", "Am I spending more than last month?"];

  const diff = f.projectedMonthEnd - f.lastMonthTotal;
  const trend =
    f.lastMonthTotal <= 0
      ? null
      : Math.abs(diff) < Math.max(50, f.lastMonthTotal * 0.05)
        ? { dir: "same", text: h ? "lagbhag pichle mahine jitna" : "about the same as last month" }
        : diff > 0
          ? { dir: "up", text: h ? `↑ ${inr(diff)} zyada` : `↑ ${inr(diff)} more` }
          : { dir: "down", text: h ? `↓ ${inr(-diff)} kam` : `↓ ${inr(-diff)} less` };

  const week =
    w.limit <= 0
      ? null
      : w.crossedAlready
        ? { tone: "over", text: h ? `Is hafte ki limit ${inr(w.limit)} paar ho chuki hai.` : `You're already over this week's ${inr(w.limit)} limit.` }
        : w.willCross
          ? {
              tone: "warn",
              text: h
                ? `Is pace se hafte ki limit ${inr(w.limit)}${w.crossDate ? ` ${weekdayName(w.crossDate)} tak` : ""} cross hogi.`
                : `At this pace you'll cross the ${inr(w.limit)} weekly limit${w.crossDate ? ` by ${weekdayName(w.crossDate)}` : ""}.`,
            }
          : { tone: "ok", text: h ? `Is hafte limit ke andar: lagbhag ${inr(w.projected)} / ${inr(w.limit)}.` : `This week stays within the limit: about ${inr(w.projected)} of ${inr(w.limit)}.` };

  const levers = insights.levers.slice(0, 3);
  const p = insights.profile;
  const income =
    p.monthlyIncome && p.incomeLeft !== null
      ? { of: p.monthlyIncome, left: p.incomeLeft, pct: Math.round((f.projectedMonthEnd / p.monthlyIncome) * 100) }
      : null;
  const empty = f.entriesThisMonth === 0;

  return (
    <section className="card ask-card" aria-label={h ? "Aage ka hisaab" : "Ask Munshi"}>
      <div className="card-head">
        <div>
          <p className="label ask-kicker">{h ? "Aage ka hisaab" : "Looking ahead"}</p>
          <h2>🔮 {h ? "Munshi se poochho" : "Ask Munshi"}</h2>
        </div>
        <span className="badge">{h ? "andaza" : "estimate"}</span>
      </div>

      <div className="ask-body">
        <div className="ask-hero">
          {empty ? (
            <p className="ask-empty">{h ? "Is mahine abhi koi entry nahi. Kuch kharche boliye, phir forecast dikhega." : "No entries this month yet. Log a few spends to see a forecast."}</p>
          ) : (
            <>
              <p className="label">{h ? "Mahine ke end tak" : "By month end"}</p>
              <strong className="ask-big num">{inr(f.projectedMonthEnd)}</strong>
              <p className="ask-sub">
                {h ? `Abhi tak ${inr(f.monthToDate)}, ${f.daysElapsed} din mein` : `${inr(f.monthToDate)} so far, in ${f.daysElapsed} days`}
              </p>
              <p className="ask-compare">
                {f.lastMonthTotal > 0 ? (
                  <>
                    {h ? "Pichle mahine" : "Last month"}: <strong className="num">{inr(f.lastMonthTotal)}</strong>
                    {trend && <span className={`ask-trend ask-trend-${trend.dir}`}>{trend.text}</span>}
                  </>
                ) : h ? "Pichle mahine ka data nahi hai." : "No data for last month yet."}
              </p>
            </>
          )}
          {income !== null && !empty && (
            <p className={`ask-income ${income.left < 0 ? "ask-income-over" : ""}`}>
              {income.left < 0
                ? h ? `Income ${inr(income.of)} se ${inr(-income.left)} zyada!` : `${inr(-income.left)} more than your ${inr(income.of)} income!`
                : h ? `Income ${inr(income.of)} ka ${income.pct}%, ${inr(income.left)} bachenge` : `${income.pct}% of your ${inr(income.of)} income, ${inr(income.left)} left`}
            </p>
          )}
          {week && !empty && <p className={`ask-week ask-week-${week.tone}`}>{week.text}</p>}
        </div>

        <div className="ask-levers">
          <p className="label">{h ? "Kahan bacha sakte ho" : "Where you could save"}</p>
          {levers.length > 0 ? (
            <ul>
              {levers.map((l) => (
                <li key={l.kind}>
                  <span>{l.title[lang]}</span>
                  <strong className="num">~{inr(l.monthly)}/{h ? "mahina" : "month"}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">{h ? "Abhi koi bada leak nahi dikh raha." : "No big leaks spotted yet."}</p>
          )}
          {levers.length > 0 && <p className="muted small ask-note">{h ? "Andaza hai, aapki apni entries se." : "Estimates, from your own entries."}</p>}
          {insights.tips.length > 0 && (
            <div className="ask-tips">
              <p className="label">{STAGE_TIPS[insights.profile.lifeStage ?? "student"][lang]}</p>
              <ul>
                {insights.tips.map((t) => (
                  <li key={t.english}>{t[lang]}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="ask-chips">
        <span className="label">{h ? "Poochho:" : "Ask:"}</span>
        {questions.map((q) => (
          <button key={q} type="button" className="ask-chip" onClick={() => onAsk(q)} disabled={disabled}>
            {q}
          </button>
        ))}
      </div>
    </section>
  );
}
