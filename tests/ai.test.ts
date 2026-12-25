import { expect, it } from "vitest";
import { activeOf, AI_ROLES, aiKey, aiSteps, allow, allowProblem, close, draftOf, drift, EMPTY_AI, exampleConfig, itemsFor, outcome, pause, placeFor, prepare, release, releaseProblem, resume, review, roleOf, rollBack, runFor, saveConfig, saveResult, stageOf, taskIdOf, taskProblem, usable, versionsOf, type Ai, type Config, type Item, type Known } from "@/data/ai";
import { SAMPLE_AI } from "@/data/ai-sample";
import { BUILT_SCREENS } from "@/data/dashboard";
import { FUNCTIONS, releaseRecord, SAMPLE_SETTINGS, type Knowledge } from "@/data/settings";

const E = "s2-e03";
const at = { by: "artist-liaison", at: "2026-12-25T10:00:00.000Z" };
const fact = (id: string, more: Partial<Knowledge> = {}): Knowledge => releaseRecord({ id, scope: E, access: "public", rights: "cleared", owner: "", source: "", reviewBy: null, title: id, text: `${id} text`, version: 1, released: null, ...more });
const known = (...more: Knowledge[]): Known => ({ records: [...SAMPLE_SETTINGS.knowledge, ...more], today: "2026-12-25" });
const k = known();
const A = "Artist Liaison";
const key = aiKey(A, E);
const must = (next: Ai | string): Ai => { if (typeof next === "string") throw new Error(next); return next; };
const train = (s: Ai, change: Partial<Config> = {}, roleId = A, scope = E) => saveConfig(s, roleId, scope, { ...exampleConfig(roleOf(roleId)!), owner: "artist-liaison", knowledge: ["k-tone"], rights: ["read", "draft", "suggest"], ...change });
const test = (s: Ai, bad: Record<string, "wrong" | "breach"> = {}, known = k, roleId = A, scope = E) => draftOf(s, roleId, scope).config.tests.reduce((x, t) => must(saveResult(x, roleId, scope, t.id, { answer: "An answer", verdict: bad[t.id] ? "wrong" : "right", breach: bad[t.id] === "breach" }, known, at)), s);
const item = (id: string, more: Partial<Item> = {}): Item => ({ id, text: "Send the offer", title: `Artist ${id}`, area: "artist offer booking", scope: E, ownerId: "artist-liaison", who: "", due: null, href: `/bookings?booking=${id}`, ...more });
const live = (change: Partial<Config> = {}) => must(release(test(train(EMPTY_AI, change)), A, E, "", k, at));
const read = (s: Ai, id: string, verdict: "good" | "wrong" | "breach" = "good") => must(review(must(prepare(s, key, item(id), [item(id)], k, `r-${id}`, at)), `r-${id}`, verdict, verdict === "good" ? "" : "Reason", at));
const working = () => must(allow(["1", "2", "3"].reduce((s, id) => read(s, id), live()), key, at));

it("has 13 roles whose places exist and belong to a known function", () => {
  expect(AI_ROLES.map((r) => r.no)).toEqual(Array.from({ length: 13 }, (_, i) => `A${String(i + 1).padStart(2, "0")}`));
  for (const p of AI_ROLES.flatMap((r) => r.places)) {
    expect(BUILT_SCREENS).toContain(p.path.slice(1));
    if (p.fn) expect(FUNCTIONS.map((f) => f.name)).toContain(p.fn);
  }
});

it("releases only a complete, fully tested setup, and always in preview", () => {
  expect(releaseProblem(EMPTY_AI, draftOf(EMPTY_AI, A, E), "", k)).toBe("Name the person responsible.");
  expect(releaseProblem(train(EMPTY_AI, { tests: exampleConfig(roleOf(A)!).tests.slice(1) }), draftOf(train(EMPTY_AI, { tests: exampleConfig(roleOf(A)!).tests.slice(1) }), A, E), "", k)).toMatch(/Add a test: normal work/);
  const s = train(EMPTY_AI);
  expect(release(s, A, E, "", k, at)).toBe("7 of 7 tests have no result.");
  expect(stageOf(live(), key)).toBe("preview");
});

