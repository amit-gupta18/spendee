"use client";

import type { Health, Settings, Summary } from "@shared/index";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

/** Polls /api/health so the UI can show "Smart mode: off (key not set)" and connection state. */
export function useHealth() {
  const [health, setHealth] = useState<Health | null>(null);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const h = await api.health();
        if (!alive) return;
        setHealth(h);
        setOffline(false);
        timer = setTimeout(check, h.db === "up" ? 30000 : 3000);
      } catch {
        if (!alive) return;
        setOffline(true);
        timer = setTimeout(check, 3000);
      }
    };
    void check();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);
  return { health, offline };
}

export function useSettings(ready: boolean) {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    if (ready) api.settings().then(setSettings).catch(() => {});
  }, [ready]);
  return { settings, setSettings };
}

export function useSummary(ready: boolean) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const refresh = useCallback(() => {
    api.summary().then(setSummary).catch(() => {});
  }, []);
  useEffect(() => {
    if (ready) refresh();
  }, [ready, refresh]);
  return { summary, setSummary, refresh };
}
