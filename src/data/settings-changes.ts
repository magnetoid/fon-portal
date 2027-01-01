/** Who changed what in Settings, in words. */
import { entryId, nameOf, toEntry, type Entry, type Kind, type SavedRecord } from "./shared-records";
import { SETUP_KINDS, setupName, type SetupKind } from "./shared-setup";
import { formatDate, personName, type ScopeOption } from "./work";

export const KIND_LABELS: Record<Kind | SetupKind | "user" | "rights", string> = { template: "Templates", letterhead: "Letterhead", figma: "Design files", document: "Documents", idea: "Ideas", defaults: "Workspace defaults", team: "Teams", "email-rule": "Lifecycle emails", connection: "Integrations", knowledge: "Company knowledge", suggestion: "Suggestions", user: "Users", rights: "Roles & permissions" };
export type HistoryKind = keyof typeof KIND_LABELS;
export type SettingsLine = { id: string; at: string; by: string; kind: HistoryKind; name: string; scope: string; did: "added" | "changed" | "removed"; changes: string[] };
type Data = Record<string, unknown>;

const LABELS: Record<string, string> = {
  organisation: "Organisation", timeZone: "Time zone", format: "Date format", delay: "Delay", sender: "Sender", replyTo: "Reply address", queue: "Outbox", quiet: "Days until work counts as stuck", above: "Days until the person above sees it", name: "Name", description: "Description",
  recipient: "Recipient", followUp: "Reminder", subject: "Subject", body: "Message", enabled: "On", baseUrl: "Address", account: "Test account", secretRef: "Where the test secret is kept", owner: "Owner", scopes: "Permissions", disabled: "Switched off",
  liveAccount: "Live account", liveSecretRef: "Where the live secret is kept", events: "Events it reports", fallback: "Without the connection", reconciler: "Who compares the records", checkedOn: "Last check", checkNote: "Result of the check",
  title: "Title", text: "Text", access: "Who may read it", rights: "Rights", source: "Source", reviewBy: "Review by", kind: "Kind", from: "Valid from", until: "Valid until", replaces: "Replaces", released: "Released text", email: "Email", teamId: "Team", presetId: "Role", active: "Active",
  type: "Document type", signers: "Lines to sign", ownerId: "Owner", company: "Company name", identity: "Line under the name", header: "Header", footer: "Footer", pages: "Page numbers", logo: "Logo", url: "Address",
};
/** Counters and copies that change with everything else. */
const QUIET = ["id", "version", "past", "scope"];
const SHORT = 60;
function say(x: unknown): string {
  if (x === null || x === undefined || x === "") return "nothing";
  if (typeof x === "boolean") return x ? "yes" : "no";
  if (Array.isArray(x)) return x.join(", ") || "nothing";
  const text = String(x);
  return /^\d{4}-\d\d-\d\d$/.test(text) ? `${formatDate(text)} ${text.slice(0, 4)}` : text;
}
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");
/** Short values say what they were. Long texts only say that they changed. */
export function changesOf(before: Data, now: Data): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(now)])].filter((k) => !QUIET.includes(k) && !same(before[k], now[k])).map((k) => {
    const label = LABELS[k] ?? k;
    const [a, b] = [before[k], now[k]];
    const plain = (x: unknown) => x === null || x === undefined || typeof x !== "object" || Array.isArray(x);
    return plain(a) && plain(b) && say(a).length <= SHORT && say(b).length <= SHORT ? `${label}: ${say(a)} → ${say(b)}` : `${label} changed`;
  });
}

const dataOf = (e: Entry) => e.record as unknown as Data;
/** The lines for one save in this browser. */
export function linesFor(before: Entry[], now: Entry[], act: { by: string; at: string }): SettingsLine[] {
  const line = (e: Entry, did: SettingsLine["did"], changes: string[]): SettingsLine => ({ id: crypto.randomUUID(), ...act, kind: e.kind, name: nameOf(e), scope: e.scope, did, changes });
  return [
    ...now.flatMap((e) => {
      const old = before.find((b) => b.id === e.id);
      if (old === e) return [];
      const changes = old ? changesOf(dataOf(old), dataOf(e)) : [];
      return old && !changes.length ? [] : [line(e, old ? "changed" : "added", changes)];
    }),
    ...before.filter((b) => !now.some((e) => e.id === b.id)).map((e) => line(e, "removed", [])),
  ];
}

const isSetup = (kind: Kind | SetupKind): kind is SetupKind => SETUP_KINDS.includes(kind as SetupKind);
/** A line of the database, as its server sends it. */
export type SavedSettingsLine = { id: number; at: string; person_id: string | null; scope_id: string; kind: Kind | SetupKind; record_id: string; before: { data: Data } | null; after: { data: Data } | null };
export const toSettingsLines = (all: SavedSettingsLine[]): SettingsLine[] => all.flatMap((l) => {
  const data = l.after?.data ?? l.before?.data;
  if (!data) return [];
  const kind = l.kind;
  const name = isSetup(kind) ? setupName(kind, l.record_id, data) : nameOf(toEntry({ id: entryId(kind, l.record_id), kind, recordId: l.record_id, scope: l.scope_id, version: 1, data, creatorId: "", at: l.at } as SavedRecord));
  const changes = l.before && l.after ? changesOf(l.before.data, l.after.data) : [];
  const did = !l.before ? "added" as const : !l.after ? "removed" as const : "changed" as const;
  return did === "changed" && !changes.length ? [] : [{ id: String(l.id), at: l.at, by: personName(l.person_id), kind: l.kind, name, scope: l.scope_id, did, changes }];
});
export const placeName = (scope: string, scopes: ScopeOption[]) => scopes.find((s) => s.id === scope)?.label ?? "Another event";
