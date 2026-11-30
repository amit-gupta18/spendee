"use client";

import type { PendingAction } from "@shared/index";
import { SayHint } from "@/components/ConfirmCard";
import { inr, longDate } from "@/lib/format";
import type { Phase } from "@/lib/useVoice";

const STAGE = {
  student: { english: "Student", hinglish: "Student" },
  fresher: { english: "Fresher", hinglish: "Fresher" },
  professional: { english: "Working professional", hinglish: "Working professional" },
} as const;

function title(a: PendingAction, h: boolean): string {
  switch (a.type) {
    case "undo":
      return h ? "Last entry hatayein?" : "Undo last entry?";
    case "settle":
      return h ? "Udhaar settle karein?" : "Settle up?";
    case "goal-new":
      return h ? "Naya goal banayein?" : "Start this goal?";
    case "goal-add":
      return h ? "Goal mein daalein?" : "Add to your goal?";
    case "profile":
      return h ? "Profile update karein?" : "Update your profile?";
  }
}

function Body({ action, h }: { action: PendingAction; h: boolean }) {
  switch (action.type) {
    case "undo":
      return (
        <div className="undo">
          <span className="undo-label">{action.label}</span>
          <span className="badge badge-red">{action.count} {h ? "record delete honge" : "record(s) will be deleted"}</span>
        </div>
      );
    case "settle":
      return (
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
      );
    case "goal-new":
      return (
        <div className="settle">
          <span className="settle-person">🎯 {action.name}</span>
          <span className="settle-amount num">{inr(action.target)}</span>
          <span className="badge badge-coin">
            {action.deadline ? (h ? `${longDate(action.deadline)} tak` : `by ${longDate(action.deadline)}`) : h ? "koi deadline nahi" : "no deadline"}
          </span>
        </div>
      );
    case "goal-add": {
      const after = action.saved + action.amount;
      return (
        <div className="settle">
          <span className="settle-person">🎯 {action.name}</span>
          <span className="settle-amount num pos">+{inr(action.amount)}</span>
          <span className="badge badge-green">
            {h ? `Phir ${inr(after)} / ${inr(action.target)}` : `Then ${inr(after)} of ${inr(action.target)}`}
          </span>
        </div>
      );
    }
    case "profile": {
      const p = action.patch;
      return (
        <ul className="profile-changes">
          {p.monthlyIncome != null && (
            <li><span className="label">{h ? "Mahine ki income" : "Monthly income"}</span><strong className="num">{inr(p.monthlyIncome)}</strong></li>
          )}
          {p.lifeStage && (
            <li><span className="label">{h ? "Aap" : "Life stage"}</span><strong>{STAGE[p.lifeStage][h ? "hinglish" : "english"]}</strong></li>
          )}
          {p.payday != null && (
            <li><span className="label">{h ? "Salary ki tarikh" : "Payday"}</span><strong className="num">{p.payday}</strong></li>
          )}
        </ul>
      );
    }
  }
}

/** Confirm sheet for voice actions on existing data: undo, settle a loan, goals and profile. */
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
          <span className="sheet-title sheet-title-lg">{title(action, h)}</span>
        </div>
        {reply && <p className="assistant-line">🗣️ {reply}</p>}
        <div className="action-body">
          <Body action={action} h={h} />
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
