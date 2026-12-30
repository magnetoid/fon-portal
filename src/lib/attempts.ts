/** Slows down password guessing: after ten wrong tries for one email from one address, a wait of 15 minutes. */
const WAIT = 15 * 60_000, MOST = 10_000;
const tries = new Map<string, { count: number; until: number }>();

export function blocked(key: string, limit = 10, now = Date.now()): boolean {
  const t = tries.get(key);
  return !!t && t.until > now && t.count >= limit;
}
export function failed(key: string, now = Date.now()) {
  if (tries.size >= MOST) for (const [k, t] of tries) if (t.until <= now) tries.delete(k);
  // Still full: forget the oldest, so the list never fills the memory.
  if (tries.size >= MOST) tries.delete(tries.keys().next().value!);
  const t = tries.get(key);
  tries.set(key, { count: t && t.until > now ? t.count + 1 : 1, until: now + WAIT });
}
export const passed = (key: string) => void tries.delete(key);
