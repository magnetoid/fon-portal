"use client";

/** Remembers the last errors and steps in this tab, so a report can say what happened. Nothing is stored or sent until somebody saves a report. */
import { keepLast, short, type Logged, type Step } from "@/data/feedback";

let errors: Logged[] = [], steps: Step[] = [], on = false;
const now = () => new Date().toISOString();
const words = (x: unknown) => { if (x instanceof Error) return x.stack ?? `${x.name}: ${x.message}`; if (typeof x === "string") return x; try { return JSON.stringify(x) ?? String(x); } catch { return String(x); } };
export const logError = (kind: Logged["kind"], what: unknown) => { errors = keepLast(errors, { at: now(), kind, text: words(what).slice(0, 1500) }, 20); };
export const logStep = (text: string) => { steps = keepLast(steps, { at: now(), text: short(text, 90) }, 15); };
export const recent = () => ({ errors, steps });
export const forget = () => { errors = []; steps = []; };

/** Only the name of what was pressed. Typed text is never read. */
function pressed(event: MouseEvent) {
  const el = event.target instanceof Element ? event.target.closest("button, a, summary, [role=tab]") : null;
  if (el) logStep(`Pressed “${short(el.getAttribute("aria-label") || el.textContent || el.tagName.toLowerCase(), 70)}”`);
}

export function startWatching() {
  if (on) return;
  on = true;
  window.addEventListener("error", (e) => logError("error", e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e) => logError("error", e.reason));
  document.addEventListener("click", pressed, true);
  const say = console.error;
  console.error = (...all: unknown[]) => { logError("log", all.map(words).join(" ")); say.apply(console, all); };
  const ask = window.fetch;
  if (!ask) return;
  window.fetch = async (...all: Parameters<typeof fetch>) => {
    const to = all[0] instanceof Request ? all[0].url : String(all[0]);
    // Without the part after "?", which can hold more than an address.
    const name = `${all[1]?.method ?? (all[0] instanceof Request ? all[0].method : "GET")} ${new URL(to, location.href).pathname}`;
    try {
      const answer = await ask.apply(window, all);
      if (answer.status >= 400) logError("request", `${name} answered ${answer.status}`);
      return answer;
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") logError("request", `${name} failed: ${(e as Error)?.message}`);
      throw e;
    }
  };
}
