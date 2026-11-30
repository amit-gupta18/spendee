import type { AskKind } from "../../../shared/index";
import { detectAction, type DetectedAction } from "./actions";
import { detectAsk } from "./ask";
import { normalize } from "./normalize";
import { detectPersonal, type DetectedPersonal } from "./personal";
import { detectQuery, type QuerySpec } from "./query";

/** Where an utterance goes in /api/parse. Pure, so the order is unit-tested. */
export type Route =
  | { kind: "empty" }
  | { kind: "ask"; ask: Exclude<AskKind, "overview"> } // analysis / advice / forecast / goals → the assistant
  | { kind: "query"; spec: QuerySpec } // plain totals: "how much on food this week?"
  | { kind: "personal"; personal: DetectedPersonal } // goals and profile set-up, confirmed first
  | { kind: "action"; action: DetectedAction } // undo / settle, confirmed first
  | { kind: "entries" }; // everything else: new expenses and loans

export function routeUtterance(text: string, today: string): Route {
  if (!text.trim() || normalize(text).replace(/[ ,]/g, "").length === 0) return { kind: "empty" };
  // Before detectQuery, which would read "month end tak kitna jayega" as a plain total.
  const ask = detectAsk(text);
  if (ask) return { kind: "ask", ask };
  const spec = detectQuery(text, today);
  if (spec) return { kind: "query", spec };
  const personal = detectPersonal(text, today);
  if (personal) return { kind: "personal", personal };
  const action = detectAction(text);
  if (action) return { kind: "action", action };
  return { kind: "entries" };
}
