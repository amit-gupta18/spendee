import type { AskResult, CommandResult, Expense, Goal, Health, Insights, Loan, ParsedItem, ParseResult, PendingAction, Settings, Summary } from "@shared/index";
import { API_URL } from "./config";

export class ApiError extends Error {
  constructor(public code: string, message: string, public status = 0) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      ...init,
      headers: init.body instanceof FormData ? init.headers : { "Content-Type": "application/json", ...init.headers },
    });
  } catch {
    throw new ApiError("offline", `Can't reach the server (${API_URL}).`);
  }
  if (!res.ok) {
    let body: { error?: string; message?: string } = {};
    try {
      body = await res.json();
    } catch {}
    throw new ApiError(body.error ?? "http_" + res.status, body.message ?? `Request failed (${res.status})`, res.status);
  }
  return res.json() as Promise<T>;
}

const json = (body: unknown, method = "POST"): RequestInit => ({ method, body: JSON.stringify(body) });

export type SaveResult = CommandResult;

export const api = {
  health: () => request<Health>("/api/health"),
  summary: () => request<Summary>("/api/summary"),
  insights: () => request<Insights>("/api/insights"),
  ask: (text: string) => request<AskResult>("/api/ask", json({ text })),
  settings: () => request<Settings>("/api/settings"),
  saveSettings: (s: Partial<Settings>) => request<Settings>("/api/settings", json(s, "PUT")),

  parse: (text: string) => request<ParseResult>("/api/parse", json({ text })),
  command: (text: string, items: ParsedItem[], rawTranscript: string, pendingAction?: PendingAction) =>
    request<SaveResult>("/api/command", json({ text, items, rawTranscript, pendingAction })),
  saveEntries: (items: ParsedItem[], rawTranscript: string, pendingAction?: PendingAction) =>
    request<SaveResult>("/api/entries", json({ items, rawTranscript, pendingAction })),
  followup: (text: string, ids: string[]) => request<{ handled: boolean; reply?: string; summary?: Summary }>("/api/followup", json({ text, ids })),
  undo: () => request<{ ok: boolean; reply: string; summary?: Summary }>("/api/undo", json({})),

  transcribe: async (audio: Blob, lang: string) => {
    const fd = new FormData();
    fd.append("audio", audio, "speech.webm");
    fd.append("lang", lang);
    return request<{ text: string }>("/api/transcribe", { method: "POST", body: fd });
  },
  tts: async (text: string): Promise<Blob> => {
    const res = await fetch(API_URL + "/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    if (!res.ok) throw new ApiError("tts_failed", "TTS failed", res.status);
    return res.blob();
  },

  expenses: (limit = 300) => request<Expense[]>(`/api/expenses?limit=${limit}`),
  addExpense: (e: Partial<Expense>) => request<Expense>("/api/expenses", json(e)),
  updateExpense: (id: string, e: Partial<Expense>) => request<Expense>(`/api/expenses/${id}`, json(e, "PUT")),
  deleteExpense: (id: string) => request<{ ok: true }>(`/api/expenses/${id}`, { method: "DELETE" }),

  loans: () => request<Loan[]>("/api/loans"),
  updateLoan: (id: string, l: Partial<Loan>) => request<Loan>(`/api/loans/${id}`, json(l, "PATCH")),
  deleteLoan: (id: string) => request<{ ok: true }>(`/api/loans/${id}`, { method: "DELETE" }),

  goals: () => request<Goal[]>("/api/goals"),
  addGoal: (g: Partial<Goal>) => request<Goal>("/api/goals", json(g)),
  updateGoal: (id: string, g: Partial<Goal>) => request<Goal>(`/api/goals/${id}`, json(g, "PUT")),
  deleteGoal: (id: string) => request<{ ok: true }>(`/api/goals/${id}`, { method: "DELETE" }),
};
