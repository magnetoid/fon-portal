/** Templates, the letterhead, links to design files, drafts of documents and ideas between the portal and its database. They live in the same table as the settings. */
import { act, list, LONG, maybe, name, oneOf, orNull, realLink, shape, text, whole, who, yes, type Check } from "./checks";
import { isFigma } from "./embed";
import { isShared as isSharedEvent } from "./events";
import { CURRENCIES, EXAMPLE_PLAN, HOLDERS, STREAMS } from "./plan";
import { FIGMA_TEMPLATES, SAMPLE_SETUP, SAMPLE_TEMPLATES, type DraftDocument, type Episode, type Idea, type Setup, type Stationery, type Template } from "./setup";
import { isRecord, isText } from "./shared-work";

type Records = { template: Template; letterhead: Stationery; figma: { url: string }; document: DraftDocument; idea: Idea };
export const SETUP_KINDS = ["template", "letterhead", "figma", "document", "idea"] as const;
export type SetupKind = (typeof SETUP_KINDS)[number];
export type SetupEntry = { [K in SetupKind]: { id: string; kind: K; recordId: string; scope: string; record: Records[K] } }[SetupKind];
export type SetupInput = { kind: SetupKind; recordId: string; scope: string; version: number; data: Record<string, unknown> };
export type SavedSetup = SetupInput & { id: string; creatorId: string; at: string };

export const setupId = (kind: SetupKind, recordId: string) => `${kind}:${recordId}`;
const known = new WeakMap<object, SetupEntry>();
/** The same record always gives the same entry, so a change is a new entry. */
function entry<K extends SetupKind>(kind: K, recordId: string, scope: string, record: Records[K]): SetupEntry {
  const id = setupId(kind, recordId), old = known.get(record);
  if (old?.id === id && old.scope === scope) return old;
  const next = { id, kind, recordId, scope, record } as unknown as SetupEntry;
  known.set(record, next);
  return next;
}
/** An address is no object, so its entry is remembered by what it says. */
const addresses = new Map<string, { url: string }>();
const addressOf = (id: string, url: string) => { const key = `${id} ${url}`; if (!addresses.has(key)) addresses.set(key, { url }); return addresses.get(key)!; };

export const setupEntries = (s: Setup): SetupEntry[] => [
  ...s.templates.map((t) => entry("template", t.id, t.scope ?? "company", t)),
  entry("letterhead", "workspace", "company", s.stationery),
  ...Object.entries(s.figma).map(([id, url]) => entry("figma", id, "company", addressOf(id, url))),
  ...s.documents.map((d) => entry("document", d.id, d.scope, d)),
  ...s.ideas.map((i) => entry("idea", i.id, "company", i)),
];
const of = <K extends SetupKind>(all: SetupEntry[], kind: K) => all.filter((e) => e.kind === kind).map((e) => e.record as Records[K]);
/** Built-in outlines that nobody changed stand where they always do. */
export function toSetup(all: SetupEntry[]): Omit<Setup, "episodes"> {
  const found = of(all, "template");
  return {
    templates: [...SAMPLE_TEMPLATES.map((b) => found.find((t) => t.id === b.id) ?? b), ...found.filter((t) => !isBuiltIn(t.id))],
    stationery: of(all, "letterhead")[0] ?? SAMPLE_SETUP.stationery,
    figma: Object.fromEntries(all.flatMap((e) => (e.kind === "figma" ? [[e.recordId, e.record.url]] : []))),
    documents: of(all, "document"), ideas: of(all, "idea"),
  };
}
export const isBuiltIn = (templateId: string) => SAMPLE_TEMPLATES.some((b) => b.id === templateId);
/** Everything except the example idea, and what belongs to drafts and sample events. */
export const isSharedSetup = (e: SetupEntry, episodes: Episode[]) =>
  !(e.kind === "idea" && e.recordId === EXAMPLE_PLAN.id) && (e.scope === "company" || episodes.some((x) => x.id === e.scope && isSharedEvent(x)));

