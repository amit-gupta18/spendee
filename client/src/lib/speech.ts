"use client";

// Browser speech: input via Web Speech API (keyless) or MediaRecorder → server
// transcription (smart mode); output via speechSynthesis or server TTS.

export type ListenError = "not-allowed" | "unsupported" | "no-speech" | "network" | "audio-capture" | "aborted" | "failed";

export interface ListenResult {
  text: string;
  error?: ListenError;
  via: "webspeech" | "openai";
}

export interface ListenOptions {
  lang: string;
  onInterim?: (text: string) => void;
  onLevel?: (level: number) => void; // 0..1, for the waveform
  silenceMs?: number;
  maxMs?: number;
  noSpeechMs?: number;
}

export interface Listener {
  result: Promise<ListenResult>;
  stop: () => void; // finish now, keep what was heard
  abort: () => void; // throw it away
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const SR = (): any => (typeof window === "undefined" ? null : (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null);

export const hasWebSpeech = () => !!SR();
export const hasRecorder = () =>
  typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof (window as any).MediaRecorder !== "undefined";
export const hasSpeechOut = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** Keyless path: Chrome's Web Speech API, stopping after ~1.5 s of silence or 15 s total. */
export function listenWebSpeech(opts: ListenOptions): Listener {
  const Ctor = SR();
  if (!Ctor) return { result: Promise.resolve({ text: "", error: "unsupported", via: "webspeech" }), stop() {}, abort() {} };

  const silenceMs = opts.silenceMs ?? 1500;
  const rec = new Ctor();
  rec.lang = opts.lang;
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  let finalText = "";
  let interim = "";
  let error: ListenError | undefined;
  let aborted = false;
  let silenceTimer: ReturnType<typeof setTimeout> | undefined;
  const timers: ReturnType<typeof setTimeout>[] = [];

  const result = new Promise<ListenResult>((resolve) => {
    rec.onresult = (e: any) => {
      interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript + " ";
        else interim += r[0].transcript;
      }
      opts.onInterim?.((finalText + interim).trim());
      opts.onLevel?.(0.6 + Math.random() * 0.4);
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => rec.stop(), silenceMs);
    };
    rec.onerror = (e: any) => {
      const map: Record<string, ListenError> = {
        "not-allowed": "not-allowed",
        "service-not-allowed": "not-allowed",
        "no-speech": "no-speech",
        network: "network",
        "audio-capture": "audio-capture",
        aborted: "aborted",
      };
      error = map[e.error] ?? "failed";
    };
    rec.onend = () => {
      clearTimeout(silenceTimer);
      timers.forEach(clearTimeout);
      opts.onLevel?.(0);
      const text = aborted ? "" : (finalText + interim).trim();
      resolve({ text, error: text ? undefined : error, via: "webspeech" });
    };
  });

  try {
    rec.start();
  } catch {
    return { result: Promise.resolve({ text: "", error: "failed", via: "webspeech" }), stop() {}, abort() {} };
  }
  timers.push(setTimeout(() => rec.stop(), opts.maxMs ?? 15000));
  timers.push(setTimeout(() => !finalText && !interim && rec.stop(), opts.noSpeechMs ?? 7000));

  return {
    result,
    stop: () => rec.stop(),
    abort: () => {
      aborted = true;
      try {
        rec.abort();
      } catch {}
    },
  };
}

/**
 * Smart-mode path: record audio with silence detection, send it to the server for
 * OpenAI transcription. Runs Web Speech alongside (when available) for a live transcript
 * and as a fallback if the upload fails.
 */
