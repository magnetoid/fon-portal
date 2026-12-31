/**
 * Who does what at an event, line by line, for FoN and every partner. The worksheet stays open for changes.
 * An annex is a frozen copy for one partner. It never changes, and says nothing about the other partners.
 */
import type { Act, Case } from "./cases";
import type { Commercial } from "./commercial";
import { isSignedIn } from "./me";
import { safeLink, type Scope } from "./work";

export type Role = "R" | "C" | "I";
export const ROLE_WORDS: Record<Role, string> = { R: "Does it", C: "Is asked first", I: "Is told" };
/** FoN is always the first column. A partner without a name keeps the column until somebody is chosen. */
export type Party = { id: string; name: string; caseId: string };
export const FON = "fon";
export type Row = {
  id: string; group: string; work: string; details: string; roles: Record<string, Role>;
  /** Needed when two do the same work. Everybody in the line reads it. */ decides: string;
  /** Goes into the annex. */ note: string;
  /** These three stay with staff. */ remark: string; ownerId: string; link: string;
};
/** `other` means that an organisation outside this annex does the work or helps with it. It is not named. */
export type AnnexRow = { id: string; group: string; work: string; details: string; fon: Role | ""; theirs: Role; other: boolean; decides: string; note: string };
export type Annex = { n: number; partyId: string; caseId: string; name: string; rows: AnnexRow[] } & Act;
export type Sheet = { /** Only when it is shared. */ id?: string; scope: Scope; parties: Party[]; rows: Row[]; annexes: Annex[] };
type R = Commercial | string;

export const WORK_LIST: { group: string; common: boolean; items: string[] }[] = [
  { group: "Stage", common: true, items: ["Stage platform", "Stage build and removal", "Sound, light and video", "Rigging", "Backline", "Stage crew", "Freight for the stage", "Show radio and calls", "Stage management", "Power and fuel for the stage", "Special effects"] },
  { group: "Extras for artists", common: false, items: ["Extra sound, light and video", "Risers and extra staging", "Extra effects", "Other requests"] },
  { group: "Site", common: true, items: ["Generators and climate", "Deliveries", "Fuel", "Toilets", "Dressing rooms", "Production offices", "Water and waste water", "Tents", "Fencing", "Cleaning and waste", "Site lighting", "Machines and lifts", "Site crew", "Vehicles on site", "Fire extinguishers", "Consumables", "Ground works", "Local transport"] },
  { group: "Operations", common: true, items: ["Traffic and parking", "Road signs and closures", "Signs for visitors", "Security management", "Local security", "Ushers and hosts", "Entry and scanning", "Ticket help desk", "Health and safety team", "Cameras", "Medical team and ambulance", "Radios", "Internet and network", "Food and water safety", "Electrical safety", "Structural checks"] },
  { group: "Project management", common: true, items: ["Site team", "Planning and event team", "Support for vendors and staff"] },
  { group: "Hospitality", common: true, items: ["Food for staff and crew", "VIP area and furniture", "VIP food and hosts", "Food and drink traders", "Bar and food equipment", "Bar and food management"] },
  { group: "Travel of the teams", common: true, items: ["Travel of the partner team", "Rooms for the partner team", "Local transport of the partner team", "Travel, rooms and transport of FoN", "Visas for the teams"] },
  { group: "Design and content", common: true, items: ["Film and photo", "Artwork for signs and branding", "Brand rules", "Event content", "Artist content"] },
  { group: "Insurance and permits", common: true, items: ["Event insurance", "Artist insurance", "Event licence", "Police support", "City permits and support"] },
  { group: "Artist services", common: false, items: ["Booking and contracts", "Artist liaison", "Flights", "Rooms", "Extra hotel costs", "Ground transport", "Visas", "Daily allowance", "Food at the hotel", "Food on site", "Dressing room requests", "Personal security", "Welcome at the airport"] },
  { group: "Ticketing", common: true, items: ["Capacity", "Prices and ticket types", "Terms and age limit", "Doors and event times", "First day of sale", "Ticket shop", "Scanners and scanning staff", "Internet for scanners", "Wristbands", "Shared ticket reports"] },
  { group: "Other", common: false, items: ["Event control", "Contracts with food traders", "Marketing", "Running order", "Final report"] },
];

