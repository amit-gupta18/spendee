"use client";

import type { CommandResult, Expense, FollowUp, Health, ParsedItem, PendingAction, Settings, Summary } from "@shared/index";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { beep, hasRecorder, hasWebSpeech, listenRecorder, listenWebSpeech, speakAudio, speakBrowser, stopSpeaking, type Listener } from "./speech";

export type Phase = "idle" | "listening" | "thinking" | "speaking";

export interface Pending {
  items: ParsedItem[];
  transcript: string;
  source: "ai" | "rules";
  action?: PendingAction; // undo / settle waiting for "haan"
}

export interface QueryAnswer {
  reply: string;
  total: number;
  matches: Expense[];
}

export interface Notice {
  kind: "error" | "info" | "warn";
  text: string;
}

const MSG = {
  noVoice: {
    hinglish: "Is browser mein voice nahi chalti. Voice ke liye Chrome use kariye, tab tak type kariye.",
    english: "Voice isn't supported in this browser. Please use Chrome for voice, or type below.",
  },
  micDenied: {
    hinglish: "Mic ki permission nahi mili. Address bar mein mic allow kariye, ya type kariye.",
    english: "Microphone permission was denied. Allow the mic in the address bar, or type below.",
  },
  network: {
    hinglish: "Voice service se connect nahi hua. Internet check kariye ya type kariye.",
    english: "Couldn't reach the speech service. Check your connection or type below.",
  },
  tapToAnswer: {
    hinglish: "Mic dabakar 'haan' ya 'nahi' boliye, ya button dabaiye.",
    english: "Tap the mic and say 'yes' or 'no', or use the buttons.",
  },
  cancelled: { hinglish: "Theek hai, cancel kar diya.", english: "Okay, cancelled." },
};

interface Options {
  health: Health | null;
  settings: Settings | null;
  onSaved: (summary?: Summary) => void;
}

/** While set in the future, OpenAI transcription is skipped and the browser listener is used. */
let sttPausedUntil = 0;

