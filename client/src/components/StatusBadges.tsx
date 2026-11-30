"use client";

import type { Health } from "@shared/index";

export function StatusBadges({ health, offline }: { health: Health | null; offline: boolean }) {
  if (offline) return <span className="badge badge-red" title="The API server is not reachable">● Server offline</span>;
  if (!health) return <span className="badge">● Connecting…</span>;
  return (
    <div className="badges">
      {health.db === "down" && <span className="badge badge-amber">● DB starting</span>}
      {health.ai === "on" ? (
        <span className="badge badge-green" title="OpenAI transcription and parsing are on">✦ Smart mode: on</span>
      ) : (
        <span className="badge badge-quiet" title="Set OPENAI_API_KEY on the server to enable OpenAI. Everything still works without it.">
          Smart mode off<span className="sr-only"> (key not set)</span>
        </span>
      )}
    </div>
  );
}
