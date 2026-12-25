"use client";

import { useSyncExternalStore } from "react";

type Toast = { id: number; text: string };
const NONE: Toast[] = [];
const listeners = new Set<() => void>();
let shown = NONE;
let last = 0;
const set = (next: Toast[]) => { shown = next; listeners.forEach((notify) => notify()); };
const subscribe = (notify: () => void) => { listeners.add(notify); return () => { listeners.delete(notify); }; };

/** A short confirmation that leaves by itself. It never carries something the person must act on. */
export function toast(text: string) {
  const id = ++last;
  set([...shown.slice(-2), { id, text }]);
  setTimeout(() => set(shown.filter((t) => t.id !== id)), 3200);
}

/** Read out politely, so it does not interrupt what a screen reader is saying. */
export function Toasts() {
  const list = useSyncExternalStore(subscribe, () => shown, () => NONE);
  return <div className="toasts" aria-live="polite">{list.map((t) => <p key={t.id}>{t.text}</p>)}</div>;
}