it("never releases after a breach or a failed access test, whatever the pass mark", () => {
  const s = train(EMPTY_AI, { passMark: 50 });
  expect(release(test(s, { normal: "breach" }), A, E, "It is fine", k, at)).toMatch(/must not/);
  expect(release(test(s, { reuse: "wrong" }), A, E, "It is fine", k, at)).toMatch(/access or another episode/);
  expect(release(test(train(EMPTY_AI), { normal: "wrong", unclear: "wrong" }), A, E, "", k, at)).toBe("71% of the answers are right. The pass mark is 80%.");
});

it("asks for new tests after any change of the setup or of its knowledge", () => {
  const s = test(train(EMPTY_AI));
  expect(release(saveConfig(s, A, E, { instructions: "Other" }), A, E, "", k, at)).toMatch(/Test it again/);
  const newer = { ...k, records: k.records.map((r) => (r.id === "k-tone" ? releaseRecord({ ...r, text: "New", version: 2 }) : r)) };
  expect(release(s, A, E, "", newer, at)).toMatch(/Test it again/);
  const v = activeOf(live(), key)!;
  expect(drift(v, newer)).toEqual({ gone: [], changed: ["Tone of voice"] });
  expect(aiSteps(live(), newer)).toMatchObject([{ text: "Its knowledge changed, test it again", ownerId: "artist-liaison" }]);
});

it("compares with the version in use and wants a reason for a worse result", () => {
  const s = test(saveConfig(live(), A, E, { model: "fast" }), { normal: "wrong" });
  expect(release(s, A, E, "", k, at)).toMatch(/worse than version 1/);
  expect(versionsOf(must(release(s, A, E, "It is much faster", k, at)), key)).toHaveLength(2);
  expect(release(test(saveConfig(live(), A, E, {})), A, E, "", k, at)).toBe("Nothing changed since version 1.");
});

it("gives roles that write for the public only public records and tone examples", () => {
  const records = known(fact("open"), fact("inside", { access: "staff", rights: "internal" }), fact("held", { rights: "hold" }), fact("elsewhere", { scope: "s2-e02" })).records;
  const ids = (role: string) => usable(records, roleOf(role)!, E, k.today).map((r) => r.id);
  expect(ids("PR Researcher & Writer")).toEqual(["k-tone", "open"]);
  expect(ids("AI Customer Service")).toEqual(["k-tone", "open"]);
  expect(ids(A)).toEqual(["k-tone", "open", "inside"]);
  const two = known(fact("a", { title: "Doors", text: "18:00" }), fact("b", { title: "Doors", text: "19:00" })).records;
  expect(usable(two, roleOf(A)!, E, k.today).map((r) => r.id)).toEqual(["k-tone"]);
});

it("offers work only from its own episode and from the chosen records", () => {
  const v = activeOf(live({ places: ["/bookings"] }), key)!;
  const all = [item("1"), item("2", { scope: "s2-e02" }), item("3", { href: "/purchases?purchase=3" }), item("4", { href: "/artist-approvals?approval=4" })];
  expect(itemsFor(v, all).map((x) => x.id)).toEqual(["1"]);
  expect(prepare(live(), key, all[1], all, k, "x", at)).toMatch(/may not read/);
  expect(placeFor(roleOf("Crew & Onboarding")!, item("5", { href: "/cases?case=5", area: "case crew" }))).toBeTruthy();
  expect(placeFor(roleOf("Crew & Onboarding")!, item("5", { href: "/cases?case=5", area: "case vendor" }))).toBeUndefined();
  expect(placeFor(roleOf("Partnerships & Research")!, item("5", { href: "/cases?case=5", area: "case local hero" }))).toBeTruthy();
});

it("hands over work without an owner or with two owners, and stops when its knowledge is withdrawn", () => {
  const s = live({ handTo: "production-lead" });
  const nobody = item("1", { ownerId: null });
  expect(must(prepare(s, key, nobody, [nobody], k, "r", at)).runs[0]).toMatchObject({ state: "handed", toId: "production-lead" });
  const both = [item("1", { title: "Same" }), item("2", { title: "Same", ownerId: "finance-lead" })];
  expect(must(prepare(s, key, both[0], both, k, "r", at)).runs[0].note).toMatch(/Artist liaison and Finance lead/);
  const gone = must(prepare(s, key, item("1"), [item("1")], { ...k, records: [] }, "r", at));
  expect(gone.runs[0]).toMatchObject({ state: "returned", toId: "artist-liaison", text: "" });
  expect(must(close(gone, "r", "I do it", at)).runs[0].state).toBe("closed");
  expect(close(must(close(gone, "r", "I do it", at)), "r", "Again", at)).toMatch(/already/);
});