export const emptySheet = (scope: Scope): Sheet => ({ ...(isSignedIn() ? { id: `s-${scope}` } : {}), scope, parties: [{ id: FON, name: "FoN", caseId: "" }, { id: "p1", name: "", caseId: "" }], rows: [], annexes: [] });
/** A new event starts with FoN and one partner without a name. */
export const sheetOf = (s: Commercial, scope: Scope): Sheet => s.sheets?.find((x) => x.scope === scope) ?? emptySheet(scope);
const put = (s: Commercial, x: Sheet): Commercial => ({ ...s, sheets: [...(s.sheets ?? []).filter((y) => y.scope !== x.scope), x] });
const nextId = (letter: string, ids: string[]) => `${letter}${Math.max(0, ...ids.map((x) => Number(x.slice(1)) || 0)) + 1}`;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const partyName = (p: Party) => p.name || "Partner, not named";
/** In the order of the list above, then the groups somebody added. */
export const groupsOf = (rows: { group: string }[]) => {
  const known = WORK_LIST.map((g) => g.group);
  const place = (g: string) => (known.includes(g) ? known.indexOf(g) : known.length);
  return [...new Set(rows.map((r) => r.group))].toSorted((a, b) => place(a) - place(b));
};

/* ---------- Lines ---------- */

/** Adds lines without anybody in them. What is already here is not added twice. */
export function addRows(s: Commercial, scope: Scope, input: { group: string; work: string }[]): R {
  const x = sheetOf(s, scope);
  let rows = x.rows;
  for (const { group, work } of input) {
    if (!work.trim() || !group.trim()) return "Enter the work and choose its group.";
    if (rows.some((r) => same(r.group, group) && same(r.work, work))) continue;
    rows = [...rows, { id: nextId("w", [...rows.map((r) => r.id), ...x.annexes.flatMap((a) => a.rows.map((r) => r.id))]), group: group.trim(), work: work.trim(), details: "", roles: {}, decides: "", note: "", remark: "", ownerId: "", link: "" }];
  }
  return rows === x.rows ? (input.length ? "This is already in the worksheet." : "Choose at least one line.") : put(s, { ...x, rows });
}
export type RowInput = Pick<Row, "group" | "work" | "details" | "decides" | "note" | "remark" | "ownerId" | "link">;
export function editRow(s: Commercial, scope: Scope, id: string, input: RowInput): R {
  const x = sheetOf(s, scope);
  if (!input.work.trim() || !input.group.trim()) return "Enter the work and choose its group.";
  if (x.rows.some((r) => r.id !== id && same(r.group, input.group) && same(r.work, input.work))) return "This is already in the worksheet.";
  const link = input.link.trim() ? safeLink(input.link) : "";
  if (link === null) return "Paste a full link that starts with https://.";
  return put(s, { ...x, rows: x.rows.map((r) => (r.id === id ? { ...r, ...input, group: input.group.trim(), work: input.work.trim(), details: input.details.trim(), decides: input.decides.trim(), note: input.note.trim(), remark: input.remark.trim(), link } : r)) });
}
export function setRole(s: Commercial, scope: Scope, id: string, partyId: string, role: Role | ""): Commercial {
  const x = sheetOf(s, scope);
  return put(s, { ...x, rows: x.rows.map((r) => { if (r.id !== id) return r; const { [partyId]: _, ...rest } = r.roles; return { ...r, roles: role ? { ...rest, [partyId]: role } : rest }; }) });
}
export function removeRow(s: Commercial, scope: Scope, id: string): Commercial {
  const x = sheetOf(s, scope);
  return put(s, { ...x, rows: x.rows.filter((r) => r.id !== id) });
}
/** What is not settled in one line. */
export function rowProblem(r: Row, parties: Party[]): string {
  const doing = parties.filter((p) => r.roles[p.id] === "R");
  if (!doing.length) return "Nobody does this yet";
  return doing.length > 1 && !r.decides ? `${doing.length} do this. Write who decides` : "";
}

/* ---------- Partners ---------- */

/** The case ties a column to one partner, so the annex reaches them and nobody else. */
export function saveParty(s: Commercial, cases: Case[], scope: Scope, input: Party): R {
  const x = sheetOf(s, scope);
  if (input.id === FON) return "FoN is always here.";
  const c = cases.find((y) => y.id === input.caseId);
  if (input.caseId && (!c || c.scope !== scope || !["partner", "local-hero"].includes(c.typeId))) return "Choose a partner of this event.";
  const name = input.name.trim() || c?.party || "";
  if (!name && input.id === "") return "Choose a partner, or enter a name.";
  if (x.parties.some((p) => p.id !== input.id && ((!!input.caseId && p.caseId === input.caseId) || (!!name && same(p.name, name))))) return `${name} already has a column.`;
  if (input.id && x.annexes.some((a) => a.partyId === input.id && a.caseId !== input.caseId)) return "This column already has an annex. Add a new column for another partner.";
  const next = { id: input.id || nextId("p", [...x.parties.map((p) => p.id), ...x.annexes.map((a) => a.partyId)]), name, caseId: input.caseId };
  return put(s, { ...x, parties: input.id ? x.parties.map((p) => (p.id === input.id ? next : p)) : [...x.parties, next] });
}
/** Frozen annexes stay, because they were agreed. */
export function removeParty(s: Commercial, scope: Scope, id: string): R {
  const x = sheetOf(s, scope);
  if (id === FON) return "FoN is always here.";
  return put(s, { ...x, parties: x.parties.filter((p) => p.id !== id), rows: x.rows.map((r) => { const { [id]: _, ...roles } = r.roles; return { ...r, roles }; }) });
}

