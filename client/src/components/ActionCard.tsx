"use client";

import type { PendingAction } from "@shared/index";
import { inr } from "@/lib/format";
import type { Phase } from "@/lib/useVoice";

/** Confirm sheet for voice actions on existing data: undo the last entry, or settle a loan. */
export function ActionCard({ action, reply, phase, lang, onYes, onNo, onListen }: {
  action: PendingAction;
  reply: string;
  phase: Phase;
  lang: "hinglish" | "english";
  onYes: () => void;
  onNo: () => void;
  onListen: () => void;
}) {
  const h = lang === "hinglish";
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Confirm action">
      <div className="sheet">
        <div className="sheet-head">
          <span className="sheet-title">
            {action.type === "undo" ? (h ? "Last entry hatayein?" : "Undo last entry?") : h ? "Udhaar settle karein?" : "Settle up?"}
          </span>
        </div>
        {reply && <p className="assistant-line">🗣️ {reply}</p>}
        <div className="action-body">
          {action.type === "undo" ? (
            <p>
              <strong>{action.label}</strong>
              <br />
              <span className="muted small">{action.count} {h ? "record delete honge" : "record(s) will be deleted"}</span>
            </p>
          ) : (
            <div className="settle">
              <span className="settle-person">{action.person}</span>
              <span className={action.direction === "lent" ? "pos" : "neg"}>
                {inr(action.amount)} {action.direction === "lent" ? (h ? "wapas mile" : "received") : h ? "lautaye" : "paid back"}
              </span>
              <span className="muted small">
                {action.outstanding - action.amount > 0
                  ? `${inr(action.outstanding - action.amount)} ${h ? "baaki" : "left"}`
                  : h ? "hisaab clear ✓" : "all settled ✓"}
              </span>
            </div>
          )}
        </div>
        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onNo}>{h ? "Nahi" : "No"}</button>
          <button type="button" className={`btn btn-mic ${phase === "listening" ? "on" : ""}`} onClick={onListen} aria-label="Answer by voice">🎙️</button>
          <button type="button" className={`btn ${action.type === "undo" ? "btn-danger" : "btn-primary"}`} style={{ flex: 1 }} onClick={onYes}>
            {action.type === "undo" ? (h ? "Haan, hatao" : "Yes, remove") : h ? "Haan, save" : "Yes, save"}
          </button>
        </div>
        <p className="hint">{phase === "listening" ? (h ? "Sun raha hoon… " : "Listening… ") : ""}{h ? "Boliye “haan” ya “nahi”" : "Say “yes” or “no”"}</p>
      </div>
    </div>
  );
}
