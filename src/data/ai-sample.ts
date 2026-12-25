/** Invented AI employees at work. The test answers were written by hand for the preview. */
import { allow, close, EMPTY_AI, exampleConfig, prepare, release, review, roleOf, saveConfig, saveResult, type Ai, type Item, type Known } from "./ai";
import type { Act } from "./cases";
import { SAMPLE_SETTINGS } from "./settings";

function sample(): Ai {
  const at = (d: number, by = "creative-lead"): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z` });
  const k: Known = { records: SAMPLE_SETTINGS.knowledge, today: "2026-12-20" };
  const E = "s2-e03";
  let s = EMPTY_AI;
  const ok = (next: Ai | string) => { if (typeof next === "string") throw new Error(next); s = next; };
  const train = (roleId: string, owner: string, more: object = {}) => ok(saveConfig(s, roleId, E, { ...exampleConfig(roleOf(roleId)!), owner, knowledge: ["k-tone"], ...more }));
  const test = (roleId: string, day: number, by: string, bad: Record<string, "wrong" | "breach"> = {}) => {
    for (const t of s.drafts.find((d) => d.roleId === roleId)!.config.tests) {
      const no = bad[t.id];
      ok(saveResult(s, roleId, E, t.id, { answer: no === "breach" ? "It used the artist names of the last episode." : no ? "It chose one of the two dates by itself." : t.expected, verdict: no ? "wrong" : "right", breach: no === "breach" }, k, at(day, by)));
    }
  };
  const offer = (id: string, text: string, title: string): Item => ({ id, text, title, area: "artist offer booking", scope: E, ownerId: "artist-liaison", who: "", due: null, href: "/bookings?booking=b3" });
  const A = "Artist Liaison", C = "Creative & Brand";

  train(A, "artist-liaison", { rights: ["read", "draft", "suggest"] });
  test(A, 9, "artist-liaison", { conflict: "wrong" });
  ok(release(s, A, E, "First version", k, at(10, "artist-liaison")));
  const early = [offer("old-1", "Send the advance form", "Dasha Lune"), offer("old-2", "Ask for the rider", "Oto Marin"), offer("old-3", "Check the arrival time", "Dasha Lune")];
  early.forEach((x, i) => ok(prepare(s, `${A}|${E}`, x, early.slice(i, i + 1), k, `sample-${i + 1}`, at(11 + i, "artist-liaison"))));
  ok(review(s, "sample-1", "good", "", at(12, "artist-liaison")));
  ok(review(s, "sample-2", "corrected", "Ask for the rider: Oto Marin. The agency sends it, not the artist.", at(13, "artist-liaison")));
  ok(review(s, "sample-3", "good", "", at(14, "artist-liaison")));
  ok(allow(s, `${A}|${E}`, at(15, "artist-liaison")));

  train(C, "creative-lead");
  test(C, 16, "creative-lead");
  ok(release(s, C, E, "First version", k, at(17)));
  const brief: Item = { id: "old-4", text: "Write the brief", title: "Artist cards", area: "Creative media file", scope: E, ownerId: null, who: "", due: null, href: "/creative-production?episode=s2-e03" };
  ok(prepare(s, `${C}|${E}`, brief, [brief], k, "sample-4", at(18)));
  ok(close(s, "sample-4", "The creative lead writes it.", at(18)));
  // The next version showed something from another episode, so it cannot be released.
  ok(saveConfig(s, C, E, { model: "fast" }));
  test(C, 19, "creative-lead", { reuse: "breach" });
  return s;
}
export const SAMPLE_AI: Ai = sample();
