"use client";

import type { Phase } from "@/lib/useVoice";

export function MicButton({ phase, level, onStart, onStop, disabled }: { phase: Phase; level: number; onStart: () => void; onStop: () => void; disabled?: boolean }) {
  const listening = phase === "listening";
  const scale = 1 + (listening ? level * 0.35 : 0);
  return (
    <div className={`mic-wrap phase-${phase}`}>
      <span className="mic-ring" style={{ transform: `scale(${scale + 0.15})`, opacity: listening ? 0.25 + level * 0.5 : 0 }} />
      <span className="mic-ring mic-ring-2" style={{ transform: `scale(${scale + 0.4})`, opacity: listening ? 0.15 + level * 0.3 : 0 }} />
      <button
        type="button"
        className="mic"
        onClick={listening ? onStop : onStart}
        disabled={disabled || phase === "thinking"}
        aria-label={listening ? "Stop listening" : "Start speaking"}
      >
        {phase === "thinking" ? (
          <span className="spinner" />
        ) : listening ? (
          <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" width="44" height="44" aria-hidden>
            <path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2Z" />
          </svg>
        )}
      </button>
      {listening && (
        <div className="wave" aria-hidden>
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} style={{ height: `${8 + level * 30 * (0.4 + Math.abs(Math.sin(i * 1.7 + Date.now() / 180)))}px` }} />
          ))}
        </div>
      )}
    </div>
  );
}
