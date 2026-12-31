/** Two versions of a page next to each other. */
import { assetById, type Media, type Ref } from "./media";
import { dateLine, LABELS, type AnyDoc, type Content, type EventContent, type Faq, type SetTime } from "./website";

export type Difference = { label: string; was: string; now: string };
const isRef = (v: unknown): v is Ref => !!v && typeof v === "object" && "assetId" in v;
function shown(key: string, value: unknown, m: Media): string {
  if (value === null || value === undefined || value === "") return "Nothing";
  if (isRef(value)) return `${assetById(m, value.assetId)?.name ?? "A file that is gone"}${value.pin ? `, version ${value.pin}` : ""}`;
  if (key === "sets") return (value as SetTime[]).map((x) => [x.start ? `${x.start.slice(0, 10)} ${x.start.slice(11)}` : "No time", x.artist, x.stage].filter(Boolean).join(" · ")).join("\n") || "Nothing";
  if (key === "faq") return (value as Faq[]).map((x) => `${x.q}\n${x.a}`).join("\n\n") || "Nothing";
  return Array.isArray(value) ? value.join(", ") || "Nothing" : String(value);
}
/** Field by field, with the old and the new words. Empty when both say the same. */
export function compareContent(from: Content, to: Content, m: Media): Difference[] {
  const a = from as unknown as Record<string, unknown>, b = to as unknown as Record<string, unknown>;
  return Object.keys(LABELS).filter((k) => k in a || k in b).map((k) => ({ label: LABELS[k], was: shown(k, a[k], m), now: shown(k, b[k], m) })).filter((x) => x.was !== x.now);
}
/** Every version, newest first, with the draft on top. The draft has the number 0. */
export const versionsOf = (d: AnyDoc): { n: number; label: string; content: Content }[] => [{ n: 0, label: "The draft now", content: d.draft }, ...d.releases.toReversed().map((r) => ({ n: r.n, label: `Version ${r.n}${r.n === d.live ? ", public now" : ""}`, content: r.content }))];

/** Facts that an answer can take from the page, as the words people choose from. */
export const factChoices = (c: EventContent): { id: string; label: string }[] => [
  { id: "date", label: `Date: ${dateLine(c)}` }, { id: "place", label: "Place" }, { id: "doors", label: "Time when the doors open" }, { id: "tickets", label: "Where to buy tickets" }, { id: "lineup", label: "Lineup" },
  ...c.sets.map((x) => ({ id: `set:${x.id}`, label: `Set time of ${x.artist}` })),
];
