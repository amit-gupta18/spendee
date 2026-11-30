"use client";

import type { PendingAction } from "@shared/index";
import { SayHint } from "@/components/ConfirmCard";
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
      <div className="sheet voice-sheet">
        <div className="sheet-handle" aria-hidden />
        <div className="sheet-head">
          <span className="sheet-title sheet-title-lg">
            {action.type === "undo" ? (h ? "Last entry hatayein?" : "Undo last entry?") : h ? "Udhaar settle karein?" : "Settle up?"}
          </span>
        </div>
        {reply && <p className="assistant-line">🗣️ {reply}</p>}
        <div className="action-body">
          {action.type === "undo" ? (
            <div className="undo">
              <span className="undo-label">{action.label}</span>
              <span className="badge badge-red">{action.count} {h ? "record delete honge" : "record(s) will be deleted"}</span>
            </div>
          ) : (
            <div className="settle">
              <span className="settle-person">{action.person}</span>
              <span className={`settle-amount num ${action.direction === "lent" ? "pos" : "neg"}`}>
                {inr(action.amount)} <span className="settle-verb">{action.direction === "lent" ? (h ? "wapas mile" : "received") : h ? "lautaye" : "paid back"}</span>
              </span>
              <span className={`badge ${action.outstanding - action.amount > 0 ? "badge-coin" : "badge-green"}`}>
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
          <button type="button" className={`btn btn-lg sheet-save ${action.type === "undo" ? "btn-danger" : "btn-haldi"}`} onClick={onYes}>
            {action.type === "undo" ? (h ? "Haan, hatao" : "Yes, remove") : h ? "Haan, save" : "Yes, save"}
          </button>
        </div>
        <SayHint listening={phase === "listening"} h={h} say={h ? ["haan", "nahi"] : ["yes", "no"]} />
      </div>
    </div>
  );
}
