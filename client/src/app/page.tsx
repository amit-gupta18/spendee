"use client";

import type { Expense, Summary } from "@shared/index";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActionCard } from "@/components/ActionCard";
import { AskMunshi } from "@/components/AskMunshi";
import { ConfirmCard } from "@/components/ConfirmCard";
import { ExpenseList } from "@/components/ExpenseList";
import { FeeXray } from "@/components/FeeXray";
import { GoalsCard } from "@/components/GoalsCard";
import { MicButton } from "@/components/MicButton";
import { ProfilePrompt } from "@/components/ProfilePrompt";
import { SpendBar } from "@/components/SpendBar";
import { StatusBadges } from "@/components/StatusBadges";
import { api } from "@/lib/api";
import { APP_TAGLINE, APP_TAGLINE_EN, EXAMPLE_PHRASES } from "@/lib/config";
import { useHealth, useInsights, useSettings, useSummary } from "@/lib/data";
import { inr, shortDay } from "@/lib/format";
import { useVoiceAssistant } from "@/lib/useVoice";

export default function Home() {
  const { health, offline } = useHealth();
  const ready = health?.db === "up";
  const { settings, setSettings } = useSettings(ready);
  const { summary, setSummary, refresh } = useSummary(ready);
  const { insights, refresh: refreshInsights } = useInsights(ready);
  const [recent, setRecent] = useState<Expense[]>([]);
  const [text, setText] = useState("");
  const textRef = useRef<HTMLInputElement>(null);

  const loadRecent = useCallback(() => {
    api.expenses(8).then(setRecent).catch(() => {});
  }, []);
  useEffect(() => {
    if (ready) loadRecent();
  }, [ready, loadRecent]);

  const onSaved = useCallback(
    (s?: Summary) => {
      if (s) setSummary(s);
      else refresh();
      loadRecent();
      refreshInsights();
    },
    [loadRecent, refresh, refreshInsights, setSummary],
  );

  const v = useVoiceAssistant({ health, settings, onSaved });

  const useLimit = useCallback(
    (weeklyLimit: number) => {
      api.saveSettings({ weeklyLimit }).then((s) => {
        setSettings(s);
        refresh();
        refreshInsights();
      }).catch(() => {});
    },
    [refresh, refreshInsights, setSettings],
  );
  const profileEmpty = !!insights && insights.profile.lifeStage === null && insights.profile.monthlyIncome === null;
  const h = v.lang === "hinglish";

  useEffect(() => {
    if (v.wantText) textRef.current?.focus();
  }, [v.wantText]);

  // Set after mount so the server-rendered HTML never disagrees with the client's clock.
  const [today, setToday] = useState("");
  useEffect(() => {
    setToday(new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" }));
  }, []);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!text.trim()) return;
    void v.submitText(text);
    setText("");
  };

  const status =
    v.phase === "listening"
      ? h ? "Sun raha hoon… (chup hote hi ruk jaunga)" : "Listening… (stops when you pause)"
      : v.phase === "thinking"
        ? h ? "Samajh raha hoon…" : "Thinking…"
        : v.phase === "speaking"
          ? h ? "Bol raha hoon…" : "Speaking…"
          : h ? "Mic dabaiye aur boliye" : "Tap the mic and speak";

  const max7 = Math.max(1, ...(summary?.last7Days.map((d) => d.amount) ?? [1]));

  return (
    <>
      <div className="home">
        <header className="home-hero">
          <h1 className="title tagline">{h ? APP_TAGLINE : APP_TAGLINE_EN}</h1>
          <div className="home-meta">
            {today && <span className="home-date">{today}</span>}
            <div className="home-badges">
              <StatusBadges health={health} offline={offline} />
            </div>
          </div>
        </header>

        {offline && (
          <div className="notice notice-error">
            {h ? "Server se connect nahi ho raha. " : "Can't reach the server. "}
            <code>docker compose up</code> {h ? "chal raha hai? Retry ho raha hai…" : "running? Retrying…"}
          </div>
        )}
        {!v.voiceAvailable && health && (
          <div className="notice notice-warn">
            {h ? "Voice ke liye Chrome use kariye (desktop ya Android). Tab tak neeche type kariye." : "Use Chrome (desktop or Android) for voice. Meanwhile, type below."}
          </div>
        )}
        {v.notice && (
          <div className={`notice notice-${v.notice.kind}`} onClick={v.dismissNotice}>
            {v.notice.text}
          </div>
        )}

        {/* Bento grid from 640px of content width (see home.css); a plain column on phones. */}
        <div className={`home-grid${summary ? "" : " home-grid-solo"}`}>
          <section className={`voice-card card card-haldi voice-${v.phase}`}>
            <MicButton phase={v.phase} level={v.level} onStart={v.listen} onStop={v.stopListening} disabled={offline} />
            <div className="voice-side">
              <p className={`status status-${v.phase}`} aria-live="polite">{status}</p>
              {((v.interim || v.heard) || (v.reply && !v.pending)) && (
                <div className="bubbles">
                  {(v.interim || v.heard) && (
                    <p className="bubble bubble-user">“{v.phase === "listening" ? v.interim || "…" : v.heard}”</p>
                  )}
                  {v.reply && !v.pending && <p className="bubble bubble-bot">🗣️ {v.reply}</p>}
                </div>
              )}
              {v.followUp && !v.pending && (
                <div className="followup">
                  <button type="button" className="btn btn-small" onClick={() => void v.submitText("plan tha")}>✓ {h ? "Plan tha" : "Planned"}</button>
                  <button type="button" className="btn btn-small chip-impulse" onClick={() => void v.submitText("mann kiya")}>⚡ {h ? "Mann kiya" : "Impulse"}</button>
                  <button type="button" className="btn btn-small btn-ghost" onClick={() => void v.submitText("skip")}>{h ? "Chhodo" : "Skip"}</button>
                </div>
              )}
              {v.canUndo && !v.pending && !v.followUp && v.phase === "idle" && (
                <div className="after-save">
                  <button type="button" className="link" onClick={() => void v.undo()}>↩ {h ? "Undo (ya boliye “last wala hatao”)" : "Undo (or say “undo”)"}</button>
                </div>
              )}

              <form className="textbox" onSubmit={submit}>
                <input
                  ref={textRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={v.pending ? (h ? "haan / nahi / 300 tha…" : "yes / no / 300…") : h ? "Ya type kariye: momos 200 upi" : "Or type: momos 200 upi"}
                  aria-label="Type an entry"
                  disabled={offline}
                />
                <button className="btn btn-primary send-btn" disabled={!text.trim() || offline}>
                  {h ? "Bhejo" : "Send"}
                </button>
              </form>
            </div>

            <div className="examples">
              <span className="label examples-label">{h ? "Try karein:" : "Try:"}</span>
              <div className="examples-scroll">
                {EXAMPLE_PHRASES.map((p) => (
                  <button key={p} type="button" className="example" onClick={() => void v.submitText(p)} disabled={offline || !!v.pending}>
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {v.answer && (
            <section className="card answer">
              <div className="card-head">
                <h2 className="num">{inr(v.answer.total)}</h2>
                <button type="button" className="icon-btn" onClick={v.dismissAnswer} aria-label={h ? "Band karo" : "Close"}>✕</button>
              </div>
              <p>{v.answer.reply}</p>
              {v.answer.matches.length > 0 && <ExpenseList expenses={v.answer.matches} groupByDay={false} lang={v.lang} />}
            </section>
          )}

          {summary && (
            <section className="stats" aria-label={h ? "Kharch ka hisaab" : "Spending summary"}>
              <div className="card week-card">
                <SpendBar spent={summary.week} limit={summary.weeklyLimit} label={h ? "Is hafte" : "This week"} lang={v.lang} />
              </div>

              <div className="stat-grid">
                <div className="stat">
                  <span className="label">{h ? "Aaj" : "Today"}</span>
                  <strong className="stat-num num">{inr(summary.today)}</strong>
                </div>
                <div className="stat">
                  <span className="label">{h ? "Is mahine" : "This month"}</span>
                  <strong className="stat-num num">{inr(summary.month)}</strong>
                </div>
                <div className="stat stat-pos">
                  <span className="label">{h ? "Lene hain" : "Owed to you"}</span>
                  <strong className="stat-num num pos">{inr(summary.owedToMe)}</strong>
                </div>
                <div className="stat stat-neg">
                  <span className="label">{h ? "Dene hain" : "You owe"}</span>
                  <strong className="stat-num num neg">{inr(summary.iOwe)}</strong>
                </div>
              </div>
            </section>
          )}

          <ProfilePrompt
            empty={profileEmpty}
            lang={v.lang}
            onSaved={(s) => {
              setSettings(s);
              refreshInsights();
            }}
          />

          {insights && <AskMunshi insights={insights} lang={v.lang} onAsk={(q) => void v.submitText(q)} disabled={offline || !!v.pending} />}

          {insights && <GoalsCard insights={insights} lang={v.lang} onUseLimit={useLimit} />}

          {summary && (
            <section className="card trend-card" aria-label={h ? "Is mahine ka split" : "This month's split"}>
              <p className="label">{h ? "Is mahine ka split" : "This month's split"}</p>
              <div className="split-bar" aria-label="Need, want, saving this month">
                {(["Need", "Want", "Saving"] as const).map((t) =>
                  summary.byType[t] > 0 ? (
                    <span key={t} className={`seg seg-${t.toLowerCase()}`} style={{ flex: summary.byType[t] }} title={`${t}: ${inr(summary.byType[t])}`} />
                  ) : null,
                )}
              </div>
              <div className="legend">
                <span><i className="dot tag-need" /> Need {inr(summary.byType.Need)}</span>
                <span><i className="dot tag-want" /> Want {inr(summary.byType.Want)}</span>
                <span><i className="dot tag-saving" /> Future Me {inr(summary.byType.Saving)}</span>
                {summary.impulsePercent !== null && <span className="chip chip-impulse">⚡ {summary.impulsePercent}% impulse</span>}
              </div>

              <p className="label spark-label">{h ? "Pichhle 7 din" : "Last 7 days"}</p>
              <div className="spark" aria-label="Last 7 days">
                {summary.last7Days.map((d, i, all) => (
                  <div key={d.date} className={`spark-col${i === all.length - 1 ? " spark-today" : ""}`} title={`${d.date}: ${inr(d.amount)}`}>
                    <div className="spark-bar" style={{ height: `${Math.max(3, (d.amount / max7) * 100)}%` }} />
                    <span>{shortDay(d.date)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {summary && <FeeXray fees={summary.fees} lang={v.lang} />}

          <section className="card home-recent">
            <div className="card-head">
              <h2>{h ? "Haal ki entries" : "Recent"}</h2>
              <Link href="/expenses" className="link">{h ? "Sab dekho →" : "See all →"}</Link>
            </div>
            {ready ? <ExpenseList expenses={recent} groupByDay={false} lang={v.lang} /> : <p className="muted center">…</p>}
          </section>
        </div>
      </div>

      {/* Sheets sit outside .home: it is a size container, which would trap their position: fixed. */}
      {v.pending?.action && (
        <ActionCard
          action={v.pending.action}
          reply={v.reply}
          phase={v.phase}
          lang={v.lang}
          onYes={v.save}
          onNo={v.cancel}
          onListen={v.phase === "listening" ? v.stopListening : v.listen}
        />
      )}
      {v.pending && !v.pending.action && (
        <ConfirmCard
          items={v.pending.items}
          reply={v.reply}
          phase={v.phase}
          source={v.pending.source}
          lang={v.lang}
          onChange={v.updateItem}
          onRemove={v.removeItem}
          onSave={v.save}
          onCancel={v.cancel}
          onListen={v.phase === "listening" ? v.stopListening : v.listen}
        />
      )}
    </>
  );
}
