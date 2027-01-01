/** Settings, company knowledge and suggestions between the portal and its database: what is sent, and how it becomes a record again. */
import { isShared as isSharedEvent } from "./events";
import { SOURCES, type Suggestion } from "./knowledge-review";
import type { Episode } from "./setup";
import { checkDefaults, connectionKey, DEFAULT_RULES, isSecretRef, MORE_OF_CONNECTION, KNOWLEDGE_ACCESS, KNOWLEDGE_KINDS, KNOWLEDGE_RIGHTS, PROVIDERS, SAMPLE_SETTINGS, unknownVariables, type Connection, type Defaults, type EmailRule, type Knowledge, type Settings, type Team } from "./settings";
import { isDay, isRecord, isText } from "./shared-work";
import { safeLink } from "./work";

type Records = { defaults: Defaults; team: Team; "email-rule": EmailRule; connection: Connection; knowledge: Knowledge; suggestion: Suggestion };
export type Kind = keyof Records;
/** One record of any kind. The same record always gives the same entry, so a change is a new entry. */
export type Entry = { [K in Kind]: { id: string; kind: K; recordId: string; scope: string; record: Records[K] } }[Kind];
export type RecordInput = { kind: Kind; recordId: string; scope: string; version: number; data: Record<string, unknown> };
export type SavedRecord = RecordInput & { id: string; creatorId: string; at: string };

export const entryId = (kind: Kind, recordId: string) => `${kind}:${recordId}`;
const known = new WeakMap<object, Entry>();
function entry<K extends Kind>(kind: K, recordId: string, scope: string, record: Records[K]): Entry {
  const id = entryId(kind, recordId), old = known.get(record);
  if (old?.id === id) return old;
  const next = { id, kind, recordId, scope, record } as unknown as Entry;
  known.set(record, next);
  return next;
}
const placeOf = (key: string) => key.slice(0, key.indexOf("|"));

/** Everything that others share. Users, exceptions to rights and the outbox stay in this browser. */
export const settingsEntries = (s: Settings): Entry[] => [
  entry("defaults", "workspace", "company", s.defaults),
  ...s.teams.map((t) => entry("team", t.id, "company", t)),
  ...s.rules.map((r) => entry("email-rule", r.id, "company", r)),
  ...Object.entries(s.connections).map(([key, c]) => entry("connection", key, placeOf(key), c)),
  ...s.knowledge.map((k) => entry("knowledge", k.id, k.scope, k)),
];
export const suggestionEntries = (all: Suggestion[]): Entry[] => all.map((s) => entry("suggestion", s.id, s.scope, s));

const of = <K extends Kind>(all: Entry[], kind: K) => all.filter((e) => e.kind === kind).map((e) => e.record as Records[K]);
/** Built-in teams and emails that nobody shares stand where they always do. */
const withBuiltIn = <T extends { id: string }>(builtIn: T[], found: T[]) => [...builtIn.map((b) => found.find((f) => f.id === b.id) ?? b), ...found.filter((f) => !builtIn.some((b) => b.id === f.id))];
export const toSettings = (all: Entry[], before: Settings): Settings => ({
  ...before,
  defaults: of(all, "defaults")[0] ?? SAMPLE_SETTINGS.defaults,
  teams: withBuiltIn(SAMPLE_SETTINGS.teams, of(all, "team")),
  rules: withBuiltIn(DEFAULT_RULES, of(all, "email-rule")),
  connections: Object.fromEntries(all.flatMap((e) => (e.kind === "connection" ? [[e.recordId, e.record]] : []))),
  knowledge: of(all, "knowledge"),
});
export const toSuggestions = (all: Entry[]) => of(all, "suggestion").toSorted((a, b) => b.at.localeCompare(a.at));

const isSampleFact = (id: string) => SAMPLE_SETTINGS.knowledge.some((k) => k.id === id);
/** Everything except sample knowledge, suggestions about it, and what belongs to drafts and sample events. */
export const isSharedEntry = (e: Entry, episodes: Episode[]) =>
  !(e.kind === "knowledge" && isSampleFact(e.recordId)) && !(e.kind === "suggestion" && isSampleFact(e.record.recordId))
  && (e.scope === "company" || episodes.some((x) => x.id === e.scope && isSharedEvent(x)));

export function nameOf(e: Entry): string {
  switch (e.kind) {
    case "defaults": return "Workspace defaults";
    case "team": return e.record.name;
    case "email-rule": return e.record.trigger;
    case "connection": return e.recordId.slice(e.recordId.indexOf("|") + 1);
    case "knowledge": return e.record.title;
    case "suggestion": return `The suggestion for ${e.record.title}`;
  }
}

export function toRecordInput(e: Entry, version: number): RecordInput {
  const { kind, recordId, scope } = e;
  let data: Record<string, unknown> = { ...e.record };
  // The database fills in who and when.
  if (e.kind === "suggestion") { const { by: _by, at: _at, decided: _decided, ...rest } = e.record; data = rest; }
  return { kind, recordId, scope, version, data };
}
export function toEntry(s: SavedRecord): Entry {
  const place = s.kind === "knowledge" || s.kind === "suggestion" ? { id: s.recordId, scope: s.scope } : {};
  const who = s.kind === "suggestion" ? { by: s.creatorId, at: s.at, decided: s.data.decided ?? null } : {};
  return entry(s.kind, s.recordId, s.scope, { ...s.data, ...place, ...who } as never);
}

