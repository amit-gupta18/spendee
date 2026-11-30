"use client";

import type { Settings } from "@shared/index";
import { useEffect, useRef, useState } from "react";
import { StatusBadges } from "@/components/StatusBadges";
import { api } from "@/lib/api";
import { API_URL, APP_NAME } from "@/lib/config";
import { useHealth, useSettings } from "@/lib/data";
import { hasRecorder, hasWebSpeech, speakBrowser } from "@/lib/speech";

export default function SettingsPage() {
  const { health, offline } = useHealth();
  const { settings, setSettings } = useSettings(health?.db === "up");
  const [limit, setLimit] = useState("");
  const [saved, setSaved] = useState<{ text: string; ok: boolean } | null>(null);
  const [support, setSupport] = useState({ webSpeech: false, recorder: false });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setSupport({ webSpeech: hasWebSpeech(), recorder: hasRecorder() }), []);
  useEffect(() => {
    if (settings) setLimit(String(settings.weeklyLimit));
  }, [settings]);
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
    } catch (e) {
      flash((e as Error).message, false);
    }
  };

  const aiOn = health?.ai === "on";

  return (
    <div className="settings">
      <h1 className="title">Settings</h1>
      {offline && <div className="notice notice-error">Server offline. Retrying…</div>}
      <div className={`settings-grid ${settings ? "" : "loading"}`}>
        {settings && (
          <>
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
                <button type="button" className="btn btn-ghost test-voice" onClick={() => speakBrowser(`Namaste! Main ${APP_NAME} hoon. Momos, 200 rupaye, UPI. Save karun?`, settings.speechLang)}>
                  🔊 Test voice
                </button>
              </fieldset>
            </section>

            <section className="card settings-card form set-impulse">
              <h2>Impulse check</h2>
              <fieldset>
                <legend className="sr-only">Impulse check</legend>
                <div className="seg-control seg-wrap">
                  <button type="button" aria-pressed={settings.askImpulse} className={settings.askImpulse ? "active" : ""} onClick={() => update({ askImpulse: true })}>Ask “Plan tha ya mann kiya?”</button>
                  <button type="button" aria-pressed={!settings.askImpulse} className={!settings.askImpulse ? "active" : ""} onClick={() => update({ askImpulse: false })}>Don’t ask</button>
                </div>
                <p className="muted small">After saving a Want, {APP_NAME} asks once if it was planned. Saying “momos 200, mann kiya” tags it in one go.</p>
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
            <li><span className="label">Smart mode</span><span>{aiOn ? "on" : "off. Key not set, so the built-in Hinglish parser is used (fully offline, free)."} <span className="muted">(OpenAI parsing + transcription)</span></span></li>
          </ul>
        </section>
      </div>

      <div className="toast-slot" role="status" aria-live="polite">
        {saved && <span className={`toast ${saved.ok ? "" : "toast-error"}`}>{saved.text}</span>}
      </div>
    </div>
  );
}
