"use client";

/** Keeps reports in this browser. For somebody who is signed in, reports-sync.ts also keeps them in the database. */
import { useMemo } from "react";
import type { Person } from "./audience";
import { target } from "./audience";
import type { Act } from "./cases";
import { useFinance, useSources } from "./finance-store";
import { useAudience, useService } from "./marketing-store";
import { useMerchandise } from "./merchandise-store";
import { mayChange, NOT_YOURS } from "./me";
import type { Data } from "./metrics";
import { EMPTY_REPORTS, follow, type Found, type Reports } from "./reports";
import { SAMPLE_REPORTS } from "./reports-sample";
import { createSavedState, watched } from "./saved-state";
import { reportEntries } from "./shared-reports";
import { CURRENT_PERSON_ID, type Scope } from "./work";
import { addItems, getWork, updateWork, useToday } from "./work-store";

const store = createSavedState<Reports>("fon-reports-v1", SAMPLE_REPORTS, (s) => !!s && Object.keys(EMPTY_REPORTS).every((k) => Array.isArray((s as Record<string, unknown>)[k])));
export const useReports = store.use;
/** For reports-sync.ts: everything, and a change that came from the database. */
export const getReports = store.get, setReports = store.set;
/** Which record a person changed. Nothing when all starts again. */
const changes = watched<[id?: string]>();
export const onReportChange = changes.on;
export function resetReports() { store.reset(); changes.tell(); }
function save(next: Reports) {
  const before = new Set(reportEntries(store.get()));
  store.set(next);
  reportEntries(next).filter((e) => !before.has(e)).forEach((e) => changes.tell(e.id));
}
const now = (): Act => ({ by: CURRENT_PERSON_ID, at: new Date().toISOString() });

/** Works on the latest saved state and returns the reason when nothing changed. */
export function changeReports(change: (s: Reports, act: Act) => Reports | string): string {
  const next = change(store.get(), now());
  if (typeof next === "string") return next;
  save(next);
  return "";
}
/** The only place where a difference becomes a task. */
export function followUp(f: Found, input: { ownerId: string; due: string | null }, today: string): string {
  const next = follow(store.get(), f, input, today, now());
  if (typeof next === "string") return next;
  addItems([next.task]);
  save(next.reports);
  return "";
}
/** A closed difference has nothing left to do, so its task is done too. */
export function closeWith(taskId: string, change: Parameters<typeof changeReports>[0]): string {
  const task = getWork().find((w) => w.id === taskId);
  if (task && !mayChange(task)) return NOT_YOURS;
  const problem = changeReports(change);
  if (!problem) updateWork(taskId, { status: "done" });
  return problem;
}
/** Reads every module, because figures have to be complete. What a role may see is decided for each figure. */
export function useReportData(people: Person[]): Data {
  const f = useFinance();
  const src = useSources();
  const merch = useMerchandise();
  const audience = useAudience();
  const service = useService();
  const { scans, off } = useReports();
  const today = useToday();
  return useMemo(() => ({ f, src, merch, people, service, scans, off, today, mayMail: (p: Person, scope: Scope) => !target(audience, p, { id: "", scope, purpose: "promo", channel: "email", skipBuyers: false }, today).reason }), [f, src, merch, people, audience, service, scans, off, today]);
}
