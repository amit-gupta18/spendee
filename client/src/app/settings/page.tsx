"use client";

import type { Settings } from "@shared/index";
import { useEffect, useState } from "react";
import { StatusBadges } from "@/components/StatusBadges";
import { api } from "@/lib/api";
import { API_URL, APP_NAME } from "@/lib/config";
import { useHealth, useSettings } from "@/lib/data";
import { hasRecorder, hasWebSpeech, speakBrowser } from "@/lib/speech";

export default function SettingsPage() {
  const { health, offline } = useHealth();
  const { settings, setSettings } = useSettings(health?.db === "up");
  const [limit, setLimit] = useState("");
  const [saved, setSaved] = useState("");
  const [support, setSupport] = useState({ webSpeech: false, recorder: false });

  useEffect(() => setSupport({ webSpeech: hasWebSpeech(), recorder: hasRecorder() }), []);
  useEffect(() => {
    if (settings) setLimit(String(settings.weeklyLimit));
  }, [settings]);

  const update = async (patch: Partial<Settings>) => {
    try {
      const s = await api.saveSettings(patch);
      setSettings(s);
      setSaved("Saved ✓");
      setTimeout(() => setSaved(""), 1500);
    } catch (e) {
      setSaved((e as Error).message);
    }
  };

  const aiOn = health?.ai === "on";

  return (
    <div>
      <h1 className="title">Settings</h1>
      {offline && <div className="notice notice-error">Server offline. Retrying…</div>}
      {settings && (
        <section className="card form">
          <label>
            Weekly limit (₹)
            <div className="inline">
              <input inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ""))} />
              <button className="btn btn-primary" onClick={() => update({ weeklyLimit: Number(limit) })} disabled={!limit}>Save</button>
            </div>
          </label>

          <fieldset>
            <legend>Reply language</legend>
            <div className="seg-control">
              {(["hinglish", "english"] as const).map((l) => (
                <button key={l} className={settings.replyLanguage === l ? "active" : ""} onClick={() => update({ replyLanguage: l })}>
                  {l === "hinglish" ? "Hinglish" : "English"}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Speech recognition language</legend>
            <div className="seg-control">
              {(["en-IN", "hi-IN"] as const).map((l) => (
                <button key={l} className={settings.speechLang === l ? "active" : ""} onClick={() => update({ speechLang: l })}>
                  {l === "en-IN" ? "English (India)" : "हिन्दी (Hindi)"}
                </button>
              ))}
            </div>
            <p className="muted small">English (India) handles Hinglish best in Chrome. Hindi writes in Devanagari, which the parser also accepts for numbers.</p>
          </fieldset>

          <fieldset>
            <legend>Voice replies</legend>
            <div className="seg-control">
              <button className={settings.voiceOut === "browser" ? "active" : ""} onClick={() => update({ voiceOut: "browser" })}>Browser (free)</button>
              <button className={settings.voiceOut === "openai" ? "active" : ""} onClick={() => update({ voiceOut: "openai" })} disabled={!aiOn}>
                OpenAI voice
              </button>
            </div>
            {!aiOn && <p className="muted small">OpenAI voice: key not set. Add OPENAI_API_KEY on the server to enable it.</p>}
            <button className="btn btn-small" onClick={() => speakBrowser(`Namaste! Main ${APP_NAME} hoon. Momos, 200 rupaye, UPI. Save karun?`, settings.speechLang)}>
              🔊 Test voice
            </button>
          </fieldset>
          <fieldset>
            <legend>Impulse check</legend>
            <div className="seg-control">
              <button className={settings.askImpulse ? "active" : ""} onClick={() => update({ askImpulse: true })}>Ask “Plan tha ya mann kiya?”</button>
              <button className={!settings.askImpulse ? "active" : ""} onClick={() => update({ askImpulse: false })}>Don’t ask</button>
            </div>
            <p className="muted small">After saving a Want, {APP_NAME} asks once if it was planned. Saying “momos 200, mann kiya” tags it in one go.</p>
          </fieldset>
          {saved && <p className="muted small">{saved}</p>}
        </section>
      )}

      <section className="card">
        <h2>Status</h2>
        <StatusBadges health={health} offline={offline} />
        <ul className="plain small">
          <li>API: <code>{API_URL}</code> {offline ? "✕ unreachable" : "✓"}</li>
          <li>Database: {health?.db ?? "…"}</li>
          <li>Voice input: {support.webSpeech ? "Web Speech API ✓" : "Web Speech API not available (use Chrome)"}{aiOn && support.recorder ? " · OpenAI transcription ✓" : ""}</li>
          <li>Smart mode (OpenAI parsing + transcription): {aiOn ? "on" : "off. Key not set, so the built-in Hinglish parser is used (fully offline, free)."}</li>
        </ul>
      </section>
    </div>
  );
}
