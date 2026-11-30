"use client";

import { LIFE_STAGES, type Goal, type GoalPlan, type LifeStage, type Settings } from "@shared/index";
import { useCallback, useEffect, useRef, useState } from "react";
import { GoalsEditor } from "@/components/GoalsEditor";
import { StatusBadges } from "@/components/StatusBadges";
import { api } from "@/lib/api";
import { API_URL, APP_NAME } from "@/lib/config";
import { useHealth, useSettings } from "@/lib/data";
import { hasRecorder, hasWebSpeech, speakBrowser } from "@/lib/speech";

const STAGE_LABEL: Record<LifeStage, string> = { student: "Student", fresher: "Fresher", professional: "Working professional" };

export default function SettingsPage() {
  const { health, offline } = useHealth();
  const ready = health?.db === "up";
  const { settings, setSettings } = useSettings(ready);
  const [limit, setLimit] = useState("");
  const [income, setIncome] = useState("");
  const [goals, setGoals] = useState<Goal[]>([]);
  const [plans, setPlans] = useState<GoalPlan[]>([]);
  const [suggested, setSuggested] = useState<number | null>(null);
  const [saved, setSaved] = useState<{ text: string; ok: boolean } | null>(null);
  const [support, setSupport] = useState({ webSpeech: false, recorder: false });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setSupport({ webSpeech: hasWebSpeech(), recorder: hasRecorder() }), []);
  useEffect(() => {
    if (settings) {
      setLimit(String(settings.weeklyLimit));
      setIncome(settings.monthlyIncome === null ? "" : String(settings.monthlyIncome));
    }
  }, [settings]);

  // Goals, plus their plans (₹/month, on track or not) from the insights.
  const loadGoals = useCallback(() => {
    api.goals().then(setGoals).catch(() => {});
    api.insights().then((i) => {
      setPlans(i.goals);
      setSuggested(i.profile.suggestedWeeklyLimit);
    }).catch(() => {});
  }, []);
  useEffect(() => {
    if (ready) loadGoals();
  }, [ready, loadGoals]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const flash = (text: string, ok: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    setSaved({ text, ok });
    timer.current = setTimeout(() => setSaved(null), ok ? 1500 : 4000);
  };

  const update = async (patch: Partial<Settings>) => {
    try {
      const s = await api.saveSettings(patch);
      setSettings(s);
      flash("Saved ✓", true);
      if ("monthlyIncome" in patch || "payday" in patch || "lifeStage" in patch) loadGoals();
    } catch (e) {
      flash((e as Error).message, false);
    }
  };

  const aiOn = health?.ai === "on";
  const h = settings?.replyLanguage === "hinglish";

  return (
    <div className="settings">
      <h1 className="title">Settings</h1>
      {offline && <div className="notice notice-error">Server offline. Retrying…</div>}
      <div className={`settings-grid ${settings ? "" : "loading"}`}>
        {settings && (
          <>
            <section className="card settings-card form set-profile" aria-labelledby="profile-title">
              <h2 id="profile-title">Profile</h2>
              <p className="muted small set-lead">Munshi uses this to compare spending with your income, pace your goals and pick tips. All optional.</p>
              <fieldset>
                <legend>Life stage</legend>
                <div className="seg-control seg-wrap">
                  {LIFE_STAGES.map((l) => (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={settings.lifeStage === l}
                      className={settings.lifeStage === l ? "active" : ""}
                      onClick={() => update({ lifeStage: settings.lifeStage === l ? null : l })}
                    >
                      {STAGE_LABEL[l]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <form
                className="form"
                onSubmit={(e) => {
                  e.preventDefault();
                  update({ monthlyIncome: income ? Number(income) : null });
                }}
              >
                <label htmlFor="monthly-income">Monthly income or allowance</label>
                <div className="inline limit-row">
                  <span className="money-input">
                    <span className="money-prefix" aria-hidden>₹</span>
                    <input id="monthly-income" inputMode="numeric" placeholder="Not set" value={income} onChange={(e) => setIncome(e.target.value.replace(/\D/g, ""))} />
                  </span>
                  <button type="submit" className="btn btn-primary" disabled={(income ? Number(income) : null) === settings.monthlyIncome}>Save</button>
                </div>
              </form>
              <label className="form-row" htmlFor="payday">
                <span>Payday</span>
                <select id="payday" value={settings.payday ?? ""} onChange={(e) => update({ payday: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">Not set</option>
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>{d === 31 ? "Last day of the month" : `${d}${d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th"} of the month`}</option>
                  ))}
                </select>
              </label>
              <p className="muted small">Or say “My salary is 40000”, “I'm a student”, “My payday is the 1st”.</p>
            </section>

            <section className="card settings-card set-goals" id="goals" aria-labelledby="goals-title">
              <h2 id="goals-title">Goals</h2>
              <GoalsEditor goals={goals} plans={plans} onChange={loadGoals} flash={flash} />
            </section>

            <section className="card settings-card set-budget">
              <h2>Budget</h2>
              <form
                className="form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (limit) update({ weeklyLimit: Number(limit) });
                }}
              >
                <label htmlFor="weekly-limit">Weekly limit</label>
                <div className="inline limit-row">
                  <span className="money-input money-input-lg">
                    <span className="money-prefix" aria-hidden>₹</span>
                    <input id="weekly-limit" inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ""))} />
                  </span>
                  <button type="submit" className="btn btn-primary btn-lg" disabled={!limit}>Save</button>
                </div>
                {suggested !== null && suggested !== settings.weeklyLimit && (
                  <p className="muted small">
                    Suggested from your income and goals: <strong className="num">₹{suggested.toLocaleString("en-IN")}</strong>{" "}
                    <button type="button" className="link" onClick={() => update({ weeklyLimit: suggested })}>Use it</button>
                  </p>
                )}
              </form>
            </section>

            <section className="card settings-card form set-voice">
              <h2>Voice &amp; language</h2>
              <fieldset>
                <legend>Reply language</legend>
                <div className="seg-control">
                  {(["hinglish", "english"] as const).map((l) => (
                    <button key={l} type="button" aria-pressed={settings.replyLanguage === l} className={settings.replyLanguage === l ? "active" : ""} onClick={() => update({ replyLanguage: l })}>
                      {l === "hinglish" ? "Hinglish" : "English"}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend>Speech recognition language</legend>
                <div className="seg-control">
                  {(["en-IN", "hi-IN"] as const).map((l) => (
                    <button key={l} type="button" aria-pressed={settings.speechLang === l} className={settings.speechLang === l ? "active" : ""} onClick={() => update({ speechLang: l })}>
                      {l === "en-IN" ? "English (India)" : "हिन्दी (Hindi)"}
                    </button>
                  ))}
                </div>
                <p className="muted small">English (India) handles Hinglish best in Chrome. Hindi writes in Devanagari, which the parser also accepts for numbers.</p>
              </fieldset>

              <fieldset>
                <legend>Voice replies</legend>
                <div className="seg-control">
                  <button type="button" aria-pressed={settings.voiceOut === "browser"} className={settings.voiceOut === "browser" ? "active" : ""} onClick={() => update({ voiceOut: "browser" })}>Browser (free)</button>
                  <button type="button" aria-pressed={settings.voiceOut === "openai"} className={settings.voiceOut === "openai" ? "active" : ""} onClick={() => update({ voiceOut: "openai" })} disabled={!aiOn}>
                    OpenAI voice
                  </button>
                </div>
                {!aiOn && <p className="muted small">OpenAI voice: key not set. Add OPENAI_API_KEY on the server to enable it.</p>}
                <button type="button" className="btn btn-ghost test-voice" onClick={() => speakBrowser(h ? `Namaste! Main ${APP_NAME} hoon. Momos, 200 rupaye, UPI. Save karun?` : `Hi! I'm ${APP_NAME}. Momos, 200 rupees, UPI. Shall I save?`, settings.speechLang)}>
                  🔊 Test voice
                </button>
              </fieldset>
            </section>

            <section className="card settings-card form set-impulse">
              <h2>Impulse check</h2>
              <fieldset>
                <legend className="sr-only">Impulse check</legend>
                <div className="seg-control seg-wrap">
                  <button type="button" aria-pressed={settings.askImpulse} className={settings.askImpulse ? "active" : ""} onClick={() => update({ askImpulse: true })}>{h ? "Ask “Plan tha ya mann kiya?”" : "Ask “Planned or impulse?”"}</button>
                  <button type="button" aria-pressed={!settings.askImpulse} className={!settings.askImpulse ? "active" : ""} onClick={() => update({ askImpulse: false })}>Don’t ask</button>
                </div>
                <p className="muted small">After saving a Want, {APP_NAME} asks once if it was planned. Saying {h ? "“momos 200, mann kiya”" : "“momos 200, impulse”"} tags it in one go.</p>
              </fieldset>
            </section>
          </>
        )}

        <section className="card settings-card set-status">
          <div className="card-head">
            <h2>Status</h2>
            <StatusBadges health={health} offline={offline} />
          </div>
          <ul className="status-list small">
            <li><span className="label">API</span><span><code>{API_URL}</code> {offline ? "✕ unreachable" : "✓"}</span></li>
            <li><span className="label">Database</span><span>{health?.db ?? "…"}</span></li>
            <li><span className="label">Voice input</span><span>{support.webSpeech ? "Web Speech API ✓" : "Web Speech API not available (use Chrome)"}{aiOn && support.recorder ? " · OpenAI transcription ✓" : ""}</span></li>
            <li><span className="label">Smart mode</span><span>{aiOn ? "on" : "off. Key not set, so the built-in rule parser is used (fully offline, free)."} <span className="muted">(OpenAI parsing + transcription)</span></span></li>
          </ul>
        </section>
      </div>

      <div className="toast-slot" role="status" aria-live="polite">
        {saved && <span className={`toast ${saved.ok ? "" : "toast-error"}`}>{saved.text}</span>}
      </div>
    </div>
  );
}
