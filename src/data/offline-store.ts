"use client";

/** What this device knows about the network and about its own copy of the Show day screen. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { createSavedState } from "./saved-state";

const watch = (notify: () => void) => { window.addEventListener("online", notify); window.addEventListener("offline", notify); return () => { window.removeEventListener("online", notify); window.removeEventListener("offline", notify); }; };
/** False only when the device itself says it has no network. A weak signal can still look like a network. */
export const useOnline = () => useSyncExternalStore(watch, () => navigator.onLine, () => true);

const seen = createSavedState<string>("fon-online-v1", "", (s) => typeof s === "string");
/** When this device last had a network. */
export const useLastOnline = seen.use;
export const markOnline = () => { if (navigator.onLine) seen.set(new Date().toISOString()); };

const CACHE = "fon-show-day-v1";
const copyListeners = new Set<() => void>();
export type Copy = { state: "checking" | "none" | "unsupported" } | { state: "kept"; at: string };
async function readCopy(): Promise<Copy> {
  if (typeof caches === "undefined" || !("serviceWorker" in navigator)) return { state: "unsupported" };
  const hit = await (await caches.open(CACHE)).match("/show-day");
  const at = hit?.headers.get("x-saved-at");
  return at ? { state: "kept", at } : { state: "none" };
}
export function useCopy(): Copy {
  const [copy, setCopy] = useState<Copy>({ state: "checking" });
  useEffect(() => {
    let on = true;
    const read = () => void readCopy().then((c) => on && setCopy(c), () => on && setCopy({ state: "unsupported" }));
    read();
    copyListeners.add(read);
    return () => { on = false; copyListeners.delete(read); };
  }, []);
  return copy;
}
/** Asks for a fresh copy. Resolves to false when it could not be made, and the earlier copy stays. */
export async function refreshCopy(): Promise<boolean> {
  const worker = (await navigator.serviceWorker?.getRegistration())?.active;
  if (!worker) return false;
  const kept = await new Promise<boolean>((done) => {
    const hear = (e: MessageEvent) => { if (typeof e.data?.kept === "boolean") { navigator.serviceWorker.removeEventListener("message", hear); done(e.data.kept); } };
    navigator.serviceWorker.addEventListener("message", hear);
    worker.postMessage("keep");
    setTimeout(() => { navigator.serviceWorker.removeEventListener("message", hear); done(false); }, 30_000);
  });
  copyListeners.forEach((read) => read());
  return kept;
}
/** Starts keeping the copy. Only in the built portal: in development the files change all the time. */
export function useKeeper() {
  useEffect(() => {
    markOnline();
    const timer = setInterval(markOnline, 60_000);
    window.addEventListener("online", markOnline);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then(() => navigator.serviceWorker.ready).then(() => refreshCopy()).catch(() => {});
    }
    return () => { clearInterval(timer); window.removeEventListener("online", markOnline); };
  }, []);
}
