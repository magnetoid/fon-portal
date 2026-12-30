"use client";

import { useSyncExternalStore } from "react";

/** Tells others that something happened, and what. */
export function watched<T extends unknown[]>() {
  const watchers = new Set<(...x: T) => void>();
  return { on: (f: (...x: T) => void) => { watchers.add(f); return () => { watchers.delete(f); }; }, tell: (...x: T) => watchers.forEach((f) => f(...x)) };
}

/** A value kept in this browser and shared by every component and tab that reads it. With "tab" each tab keeps its own, until it is closed. */
export function createSavedState<T>(key: string, initial: T, isValid: (saved: unknown) => boolean, keep: "browser" | "tab" = "browser") {
  const storage = () => (keep === "tab" ? sessionStorage : localStorage);
  const listeners = new Set<() => void>();
  let value: T | undefined;

  function read(): T {
    try {
      const saved: unknown = JSON.parse(storage().getItem(key) ?? "null");
      if (isValid(saved)) return saved as T;
    } catch {
      // Unreadable or blocked storage: start from the sample.
    }
    return initial;
  }
  const get = () => (value ??= read());
  function set(next: T) {
    value = next;
    try {
      storage().setItem(key, JSON.stringify(next));
    } catch {
      // Storage is full or blocked: the change lasts until the page is reloaded.
    }
    listeners.forEach((notify) => notify());
  }
  function onStorage(event: StorageEvent) {
    if ((event.storageArea && event.storageArea !== storage()) || (event.key !== key && event.key !== null)) return;
    value = undefined;
    listeners.forEach((notify) => notify());
  }
  function subscribe(notify: () => void) {
    if (!listeners.size) window.addEventListener("storage", onStorage);
    listeners.add(notify);
    return () => {
      listeners.delete(notify);
      if (!listeners.size) window.removeEventListener("storage", onStorage);
    };
  }
  return { get, set, /** Without a component: follow what other tabs save. */ follow: () => subscribe(() => {}), reset: () => set(initial), use: () => useSyncExternalStore(subscribe, get, () => initial) };
}
