"use client";

import type { Expense, Summary } from "@shared/index";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmCard } from "@/components/ConfirmCard";
import { ExpenseList } from "@/components/ExpenseList";
import { MicButton } from "@/components/MicButton";
import { SpendBar } from "@/components/SpendBar";
import { StatusBadges } from "@/components/StatusBadges";
import { api } from "@/lib/api";
import { APP_NAME, APP_TAGLINE, EXAMPLE_PHRASES } from "@/lib/config";
import { useHealth, useSettings, useSummary } from "@/lib/data";
import { inr, shortDay } from "@/lib/format";
import { useVoiceAssistant } from "@/lib/useVoice";

export default function Home() {
  const { health, offline } = useHealth();
  const ready = health?.db === "up";
  const { settings } = useSettings(ready);
  const { summary, setSummary, refresh } = useSummary(ready);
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
    },
    [loadRecent, refresh, setSummary],
  );

  const v = useVoiceAssistant({ health, settings, onSaved });
  const h = v.lang === "hinglish";

  useEffect(() => {
    if (v.wantText) textRef.current?.focus();
  }, [v.wantText]);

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
    <div className="home">
      <div className="home-head">
        <div>
          <h1 className="title">{APP_NAME}</h1>
          <p className="muted">{APP_TAGLINE}</p>
        </div>
        <StatusBadges health={health} offline={offline} />
      </div>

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

      <section className="voice-card card">
        <MicButton phase={v.phase} level={v.level} onStart={v.listen} onStop={v.stopListening} disabled={offline} />
        <p className="status" aria-live="polite">{status}</p>
        {(v.interim || v.heard) && (
          <p className="bubble bubble-user">“{v.phase === "listening" ? v.interim || "…" : v.heard}”</p>
        )}
        {v.reply && !v.pending && <p className="bubble bubble-bot">🗣️ {v.reply}</p>}

        <form className="textbox" onSubmit={submit}>
          <input
            ref={textRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={v.pending ? (h ? "haan / nahi / 300 tha…" : "yes / no / 300…") : h ? "Ya type kariye: momos 200 upi" : "Or type: momos 200 upi"}
            aria-label="Type an entry"
            disabled={offline}
          />
          <button className="btn btn-primary" disabled={!text.trim() || offline}>
            {h ? "Bhejo" : "Send"}
          </button>
        </form>

        <div className="examples">
          <span className="muted small">{h ? "Try karein:" : "Try:"}</span>
          {EXAMPLE_PHRASES.map((p) => (
            <button key={p} type="button" className="example" onClick={() => void v.submitText(p)} disabled={offline || !!v.pending}>
              {p}
            </button>
          ))}
        </div>
      </section>

      {v.answer && (
        <section className="card answer">
          <div className="card-head">
            <h2>{inr(v.answer.total)}</h2>
            <button className="link" onClick={v.dismissAnswer}>✕</button>
          </div>
          <p>{v.answer.reply}</p>
          {v.answer.matches.length > 0 && <ExpenseList expenses={v.answer.matches} groupByDay={false} />}
        </section>
      )}

      {summary && (
        <section className="card stats">
          <div className="stat-row">
            <div className="stat">
              <span className="muted small">{h ? "Aaj" : "Today"}</span>
              <strong>{inr(summary.today)}</strong>
            </div>
            <div className="stat">
              <span className="muted small">{h ? "Is mahine" : "This month"}</span>
              <strong>{inr(summary.month)}</strong>
            </div>
            <div className="stat">
              <span className="muted small">{h ? "Lene hain" : "Owed to you"}</span>
              <strong className="pos">{inr(summary.owedToMe)}</strong>
            </div>
            <div className="stat">
              <span className="muted small">{h ? "Dene hain" : "You owe"}</span>
              <strong className="neg">{inr(summary.iOwe)}</strong>
            </div>
          </div>
          <SpendBar spent={summary.week} limit={summary.weeklyLimit} />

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

          <div className="spark" aria-label="Last 7 days">
            {summary.last7Days.map((d) => (
              <div key={d.date} className="spark-col" title={`${d.date}: ${inr(d.amount)}`}>
                <div className="spark-bar" style={{ height: `${Math.max(3, (d.amount / max7) * 100)}%` }} />
                <span>{shortDay(d.date)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <h2>{h ? "Haal ki entries" : "Recent"}</h2>
          <Link href="/expenses" className="link">{h ? "Sab dekho →" : "See all →"}</Link>
        </div>
        {ready ? <ExpenseList expenses={recent} groupByDay={false} /> : <p className="muted center">…</p>}
      </section>

      {v.pending && (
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
    </div>
  );
}