export function setupName(kind: SetupKind, recordId: string, data: object): string {
  const d = data as { name?: string; title?: string };
  if (kind === "letterhead") return "The letterhead";
  if (kind === "figma") return `The link for ${FIGMA_TEMPLATES.find((t) => t.id === recordId)?.name ?? "a template"}`;
  return (kind === "document" ? d.title : d.name) ?? "";
}
export function toSetupInput(e: SetupEntry, version: number): SetupInput {
  // The place and the maker stand beside the record.
  const { scope: _scope, creatorId: _creatorId, ...data } = e.record as Record<string, unknown>;
  return { kind: e.kind, recordId: e.recordId, scope: e.scope, version, data };
}
export function toSetupEntry(s: SavedSetup): SetupEntry {
  const place = s.kind === "template" || s.kind === "document" ? { scope: s.scope } : {}, maker = s.kind === "document" || s.kind === "idea" ? { creatorId: s.creatorId } : {};
  return entry(s.kind, s.recordId, s.scope, (s.kind === "figma" ? addressOf(s.recordId, String(s.data.url)) : { ...s.data, ...place, ...maker }) as never);
}

/* ---------- What the portal's server accepts ---------- */

const number: Check = (x) => typeof x === "number" && Number.isFinite(x) && Math.abs(x) < 1e12;
const maybeNumber = orNull(number), id = text(80), body: Check = (x) => LONG(x) && !!(x as string).trim();
const streamId = oneOf(STREAMS.map((s) => s.id));
const signers = maybe(list(text(), 50));
/** A letterhead as it stands on one document. */
export const stationery = shape({ company: name, identity: text(), header: text(), footer: text(), pages: oneOf(["of", "number", "none"]), logo: maybe((x) => x === "" || (isText(x, 150_000) && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(x))) });
const wording = { name, type: name, body, version: whole, signers };
const CHECKS: Record<SetupKind, Check> = {
  template: shape({ id, ...wording, ownerId: maybe(who), past: maybe(list(shape({ ...wording, ...act }), 1000)) }),
  letterhead: stationery,
  figma: shape({ url: (x) => x === "" || (realLink(x) && isFigma(x as string)) }),
  document: shape({ id, title: name, templateId: id, templateVersion: whole, body, signers, stationery, version: whole, values: (x) => isRecord(x) && Object.keys(x).length <= 200 && Object.entries(x).every(([k, v]) => /^\w{1,80}$/.test(k) && text(5000)(v)) }),
  idea: shape({
    id, name, capacity: number, attendance: number, fee: number, opening: number, removed: maybe(yes),
    streams: shape(Object.fromEntries(STREAMS.map((s) => [s.id, shape({ holder: oneOf(["", ...HOLDERS]), value: number, share: maybeNumber, payDay: maybeNumber })]))),
    advances: list(shape({ id, stream: streamId, amount: number, day: maybeNumber }), 500),
    costs: list(shape({ id, name: text(), amount: number, currency: oneOf(CURRENCIES), rate: maybeNumber, terms: text(5000), instalments: list(shape({ label: text(), amount: number, day: maybeNumber, weight: maybe(number) }), 200) }), 500),
  }),
};
export function isSetupInput(x: unknown): x is SetupInput {
  if (!isRecord(x) || !SETUP_KINDS.includes(x.kind as SetupKind) || !name(x.recordId) || !isText(x.recordId, 200) || !isText(x.scope, 80) || !whole(x.version) || !isRecord(x.data)) return false;
  const { kind, recordId, data } = x as SetupInput;
  if (kind === "letterhead" ? recordId !== "workspace" : kind === "figma" ? !FIGMA_TEMPLATES.some((t) => t.id === recordId) : data.id !== recordId) return false;
  return CHECKS[kind](data);
}