export function useVoiceAssistant({ health, settings, onSaved }: Options) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [interim, setInterim] = useState("");
  const [heard, setHeard] = useState("");
  const [level, setLevel] = useState(0);
  const [reply, setReply] = useState("");
  const [pending, setPendingState] = useState<Pending | null>(null);
  const [answer, setAnswer] = useState<QueryAnswer | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [wantText, setWantText] = useState(false);
  const [followUp, setFollowUpState] = useState<FollowUp | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const followUpRef = useRef<FollowUp | null>(null);

  const pendingRef = useRef<Pending | null>(null);
  const listenerRef = useRef<Listener | null>(null);
  const confusedRef = useRef(0);
  const sayIdRef = useRef(0);
  const busyRef = useRef(false); // a save / command / parse request is in flight
  const settingsRef = useRef(settings);
  const healthRef = useRef(health);
  settingsRef.current = settings;
  healthRef.current = health;

  const lang = settings?.replyLanguage ?? "hinglish";
  const aiOn = health?.ai === "on";
  const voiceAvailable = hasWebSpeech() || (aiOn && hasRecorder());

  const setPending = (p: Pending | null) => {
    pendingRef.current = p;
    setPendingState(p);
  };
  const setFollowUp = (f: FollowUp | null) => {
    followUpRef.current = f;
    setFollowUpState(f);
  };

  const say = useCallback(async (text: string) => {
    if (!text) return;
    const id = ++sayIdRef.current;
    setReply(text);
    setPhase("speaking");
    const s = settingsRef.current;
    const speechLang = s?.speechLang === "hi-IN" ? "hi-IN" : "en-IN";
    const rupeeWord = s?.replyLanguage === "english" ? "rupees" : "rupaye";
    try {
      if (s?.voiceOut === "openai" && healthRef.current?.ai === "on") {
        await speakAudio(await api.tts(text));
      } else {
        await speakBrowser(text, speechLang, rupeeWord);
      }
    } catch {
      await speakBrowser(text, speechLang, rupeeWord);
    }
    // Tapping the mic interrupts speech: don't flip an active listen (or a newer reply) back to idle.
    if (sayIdRef.current === id && !listenerRef.current) setPhase("idle");
  }, []);

  // listen and handleText call each other (hands-free loop), so keep them in refs.
  const listenRef = useRef<() => Promise<void>>(async () => {});
  const handleTextRef = useRef<(text: string) => Promise<void>>(async () => {});
  /** Hands-free re-listen, unless the user already started listening themselves. */
  const autoListen = () => {
    if (!listenerRef.current) void listenRef.current();
  };
  /** Marks a request as in flight so a second save / submit is ignored until it returns. */
  const inFlight = async <T,>(fn: () => Promise<T>): Promise<T> => {
    busyRef.current = true;
    try {
      return await fn();
    } finally {
      busyRef.current = false;
    }
  };

  /** After any save: refresh, speak the summary, then (maybe) ask "Plan tha ya mann kiya?" hands-free. */
  const afterSave = useCallback(
    async (r: CommandResult, undoable: boolean) => {
      setPending(null);
      confusedRef.current = 0;
      onSaved(r.summary);
      setCanUndo(undoable);
      if (r.followUp) setFollowUp(r.followUp);
      await say(r.reply);
      if (r.followUp) autoListen();
    },
    [onSaved, say],
  );

  const handleText = useCallback(
    async (raw: string) => {
      if (busyRef.current) return; // a request is already in flight (double submit)
      const text = raw.trim();
      setHeard(text);
      setInterim("");
      setNotice(null);
      setPhase("thinking");
      const l = settingsRef.current?.replyLanguage ?? "hinglish";
      try {
        // Answer to "Plan tha ya mann kiya?" (or a brand-new entry, which falls through)
        const fu = followUpRef.current;
        if (fu) {
          setFollowUp(null);
          const r = await inFlight(() => api.followup(text, fu.ids));
          if (r.handled) {
            if (r.summary) onSaved(r.summary);
            await say(r.reply ?? "");
            return;
          }
        }

        const current = pendingRef.current;
        if (current) {
          // A card is open: this is yes / no / a correction.
          const r = await inFlight(() => api.command(text, current.items, current.transcript, current.action));
          if (r.action === "save") {
            await afterSave(r, !current.action);
          } else if (r.action === "cancel") {
            setPending(null);
            confusedRef.current = 0;
            await say(r.reply);
          } else if (r.action === "edit") {
            setPending({ ...current, items: r.items, action: r.pendingAction ?? current.action });
            confusedRef.current = 0;
            await say(r.reply);
            autoListen();
          } else {
            confusedRef.current++;
            await say(r.reply);
            if (confusedRef.current < 2) autoListen();
          }
          return;
        }

        setAnswer(null);
        const r = await inFlight(() => api.parse(text));
        if (r.type === "entries") {
          setPending({ items: r.items, transcript: r.transcript, source: r.source });
          confusedRef.current = 0;
          await say(r.reply);
          autoListen(); // hands-free: wait for "haan" / "nahi" / "300 tha"
        } else if (r.type === "action") {
          setPending({ items: [], transcript: r.transcript, source: "rules", action: r.action });
          confusedRef.current = 0;
          await say(r.reply);
          autoListen();
        } else if (r.type === "query") {
          setAnswer({ reply: r.reply, total: r.total, matches: r.matches });
          await say(r.reply);
        } else {
          setWantText(true);
          await say(r.reply);
        }
      } catch (e) {
        setPhase("idle");
        const msg =
          e instanceof ApiError && e.code === "db_down"
            ? l === "hinglish" ? "Database abhi start ho raha hai, thodi der mein try kariye." : "The database is still starting. Try again in a moment."
            : e instanceof ApiError
              ? e.message
              : String(e);
        setNotice({ kind: "error", text: msg });
      }
    },
    [onSaved, say, afterSave],
  );

  const listen = useCallback(async () => {
    const l = settingsRef.current?.replyLanguage ?? "hinglish";
    const ai = healthRef.current?.ai === "on";
    if (!(hasWebSpeech() || (ai && hasRecorder()))) {
      setNotice({ kind: "warn", text: MSG.noVoice[l] });
      setWantText(true);
      return;
    }
    stopSpeaking();
    listenerRef.current?.abort();
    setNotice(null);
    setInterim("");
    setPhase("listening");
    beep("start");

    const speechLang = settingsRef.current?.speechLang ?? "en-IN";
    const opts = { lang: speechLang, onInterim: setInterim, onLevel: setLevel };
    const listener =
      ai && hasRecorder() && Date.now() > sttPausedUntil
        ? listenRecorder({
            ...opts,
            transcribe: async (blob) => {
              try {
                return (await api.transcribe(blob, speechLang)).text;
              } catch (err) {
                // Rate-limited or failing: use free browser speech for a minute instead of hammering the API.
                sttPausedUntil = Date.now() + 60_000;
                throw err;
              }
            },
          })
        : listenWebSpeech(opts);
    listenerRef.current = listener;
    const res = await listener.result;
    if (listenerRef.current !== listener) return; // superseded
    listenerRef.current = null;
    setLevel(0);

    if (res.error === "aborted") {
      setPhase("idle");
      return;
    }
    if (res.error === "not-allowed" || res.error === "audio-capture") {
      setPhase("idle");
      setNotice({ kind: "error", text: MSG.micDenied[l] });
      setWantText(true);
      beep("error");
      return;
    }
    if (res.error === "unsupported") {
      setPhase("idle");
      setNotice({ kind: "warn", text: MSG.noVoice[l] });
      setWantText(true);
      return;
    }
    if (!res.text) {
      if (followUpRef.current) {
        // No answer to "plan tha ya mann kiya?" is fine: leave it untagged.
        setFollowUp(null);
        setPhase("idle");
        return;
      }
      if (res.error === "network") setNotice({ kind: "error", text: MSG.network[l] });
      if (pendingRef.current) {
        // Don't loop forever waiting for a confirmation nobody is giving.
        setPhase("idle");
        setReply(MSG.tapToAnswer[l]);
        return;
      }
      setWantText(true);
      beep("error");
      await say(l === "hinglish" ? "Thoda shor hai, phir se boliye ya type kariye." : "It's a bit noisy. Please say it again or type it.");
      return;
    }
    beep("stop");
    await handleTextRef.current(res.text);
  }, [say]);

  listenRef.current = listen;
  handleTextRef.current = handleText;

  const stopListening = useCallback(() => listenerRef.current?.stop(), []);

  const save = useCallback(async () => {
    const p = pendingRef.current;
    if (!p || busyRef.current) return; // ignore a double tap while the save is in flight
    listenerRef.current?.abort();
    setPhase("thinking");
    try {
      const r = await inFlight(() => api.saveEntries(p.items, p.transcript, p.action));
      await afterSave(r, !p.action);
    } catch (e) {
      setPhase("idle");
      setNotice({ kind: "error", text: e instanceof Error ? e.message : String(e) });
    }
  }, [afterSave]);

  const undo = useCallback(async () => {
    if (busyRef.current) return;
    listenerRef.current?.abort();
    setFollowUp(null);
    setCanUndo(false);
    try {
      const r = await inFlight(() => api.undo());
      if (r.summary) onSaved(r.summary);
      await say(r.reply);
    } catch (e) {
      setNotice({ kind: "error", text: e instanceof Error ? e.message : String(e) });
    }
  }, [onSaved, say]);

  const cancel = useCallback(async () => {
    listenerRef.current?.abort();
    setPending(null);
    setCanUndo(false);
    await say(MSG.cancelled[settingsRef.current?.replyLanguage ?? "hinglish"]);
  }, [say]);

  const updateItem = useCallback((index: number, patch: Partial<ParsedItem>) => {
    const p = pendingRef.current;
    if (!p) return;
    const items = p.items.map((it, i) => {
      if (i !== index) return it;
      const next = { ...it, ...patch };
      if (patch.amount !== undefined && it.split && patch.amount !== null) {
        // touch edit on a split changes the total
        next.split = { ...it.split, total: patch.amount * it.split.people };
      }
      if (patch.paymentMode) next.paymentModeGuessed = false;
      return next;
    });
    setPending({ ...p, items });
  }, []);

  const removeItem = useCallback((index: number) => {
    const p = pendingRef.current;
    if (!p) return;
    const items = p.items.filter((_, i) => i !== index);
    setPending(items.length ? { ...p, items } : null);
  }, []);

  useEffect(() => () => listenerRef.current?.abort(), []);

  return {
    phase,
    interim,
    heard,
    level,
    reply,
    pending,
    answer,
    notice,
    wantText,
    followUp,
    canUndo,
    undo,
    voiceAvailable,
    aiOn,
    lang,
    listen,
    stopListening,
    submitText: handleText,
    save,
    cancel,
    updateItem,
    removeItem,
    dismissAnswer: () => setAnswer(null),
    dismissNotice: () => setNotice(null),
  };
}