export function listenRecorder(opts: ListenOptions & { transcribe: (blob: Blob) => Promise<string> }): Listener {
  let stopNow: () => void = () => {};
  let aborted = false;
  let live: Listener | null = null;

  const result = (async (): Promise<ListenResult> => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e: any) {
      return { text: "", error: e?.name === "NotAllowedError" ? "not-allowed" : "audio-capture", via: "openai" };
    }

    if (hasWebSpeech()) live = listenWebSpeech({ ...opts, onLevel: undefined, silenceMs: 60000, noSpeechMs: 60000 });

    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    const ctx: AudioContext = new AC();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    src.connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);

    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) => (window as any).MediaRecorder.isTypeSupported?.(m)) ?? "";
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);

    const started = Date.now();
    let lastVoice = 0;
    let heardVoice = false;
    let noiseFloor = 0.01;
    let raf = 0;

    const done = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    stopNow = () => recorder.state !== "inactive" && recorder.stop();

    const tick = () => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      const rms = Math.sqrt(sum / buf.length);
      const now = Date.now();
      if (now - started < 300) noiseFloor = Math.max(noiseFloor, rms); // calibrate on the first 300 ms
      const threshold = Math.max(0.02, noiseFloor * 2.2);
      if (rms > threshold) {
        lastVoice = now;
        heardVoice = true;
      }
      opts.onLevel?.(Math.min(1, rms * 6));
      const silence = heardVoice && now - lastVoice > (opts.silenceMs ?? 1500);
      const tooLong = now - started > (opts.maxMs ?? 15000);
      const nothing = !heardVoice && now - started > (opts.noSpeechMs ?? 7000);
      if (silence || tooLong || nothing) stopNow();
      else raf = requestAnimationFrame(tick);
    };
    recorder.start(250);
    raf = requestAnimationFrame(tick);

    await done;
    cancelAnimationFrame(raf);
    opts.onLevel?.(0);
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
    live?.stop();
    const liveText = live ? (await live.result).text : "";

    if (aborted) return { text: "", error: "aborted", via: "openai" };
    if (!heardVoice && !liveText) return { text: "", error: "no-speech", via: "openai" };

    try {
      const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
      const text = await opts.transcribe(blob);
      return { text: text || liveText, via: "openai" };
    } catch {
      return { text: liveText, error: liveText ? undefined : "network", via: liveText ? "webspeech" : "openai" };
    }
  })();

  return {
    result,
    stop: () => stopNow(),
    abort: () => {
      aborted = true;
      live?.abort();
      stopNow();
    },
  };
}

// ---------- output ----------

let audioCtx: AudioContext | null = null;

/** Short "I'm listening" beep (rising) or "done" beep (falling). */
export function beep(kind: "start" | "stop" | "error" = "start") {
  try {
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    audioCtx ??= new AC();
    const ctx = audioCtx!;
    if (ctx.state === "suspended") void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const [f1, f2] = kind === "start" ? [660, 990] : kind === "stop" ? [880, 520] : [300, 200];
    osc.frequency.setValueAtTime(f1, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(f2, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch {}
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === lang && /google/i.test(v.name)) ??
    voices.find((v) => v.lang === lang) ??
    voices.find((v) => v.lang.endsWith("-IN")) ??
    voices.find((v) => v.lang.startsWith("en"))
  );
}

/** Speak with the browser. Resolves when finished (with a timeout, since Chrome sometimes skips onend). */
export function speakBrowser(text: string, lang: string, rupeeWord = "rupaye"): Promise<void> {
  if (!hasSpeechOut() || !text) return Promise.resolve();
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    synth.cancel();
    // "₹1,840" reads badly in some voices; say "1840 rupees" instead.
    const spoken = text.replace(/₹\s?([\d,]+)/g, (_, n: string) => `${n.replace(/,/g, "")} ${rupeeWord}`);
    const u = new SpeechSynthesisUtterance(spoken);
    (u as SpeechSynthesisUtterance & { displayText?: string }).displayText = text; // what the screen shows
    u.lang = lang;
    const v = pickVoice(lang);
    if (v) u.voice = v;
    u.rate = 1.05;
    const fallback = setTimeout(resolve, 1500 + spoken.length * 80);
    u.onend = u.onerror = () => {
      clearTimeout(fallback);
      resolve();
    };
    synth.speak(u);
  });
}

let currentAudio: HTMLAudioElement | null = null;

export async function speakAudio(blob: Blob): Promise<void> {
  const url = URL.createObjectURL(blob);
  currentAudio?.pause();
  const audio = new Audio(url);
  currentAudio = audio;
  await new Promise<void>((resolve) => {
    // onpause: stopSpeaking() pauses without firing "ended", which would leave say() hanging.
    audio.onended = audio.onerror = audio.onpause = () => resolve();
    audio.play().catch(() => resolve());
  });
  URL.revokeObjectURL(url);
}

export function stopSpeaking() {
  if (hasSpeechOut()) window.speechSynthesis.cancel();
  currentAudio?.pause();
}

// Chrome loads voices asynchronously; poke it early.
if (typeof window !== "undefined" && hasSpeechOut()) {
  window.speechSynthesis.getVoices();
  window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
}
