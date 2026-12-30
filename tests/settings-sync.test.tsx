import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FeedbackScreen } from "@/components/feedback/list";
import { KnowledgeView } from "@/components/settings/knowledge-view";
import { SettingsScreen } from "@/components/settings/settings-screen";
import type { Context, Feedback } from "@/data/feedback";
import { addFeedback, getFeedback, pictureOf, markFeedback, removeFeedback, resetFeedback, setFeedback } from "@/data/feedback-store";
import { syncFeedback } from "@/data/feedback-sync";
import { addSuggestion, approveSuggestion, getSuggestions, resetSuggestions } from "@/data/knowledge-review-store";
import { signInAs, type Me } from "@/data/me";
import { DEFAULT_RULES, EMPTY_CONNECTION, releaseRecord, SAMPLE_SETTINGS, type Knowledge } from "@/data/settings";
import { getSettings, resetSettings, saveRecord, setSettings, updateSettings } from "@/data/settings-store";
import { syncSettings } from "@/data/settings-sync";
import { resetSetup } from "@/data/setup-store";
import { isFeedbackInput, type FeedbackInput, type SavedFeedback } from "@/data/shared-feedback";
import { entryId, isRecordInput, settingsEntries, toRecordInput, type RecordInput, type SavedRecord } from "@/data/shared-records";

const ask = vi.hoisted(() => ({ view: "teams" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/settings", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(ask) }));

const LIS = "s2-e03", ANA = "11111111-1111-4111-8111-111111111111", BEN = "22222222-2222-4222-8222-222222222222", AT = "2026-12-30T10:00:00+00:00";
const person = (id: string, role = "full"): Me => ({ id, name: id === ANA ? "Ana" : "Ben", title: "", isAdmin: false, events: [{ id: "company", name: "Company", role }, { id: LIS, name: "Lis Be Freaks", role }], colleagues: [{ id: ANA, name: "Ana" }, { id: BEN, name: "Ben" }] });
const fact = (id: string, more: Partial<Knowledge> = {}): Knowledge => ({ id, scope: "company", access: "staff", rights: "internal", owner: "Ana", source: "Venue", reviewBy: null, title: "Doors", text: "At ten", version: 1, released: { title: "Doors", text: "At ten", version: 1 }, ...more });
/** As much of the browser's own database as the feedback uses. */
const kept = new Map<string, Blob>();
const box = { put: (b: Blob, id: string) => ({ result: kept.set(id, b) }), get: (id: string) => ({ result: kept.get(id) }), delete: (id: string) => ({ result: kept.delete(id) }) };
const fakeDb = { open: () => { const open = { onsuccess: () => {}, result: { close() {}, transaction: () => { const t = { oncomplete: () => {}, objectStore: () => box }; queueMicrotask(() => t.oncomplete()); return t; } } }; queueMicrotask(() => open.onsuccess()); return open; } };
let tooLarge = false;
let db: Map<string, SavedRecord>, puts: RecordInput[], reports: Map<string, SavedFeedback>, refuse: (r: RecordInput) => Response | null, offline: boolean, stops: (() => void)[], who: string;
const noticeNow = () => JSON.parse(sessionStorage.getItem("fon-event-notice-v1") ?? '""') as string;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const stop = () => { stops.forEach((f) => f()); stops = []; };
const begin = (id = ANA, role = "full") => { stop(); who = id; signInAs(person(id, role)); stops = [syncSettings(id), syncFeedback(id)]; };
const here = (id: string) => getSettings().knowledge.find((k) => k.id === id);
const stored = (k: Knowledge, version = 1): SavedRecord => ({ id: entryId("knowledge", k.id), kind: "knowledge", recordId: k.id, scope: k.scope, version, data: { ...k }, creatorId: BEN, at: AT });
const put = (s: SavedRecord) => db.set(s.id, s);

beforeEach(() => {
  vi.useFakeTimers();
  kept.clear(); tooLarge = false; vi.stubGlobal("indexedDB", undefined);
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null }));
  signInAs(null); resetSetup(); resetSettings(); resetSuggestions(); resetFeedback();
  globalThis.fetch = async () => Response.json([]);
  // Another person forgets the versions the last test left in memory.
  syncSettings("nobody")(); syncFeedback("nobody")();
  db = new Map(); reports = new Map(); puts = []; refuse = () => null; offline = false; stops = [];
  globalThis.fetch = async (to, init) => {
    if (offline) throw new Error("offline");
    const url = String(to), body = () => JSON.parse(String(init!.body));
    if (url === "/api/feedback") {
      if (init?.method !== "PUT") return Response.json([...reports.values()]);
      const f = body() as FeedbackInput, old = reports.get(f.id);
      expect(isFeedbackInput(f)).toBe(true);
      if ((old?.version ?? 0) !== f.version) return Response.json({}, { status: 409 });
      reports.set(f.id, { ...f, version: f.version + 1, by: old?.by ?? who, at: AT, picture: false });
      return Response.json({ version: f.version + 1 });
    }
    if (url.startsWith("/api/feedback/picture")) {
      const f = reports.get(url.split("=")[1]);
      if (init?.method !== "PUT") return new Response("from the database");
      if (!f) return Response.json({}, { status: 424 });
      if (tooLarge) return Response.json({}, { status: 413 });
      reports.set(f.id, { ...f, picture: true });
      return Response.json({});
    }
    if (init?.method === "DELETE") { reports.delete(url.split("=")[1]); return Response.json({}); }
    expect(url).toBe("/api/records");
    if (init?.method !== "PUT") return Response.json([...db.values()]);
    const r = body() as RecordInput, id = entryId(r.kind, r.recordId), old = db.get(id);
    puts.push(r);
    expect(isRecordInput(r), JSON.stringify(r)).toBe(true);
    const no = refuse(r);
    if (no) return no;
    if ((old?.version ?? 0) !== r.version) return Response.json({ error: "Somebody else changed this." }, { status: 409 });
    db.set(id, { ...r, id, version: r.version + 1, creatorId: old?.creatorId ?? who, at: old?.at ?? AT });
    return Response.json({ version: r.version + 1 });
  };
});
afterEach(() => { cleanup(); stop(); signInAs(null); vi.useRealTimers(); });

