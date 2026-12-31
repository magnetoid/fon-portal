/** The next actions in production, for My Work. */
import { lastRelease, waitingAcks, type Production } from "./production";
import { readinessSteps } from "./readiness";
import type { Right } from "./settings";
import type { Scope } from "./work";

export type ProductionStep = { id: string; text: string; title: string; scope: Scope; ownerId: string; href: string; fn: string; right: Right };
export function productionSteps(s: Production, today: string, personId: string): ProductionStep[] {
  const releases = [...new Set(s.releases.map((r) => r.scope))].map((scope) => lastRelease(s, scope)!).filter((r) => r.n > 1);
  return [
    ...s.handovers.filter((h) => !h.taken).map((h): ProductionStep => ({ id: h.id, text: "Take control of the show day", title: h.note || "Show day", scope: h.scope, ownerId: h.to, href: "/show-day", fn: "Show day", right: "edit" })),
    ...s.incidents.filter((i) => !i.closed).map((i): ProductionStep => ({ id: i.id, text: "Solve an incident", title: `${i.code} ${i.title}`, scope: i.scope, ownerId: i.ownerId, href: "/show-day", fn: "Show day", right: "edit" })),
    ...releases.flatMap((r) => waitingAcks(r).map((p): ProductionStep => ({ id: `${r.id} ${p}`, text: "Read the new timetable", title: `Version ${r.n}`, scope: r.scope, ownerId: p, href: "/schedule", fn: "Stage scheduling", right: "read" }))),
    ...readinessSteps(s, today).map((x): ProductionStep => ({ ...x, right: x.text.startsWith("Review") || x.text.startsWith("Decide") ? "approve" : "edit" })),
  ].filter((x) => !personId || x.ownerId === personId);
}
