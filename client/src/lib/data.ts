"use client";

import type { Health, Insights, ReplyLanguage, Settings, Summary } from "@shared/index";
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

// The UI language (settings.replyLanguage), shared by every component on the page.
// English until the server says otherwise; useSettings keeps it current after a change.
let currentLang: ReplyLanguage = "english";
let langLoaded = false;
const langListeners = new Set<(l: ReplyLanguage) => void>();
function publishLang(l: ReplyLanguage) {
  langLoaded = true;
  if (l === currentLang) return;
  currentLang = l;
  langListeners.forEach((fn) => fn(l));
}

/** UI language for components that don't load settings themselves (Nav, Hisaab). */
export function useLang(): ReplyLanguage {
  const [lang, setLang] = useState<ReplyLanguage>("english"); // matches the server render
  useEffect(() => {
    langListeners.add(setLang);
    setLang(currentLang);
    if (!langLoaded) api.settings().then((s) => publishLang(s.replyLanguage)).catch(() => {});
    return () => {
      langListeners.delete(setLang);
    };
  }, []);
  return lang;
}

export function useSettings(ready: boolean) {
  const [settings, setSettingsState] = useState<Settings | null>(null);
  const setSettings = useCallback((s: Settings) => {
    setSettingsState(s);
    publishLang(s.replyLanguage);
  }, []);
  useEffect(() => {
    if (ready) api.settings().then(setSettings).catch(() => {});
  }, [ready, setSettings]);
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

/** Forecast, where the money went and savings levers for the "Ask Munshi" card. Refresh after every save. */
export function useInsights(ready: boolean) {
  const [insights, setInsights] = useState<Insights | null>(null);
  const refresh = useCallback(() => {
    api.insights().then(setInsights).catch(() => {});
  }, []);
  useEffect(() => {
    if (ready) refresh();
  }, [ready, refresh]);
  return { insights, refresh };
}