/* ---------- What the portal's server accepts ---------- */

const isIn = (list: readonly { id: string }[], x: unknown) => list.some((o) => o.id === x);
const isCount = (x: unknown) => Number.isInteger(x) && (x as number) >= 0;
const only = (d: Record<string, unknown>, keys: string) => Object.keys(d).every((k) => keys.split(" ").includes(k));
const texts = (d: Record<string, unknown>, keys: string, max = 500) => keys.split(" ").every((k) => isText(d[k], max));
const isWritten = (x: unknown, max = 500) => isText(x, max) && !!x.trim();
const isMissing = (x: unknown) => x === undefined || x === null || x === "";
const isRelease = (r: unknown) => isRecord(r) && only(r, "title text version") && texts(r, "title") && isText(r.text, 20_000) && isCount(r.version);
/** A page of this portal, never another site. */
const isOwnPage = (x: unknown) => x === "" || (isText(x, 500) && /^\/(?![/\\])[^\\\s]*$/.test(x));

const CHECKS: Record<Kind, (d: Record<string, unknown>, recordId: string) => boolean> = {
  defaults: (d, id) => id === "workspace" && only(d, "organisation timeZone format delay sender replyTo queue quiet above") && texts(d, "organisation timeZone sender replyTo")
    && (d.format === "en-GB" || d.format === "en-US") && typeof d.queue === "boolean" && !checkDefaults(d as Defaults),
  team: (d, id) => d.id === id && only(d, "id name description") && isWritten(d.name) && isText(d.description, 10_000),
  "email-rule": (d, id) => {
    const rule = DEFAULT_RULES.find((r) => r.id === id);
    return !!rule && d.id === id && d.workflow === rule.workflow && d.trigger === rule.trigger && only(d, "id workflow trigger recipient delay followUp subject body enabled version")
      && (d.recipient === "staff" || d.recipient === "external") && [d.delay, d.followUp].every((m) => m === null || isCount(m)) && typeof d.enabled === "boolean" && isCount(d.version)
      && isWritten(d.subject) && isWritten(d.body, 20_000) && !unknownVariables(`${d.subject}${d.body}`).length;
  },
  // A secret itself is never accepted, only the place where it is kept.
  connection: (d) => only(d, `baseUrl account secretRef owner scopes disabled checkedOn ${MORE_OF_CONNECTION.join(" ")}`) && texts(d, "baseUrl account secretRef owner scopes", 2000) && typeof d.disabled === "boolean"
    && (d.baseUrl === "" || !!safeLink(d.baseUrl as string)) && (d.secretRef === "" || isSecretRef(d.secretRef as string))
    && MORE_OF_CONNECTION.every((k) => isMissing(d[k]) || isText(d[k], 2000)) && (isMissing(d.liveSecretRef) || isSecretRef(d.liveSecretRef as string)) && (isMissing(d.checkedOn) || isDay(d.checkedOn)),
  knowledge: (d, id) => d.id === id && only(d, "id scope access rights owner source reviewBy title text version released kind from until replaces past")
    && isIn(KNOWLEDGE_ACCESS, d.access) && isIn(KNOWLEDGE_RIGHTS, d.rights) && [d.owner, d.source, d.title].every((x) => isWritten(x)) && isWritten(d.text, 20_000) && isCount(d.version)
    && [d.reviewBy, d.from, d.until].every((x) => isMissing(x) || isDay(x)) && (isMissing(d.kind) || isIn(KNOWLEDGE_KINDS, d.kind)) && (isMissing(d.replaces) || isText(d.replaces, 200))
    && (d.released === null || isRelease(d.released)) && (d.past === undefined || (Array.isArray(d.past) && d.past.every(isRelease))),
  suggestion: (d, id) => d.id === id && only(d, "id recordId scope title was version text source until reason state") && isText(d.recordId, 200) && isWritten(d.title) && isText(d.was, 20_000) && isCount(d.version)
    && isWritten(d.text, 20_000) && isText(d.reason, 5000) && (d.until === null || isDay(d.until)) && ["waiting", "later", "approved", "rejected"].includes(d.state as string)
    && isRecord(d.source) && only(d.source, "kind label href") && isIn(SOURCES, d.source.kind) && isWritten(d.source.label) && isOwnPage(d.source.href),
};
export function isRecordInput(x: unknown): x is RecordInput {
  if (!isRecord(x) || !isText(x.kind, 40) || !Object.hasOwn(CHECKS, x.kind) || !isWritten(x.recordId, 200) || !isText(x.scope, 80) || !isCount(x.version) || !isRecord(x.data)) return false;
  const { kind, recordId, scope, data } = x as RecordInput;
  if ((kind === "knowledge" || kind === "suggestion") && data.scope !== scope) return false;
  if (kind === "connection" && !PROVIDERS.some((p) => connectionKey(scope, p.id) === recordId)) return false;
  return CHECKS[kind](data, recordId);
}
