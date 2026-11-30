"use client";

import { LIFE_STAGES, type LifeStage, type ReplyLanguage, type Settings } from "@shared/index";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

const SKIP_KEY = "munshi.profilePrompt.skipped";

const STAGE: Record<LifeStage, { english: string; hinglish: string }> = {
  student: { english: "Student", hinglish: "Student" },
  fresher: { english: "Fresher", hinglish: "Fresher" },
  professional: { english: "Working", hinglish: "Job karta/karti hoon" },
};

/** First run: "Tell Munshi about you" with two fields. Shown only while the profile is empty; easy to skip. */
export function ProfilePrompt({ empty, lang, onSaved }: { empty: boolean; lang: ReplyLanguage; onSaved: (s: Settings) => void }) {
  const h = lang === "hinglish";
  const [skipped, setSkipped] = useState(true); // hidden until we know (no flash, no SSR mismatch)
  const [stage, setStage] = useState<LifeStage | null>(null);
  const [income, setIncome] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      setSkipped(localStorage.getItem(SKIP_KEY) === "1");
    } catch {
      setSkipped(false);
    }
  }, []);

  if (!empty || skipped) return null;

  const skip = () => {
    setSkipped(true);
    try {
      localStorage.setItem(SKIP_KEY, "1");
    } catch {}
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stage && !income) return;
    setBusy(true);
    setError("");
    try {
      const s = await api.saveSettings({ ...(stage ? { lifeStage: stage } : {}), ...(income ? { monthlyIncome: Number(income) } : {}) });
      onSaved(s);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card profile-prompt" aria-label={h ? "Apne baare mein batao" : "Tell Munshi about you"}>
      <div className="card-head">
        <div>
          <h2>👋 {h ? "Munshi ko apne baare mein batao" : "Tell Munshi about you"}</h2>
          <p className="muted small prompt-lead">
            {h ? "Do cheezein, aur tips aur forecast aapke hisaab se." : "Two quick things, and tips and forecasts fit you."}
          </p>
        </div>
        <button type="button" className="link" onClick={skip}>{h ? "Baad mein" : "Skip"}</button>
      </div>
      <form className="form prompt-form" onSubmit={save}>
        <fieldset>
          <legend>{h ? "Aap…" : "I'm a…"}</legend>
          <div className="seg-control">
            {LIFE_STAGES.map((s) => (
              <button key={s} type="button" aria-pressed={stage === s} className={stage === s ? "active" : ""} onClick={() => setStage(stage === s ? null : s)}>
                {STAGE[s][lang]}
              </button>
            ))}
          </div>
        </fieldset>
        <label htmlFor="prompt-income">
          {h ? "Mahine ki income / pocket money" : "Monthly income or allowance"}
          <span className="money-input">
            <span className="money-prefix" aria-hidden>₹</span>
            <input id="prompt-income" inputMode="numeric" placeholder="25000" value={income} onChange={(e) => setIncome(e.target.value.replace(/\D/g, ""))} />
          </span>
        </label>
        <div className="prompt-actions">
          <button type="submit" className="btn btn-primary" disabled={busy || (!stage && !income)}>{h ? "Save karo" : "Save"}</button>
          <span className="muted small">{h ? "Ya boliye: “Main student hoon”" : "Or say: “I'm a student”"}</span>
        </div>
        {error && <p className="ci-warn">{error}</p>}
      </form>
    </section>
  );
}