it("accepts everything the forms make, and refuses secrets, foreign links and unknown fields", () => {
  const made = settingsEntries({ ...SAMPLE_SETTINGS, connections: { "company|Gmail": { ...EMPTY_CONNECTION, secretRef: "vault/gmail/live" } }, knowledge: [fact("a", { kind: "", from: null, until: null, replaces: "" }), fact("b", { past: [{ title: "x", text: "y", version: 0 }] })] }).map((e) => toRecordInput(e, 0));
  expect(made.filter((r) => !isRecordInput(JSON.parse(JSON.stringify(r)))).map((r) => r.recordId)).toEqual([]);
  const one = (kind: string) => made.find((r) => r.kind === kind)!, change = (kind: string, data: object, more: object = {}) => ({ ...one(kind), ...more, data: { ...one(kind).data, ...data } });
  const idea = { kind: "suggestion", recordId: "s", scope: "company", version: 0, data: { id: "s", recordId: "", scope: "company", title: "T", was: "", version: 0, text: "x", source: { kind: "chat", label: "Chat", href: "/chat?room=a" }, until: null, reason: "", state: "waiting" } };
  expect(isRecordInput(idea)).toBe(true);
  const bad = [change("connection", { secretRef: "the-key-itself-123" }), change("connection", { baseUrl: "http://x.test" }), change("connection", {}, { recordId: "company|Unknown" }), change("connection", {}, { scope: LIS }), change("defaults", { sender: "nobody" }), change("defaults", {}, { recordId: "other" }),
    change("team", { name: " " }), change("team", { more: 1 }), change("email-rule", { body: "{{password}}" }), change("email-rule", { trigger: "Other" }), change("knowledge", { scope: LIS }), change("knowledge", { access: "everybody" }), change("knowledge", { until: "2027-02-31" }),
    ...["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)"].map((href) => ({ ...idea, data: { ...idea.data, source: { ...idea.data.source, href } } })), { ...idea, data: { ...idea.data, decided: { by: BEN, at: AT } } }, { kind: "toString", recordId: "x", scope: "company", version: 0, data: {} }, null];
  expect(bad.map(isRecordInput)).toEqual(bad.map(() => false));
});