/* ---------- Annexes ---------- */

/** Only the lines this partner is part of. Other partners, staff notes, owners and links are left out. */
export function annexRows(x: Sheet, partyId: string): AnnexRow[] {
  const mine = x.rows.filter((r) => r.roles[partyId]);
  return groupsOf(mine).flatMap((g) => mine.filter((r) => r.group === g)).map((r) => ({
    id: r.id, group: r.group, work: r.work, details: r.details, fon: r.roles[FON] ?? "", theirs: r.roles[partyId], other: x.parties.some((p) => p.id !== FON && p.id !== partyId && !!r.roles[p.id] && r.roles[p.id] !== "I"), decides: r.decides, note: r.note,
  }));
}
export const annexesOf = (x: Sheet, partyId: string) => x.annexes.filter((a) => a.partyId === partyId);
/** For the partner page and the portal. */
export const annexFor = (s: Commercial, caseId: string) => s.sheets?.flatMap((x) => x.annexes).filter((a) => a.caseId === caseId).at(-1);
/** The names of other partners must not slip into what this partner reads. */
function namesOthers(x: Sheet, partyId: string, rows: AnnexRow[]): string {
  const own = x.parties.find((p) => p.id === partyId)?.name.toLowerCase() ?? "";
  const said = (t: string) => (own ? t.toLowerCase().replaceAll(own, "") : t.toLowerCase());
  for (const p of x.parties) {
    if (p.id === FON || p.id === partyId || !p.name) continue;
    const r = rows.find((y) => [y.work, y.details, y.decides, y.note].some((t) => said(t).includes(p.name.toLowerCase())));
    if (r) return `“${r.work}” names ${p.name}, and this partner would read it. Write it without the name, or move it to the staff note.`;
  }
  return "";
}
export function annexProblems(x: Sheet, partyId: string): string[] {
  const p = x.parties.find((y) => y.id === partyId)!;
  const rows = annexRows(x, partyId);
  const open = x.rows.filter((r) => r.roles[partyId]).flatMap((r) => { const why = rowProblem(r, x.parties); return why ? [`${r.work}: ${why}.`] : []; });
  return [...(p.name && p.caseId ? [] : ["Choose the partner and their case."]), ...(rows.length ? [] : ["They have no work in the worksheet."]), ...open, ...[namesOthers(x, partyId, rows)].filter(Boolean)];
}
/** What is different from the annex they have. */
export function annexChanges(a: AnnexRow[], b: AnnexRow[]): string[] {
  const text = (r: AnnexRow) => JSON.stringify([r.group, r.work, r.details, r.fon, r.theirs, r.other, r.decides, r.note]);
  return [
    ...b.filter((r) => !a.some((y) => y.id === r.id)).map((r) => `Added: ${r.work}`), ...a.filter((r) => !b.some((y) => y.id === r.id)).map((r) => `Removed: ${r.work}`),
    ...b.flatMap((r) => { const old = a.find((y) => y.id === r.id); return !old || text(old) === text(r) ? [] : [old.theirs !== r.theirs ? `${r.work}: ${old.theirs} is now ${r.theirs}` : `Changed: ${r.work}`]; }),
  ];
}
/** `seen` is the number of annexes and `rows` the lines on the screen, so nobody freezes what they have not read. */
export function freezeAnnex(s: Commercial, scope: Scope, partyId: string, seen: number, rows: AnnexRow[], act: Act): R {
  const x = sheetOf(s, scope);
  const p = x.parties.find((y) => y.id === partyId);
  if (!p || p.id === FON) return "Choose a partner.";
  const before = annexesOf(x, partyId);
  const now = annexRows(x, partyId);
  if (before.length !== seen || JSON.stringify(rows) !== JSON.stringify(now)) return "The worksheet has changed. Close this and read it again.";
  const [problem] = annexProblems(x, partyId);
  if (problem) return problem;
  const last = before.at(-1);
  if (last && last.name === p.name && !annexChanges(last.rows, now).length) return `Nothing changed since annex ${last.n}.`;
  return put(s, { ...x, annexes: [...x.annexes, { n: seen + 1, partyId, caseId: p.caseId, name: p.name, rows: now, ...act }] });
}