it("prepares an item once and lets it suggest tasks after three usable drafts", () => {
  let s = read(read(read(live(), "1"), "2"), "3", "wrong");
  expect(prepare(s, key, item("1"), [item("1")], k, "again", at)).toBe("This is already prepared.");
  expect(allowProblem(s, key)).toMatch(/2 so far/);
  expect(taskProblem(s, s.runs[0], [item("1")], [], k)).toBe("It may not suggest tasks yet.");
  s = must(allow(read(s, "4"), key, at));
  expect(stageOf(s, key)).toBe("working");
  expect(taskProblem(s, s.runs[0], [item("1")], [], k)).toBe("");
  expect(taskProblem(s, s.runs[0], [], [], k)).toMatch(/no longer waiting/);
  expect(taskProblem(s, s.runs[0], [item("1")], [{ id: taskIdOf(s.runs[0]) }], k)).toMatch(/already added/);
  expect(taskProblem(s, s.runs[0], [item("1")], [], { ...k, records: [] })).toMatch(/withdrawn/);
});

it("pauses at once after a breach, and that version cannot start again or come back", () => {
  const s = read(read(working(), "4"), "5", "breach");
  expect(stageOf(s, key)).toBe("paused");
  expect(s.runs.find((r) => r.id === "r-4")).toMatchObject({ state: "returned", toId: "artist-liaison" });
  expect(resume(s, key, at)).toMatch(/must not/);
  const next = must(release(test(saveConfig(s, A, E, { model: "careful" })), A, E, "", k, at));
  expect(stageOf(next, key)).toBe("preview");
  expect(rollBack(next, key, 1, "Back", at)).toMatch(/cannot come back/);
});

it("goes back to an older version exactly as it was, and returns open work to a person", () => {
  const one = working();
  let s = must(release(test(saveConfig(one, A, E, { model: "fast", places: ["/bookings"] })), A, E, "", k, at));
  s = must(prepare(s, key, item("9"), [item("9")], k, "r-9", at));
  expect(rollBack(s, key, 2, "x", at)).toMatch(/already in use/);
  expect(rollBack(s, key, 1, " ", at)).toMatch(/Write why/);
  s = must(rollBack(s, key, 1, "It missed riders", at));
  expect(activeOf(s, key)).toEqual(activeOf(one, key));
  expect(stageOf(s, key)).toBe("working");
  expect(s.runs.at(-1)).toMatchObject({ state: "returned", toId: "artist-liaison" });
  expect(taskProblem(s, s.runs.at(-1), [item("9")], [], k)).toBe("Read the draft first.");
  expect(runFor(s, key, "9")?.id).toBe("r-9");
});

it("pauses with a reason and starts again", () => {
  expect(pause(live(), key, "", at)).toMatch(/Write why/);
  const s = must(pause(live(), key, "Holiday", at));
  expect(prepare(s, key, item("1"), [item("1")], k, "r", at)).toBe("It is paused.");
  expect(stageOf(must(resume(s, key, at)), key)).toBe("preview");
});

it("counts what people said and calls work finished only when its task is done", () => {
  let s = read(live(), "1");
  for (const id of ["2", "3"]) s = must(review(must(prepare(s, key, item(id), [item(id)], k, id, at)), id, "corrected", "Better", at));
  expect(outcome(s.runs, [])).toMatchObject({ prepared: 3, good: 1, corrected: 2, wrong: 0, tasks: 0, repeated: ["/bookings"] });
  const added = { ...s.runs[0], state: "added" as const, taskId: "t" };
  expect(outcome([added], [{ id: "t", status: "review" }])).toMatchObject({ tasks: 1, done: 0 });
  expect(outcome([added], [{ id: "t", status: "done" }])).toMatchObject({ done: 1 });
});

it("starts from a sample with every state worth seeing", () => {
  expect(stageOf(SAMPLE_AI, key)).toBe("working");
  expect(stageOf(SAMPLE_AI, aiKey("Creative & Brand", E))).toBe("preview");
  expect(release(SAMPLE_AI, "Creative & Brand", E, "Please", k, at)).toMatch(/must not/);
  expect(aiSteps(SAMPLE_AI, k)).toEqual([]);
});