it("sends only what a person changed, never the samples, users, rights or the outbox", async () => {
  const sample = JSON.stringify(SAMPLE_SETTINGS);
  begin(); await tick(2000);
  expect(puts).toEqual([]);
  saveRecord("knowledge", { ...SAMPLE_SETTINGS.knowledge[0], text: "Mine" }); saveRecord("knowledge", fact("demo", { scope: "s2-demo" }));
  updateSettings({ grants: { x: "allow" }, connections: { "s2-demo|Gmail": { ...EMPTY_CONNECTION } } }); saveRecord("users", { ...SAMPLE_SETTINGS.users[1], name: "X" });
  addSuggestion(getSettings().knowledge, { recordId: "k-tone", scope: "company", title: "", text: "Other", source: { kind: "chat", label: "Chat", href: "" } });
  await tick(2000);
  expect([puts, noticeNow()]).toEqual([[], ""]);
  updateSettings({ defaults: { ...getSettings().defaults, delay: 5 } }); saveRecord("rules", { ...DEFAULT_RULES[3], enabled: false }); saveRecord("knowledge", fact("a"));
  await tick(2000);
  expect(puts.map((p) => [p.kind, p.recordId])).toEqual([["defaults", "workspace"], ["email-rule", DEFAULT_RULES[3].id], ["knowledge", "a"]]);
  expect(JSON.stringify(SAMPLE_SETTINGS)).toBe(sample);
});

it("shows what others changed in its usual place, and keeps the sample beside it", async () => {
  put(stored(fact("theirs")));
  const rule = { ...DEFAULT_RULES[2], enabled: false };
  put({ id: entryId("email-rule", rule.id), kind: "email-rule", recordId: rule.id, scope: "company", version: 1, data: rule, creatorId: BEN, at: AT });
  begin(); await tick(1000);
  expect(getSettings().rules.map((r) => r.id)).toEqual(DEFAULT_RULES.map((r) => r.id));
  expect([getSettings().rules[2].enabled, getSettings().knowledge.map((k) => k.id), puts]).toEqual([false, ["k-tone", "k-entry", "theirs"], []]);
  resetSettings(); await tick(1000);
  expect([getSettings().rules[2].enabled, !!here("theirs"), puts]).toEqual([false, true, []]);
});

it("leaves nothing of one person's settings for the next, but keeps what they could not send", async () => {
  put(stored(fact("secret", { access: "admin" })));
  begin(); await tick(1000);
  updateSettings({ defaults: { ...getSettings().defaults, organisation: "Shared" } }); await tick(1000);
  offline = true; saveRecord("knowledge", fact("mine")); await tick(1000);
  offline = false; db.clear(); puts = []; begin(BEN); await tick(1000);
  expect([getSettings().knowledge.map((k) => k.id), getSettings().defaults.organisation, puts]).toEqual([["k-tone", "k-entry"], "Freaks of Nature", []]);
  begin(ANA); await tick(2000);
  expect(puts.map((p) => p.recordId)).toEqual(["mine"]);
});

it("approves a suggestion after its knowledge, and opens it again when the wording was refused", async () => {
  put(stored(fact("a")));
  begin(); await tick(1000);
  const suggest = (text: string) => { expect(addSuggestion(getSettings().knowledge, { recordId: "a", scope: "company", title: "", text, source: { kind: "chat", label: "Chat", href: "" } })).toBe(""); return getSuggestions()[0]; };
  const first = suggest("At nine"); await tick(1000); puts = [];
  expect(approveSuggestion(getSettings().knowledge, first, "At nine", "")).toBe(""); await tick(1000);
  expect(puts.map((p) => [p.kind, p.version])).toEqual([["knowledge", 1], ["suggestion", 1]]);
  expect(getSuggestions()[0].state).toBe("approved");
  const second = suggest("At eight"); await tick(1000);
  put(stored(releaseRecord(fact("a", { text: "At noon", version: 3 })), 3));
  refuse = (r) => (r.kind === "suggestion" ? Response.json({ error: "The approved wording is not in company knowledge, so the suggestion is still open." }, { status: 422 }) : null);
  approveSuggestion(getSettings().knowledge, second, "At eight", ""); await tick(2000);
  expect([here("a")!.text, getSuggestions().find((s) => s.id === second.id)!.state, noticeNow()]).toEqual(["At noon", "waiting", expect.stringMatching(/still open/)]);
});

