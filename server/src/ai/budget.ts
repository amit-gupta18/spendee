// Keeps OpenAI traffic polite: one shared per-minute budget for every call, a
// pause after any 429, and small LRU caches so repeated work costs nothing.
// Callers already fall back to the rules parser / browser speech, so a blocked
// call just throws AiBusyError and the app carries on without OpenAI.

import { config } from "../config";

export class AiBusyError extends Error {
  constructor(reason: string) {
    super(`OpenAI skipped: ${reason}`);
  }
}

const recent: number[] = [];
let pausedUntil = 0;

export function aiStatus() {
  const now = Date.now();
  while (recent.length && now - recent[0] > 60_000) recent.shift();
  return { callsLastMinute: recent.length, limit: config.openai.maxCallsPerMinute, pausedForSec: Math.max(0, Math.ceil((pausedUntil - now) / 1000)) };
}

/** Run one OpenAI call inside the budget. Throws AiBusyError instead of calling when over budget or cooling down. */
export async function withBudget<T>(label: string, call: () => Promise<T>): Promise<T> {
  const now = Date.now();
  if (now < pausedUntil) throw new AiBusyError(`cooling down after rate limit (${Math.ceil((pausedUntil - now) / 1000)}s left)`);
  const { callsLastMinute, limit } = aiStatus();
  if (callsLastMinute >= limit) throw new AiBusyError(`${limit} calls/min budget used`);
  recent.push(now);
  try {
    return await call();
  } catch (err) {
    const e = err as { status?: number; headers?: Record<string, string> | Headers };
    if (e.status === 429) {
      const h = e.headers;
      const retryAfter = Number(h instanceof Headers ? h.get("retry-after") : h?.["retry-after"]);
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 60_000;
      pausedUntil = Date.now() + Math.min(waitMs, 5 * 60_000);
      console.warn(`[openai] 429 on ${label}: pausing OpenAI for ${Math.round(waitMs / 1000)}s`);
    }
    throw err;
  }
}

/** Tiny LRU: Map keeps insertion order, so re-inserting on hit makes the oldest key first. */
export class Lru<V> {
  private map = new Map<string, V>();
  constructor(private max: number) {}
  get(key: string): V | undefined {
    const v = this.map.get(key);
    if (v !== undefined) {
      this.map.delete(key);
      this.map.set(key, v);
    }
    return v;
  }
  set(key: string, value: V) {
    this.map.delete(key);
    this.map.set(key, value);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
  }
}