it("locks the screens for people who may not change them", async () => {
  begin(ANA, "creative");
  setSettings({ ...getSettings(), knowledge: [fact("a", { released: null })] });
  const { container } = render(<SettingsScreen />);
  expect(container.querySelector("fieldset")!.disabled).toBe(true);
  expect(screen.getByText(/Only administrators and people with full access/)).toBeTruthy();
  cleanup();
  render(<KnowledgeView />);
  expect(["New record", "Release Doors", "Edit Doors"].map((name) => screen.queryByRole("button", { name }))).toEqual([null, null, null]);
  expect(screen.getByRole("button", { name: "Suggest a change" })).toBeTruthy();
  cleanup(); signInAs(person(ANA));
  render(<KnowledgeView />);
  expect(screen.getByRole("button", { name: "Release Doors" })).toBeTruthy();
});

const context: Context = { path: "/finance", title: "Finance", episode: "", role: "", person: "", dialog: "", browser: "", screen: "", language: "", zone: "", errors: [], steps: [] };
const report = (id: string, text = "Broken"): Omit<Feedback, "picture"> => ({ id, at: AT, kind: "problem", text, done: false, context });
const ONE = "33333333-3333-4333-8333-333333333333", TWO = "44444444-4444-4444-8444-444444444444";

it("shares feedback written while signed in, and leaves older reports in this browser", async () => {
  await addFeedback(report(ONE, "Before"), null);
  begin(); await tick(1000);
  markFeedback(ONE, true);
  await addFeedback(report(TWO, "After"), null); await tick(1000);
  expect([...reports.values()].map((f) => [f.text, f.by])).toEqual([["After", ANA]]);
  markFeedback(TWO, true); await tick(1000);
  expect(reports.get(TWO)!.done).toBe(true);
  offline = true; await removeFeedback(TWO);
  expect([getFeedback().length, noticeNow()]).toEqual([2, expect.stringMatching(/was not deleted/)]);
  offline = false; await removeFeedback(TWO); await tick(61_000);
  expect([reports.size, getFeedback().map((f) => f.id)]).toEqual([0, [ONE]]);
});

it("lets the writer delete a report, and only those who run the company mark it as done", () => {
  setFeedback([{ ...report(ONE), picture: false, by: ANA }]);
  const buttons = () => { render(<FeedbackScreen />); const found = ["Mark as done", "Delete"].map((name) => !!screen.queryByRole("button", { name })); cleanup(); return found; };
  signInAs(person(ANA, "creative")); const writer = buttons();
  signInAs(person(BEN, "creative")); const other = buttons();
  signInAs(person(BEN)); const runner = buttons();
  expect([writer, other, runner]).toEqual([[false, true], [false, false], [true, true]]);
});

it("sends the picture after the words, also after a time without a network, and then keeps no copy here", async () => {
  vi.stubGlobal("indexedDB", fakeDb);
  begin(); await tick(1000);
  offline = true;
  expect(await addFeedback(report(ONE), new Blob(["x"], { type: "image/jpeg" }))).toBe(true); await tick(1000);
  expect([kept.size, getFeedback()[0], noticeNow()]).toEqual([1, expect.objectContaining({ picture: true, pictureUnsent: true }), expect.stringMatching(/keeps trying/)]);
  offline = false; await tick(61_000);
  expect([reports.get(ONE)!.picture, kept.size, getFeedback()[0].picture, getFeedback()[0].pictureUnsent, noticeNow()]).toEqual([true, 0, true, undefined, ""]);
  expect(await (await pictureOf(getFeedback()[0]))!.text()).toBe("from the database");
  tooLarge = true; await addFeedback(report(TWO), new Blob(["y"])); await tick(2000);
  expect([getFeedback().find((f) => f.id === TWO)!.picture, reports.has(TWO), noticeNow()]).toEqual([false, true, expect.stringMatching(/Your words were/)]);
});
