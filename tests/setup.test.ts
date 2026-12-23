import { describe, expect, it } from "vitest";
import { CATEGORIES, DELIVERABLES, deliverable, forScale } from "@/data/catalogue";
import { evaluate, EXAMPLE_PLAN, instalmentGap, newCost, parseTerms, planCsv, split, withAmount, type Plan } from "@/data/plan";
import { checkEpisode, dueChanges, FUNCTIONS_OF_AN_EVENT, holdersFor, missingDependencies, newEpisode, newTasks, SAMPLE_EPISODES, stillOpen, taskId, type Pick } from "@/data/setup";
import { SAMPLE_WORK } from "@/data/work";

describe("money", () => {
  it("matches the worked example", () => {
    const r = evaluate(EXAMPLE_PLAN);
    expect(r).toMatchObject({ visitors: 700, revenue: 33100, cost: 25500, profit: 7600, breakeven: 524, peakFunding: 10500, closing: 7600, warnings: [] });
    expect(r.income).toMatchObject({ tickets: 26600, bar: 3500 });
    expect(r.cash.map((c) => [c.day, c.balance])).toEqual([[-60, -7000], [-30, -8500], [-7, -10100], [-3, 3900], [0, -10500], [1, -7000], [7, 7600]]);
  });
  it("shows a loss at 500 tickets, and a later breakeven without the bar", () => {
    expect(evaluate({ ...EXAMPLE_PLAN, attendance: 50 }).profit).toBe(-1000);
    const noBar: Plan = { ...EXAMPLE_PLAN, streams: { ...EXAMPLE_PLAN.streams, bar: { ...EXAMPLE_PLAN.streams.bar, holder: "Venue" } } };
    expect(evaluate(noBar)).toMatchObject({ profit: 4100, breakeven: 593 });
  });
  it("needs more funding when the ticket advance comes late, for the same profit", () => {
    const late = { ...EXAMPLE_PLAN, advances: EXAMPLE_PLAN.advances.map((a) => (a.stream === "tickets" ? { ...a, day: 2 } : a)) };
    expect(evaluate(late)).toMatchObject({ peakFunding: 24500, peakDay: 0, closing: 7600, profit: 7600 });
  });
  it("flags a breakeven above capacity, and none at all", () => {
    expect(evaluate({ ...EXAMPLE_PLAN, capacity: 0 })).toMatchObject({ visitors: 0, breakeven: 524 });
    expect(evaluate({ ...EXAMPLE_PLAN, capacity: 500 }).warnings.join()).toContain("more than the capacity");
    expect(evaluate({ ...EXAMPLE_PLAN, fee: 60 }).breakeven).toBeNull();
  });
  it("reads payment terms, and leaves unknown days open", () => {
    expect(parseTerms("50% now, 50% after the event", 10000)).toMatchObject([{ label: "now", amount: 5000, day: null }, { label: "after the event", amount: 5000, day: null }]);
    expect(parseTerms("30% 60 days before and 70% on the day", 99.99)).toMatchObject([{ amount: 30, day: -60 }, { amount: 69.99, day: 0 }]);
    expect(parseTerms("half now", 100)).toBeNull();
    expect(parseTerms("50% now, 40% later", 100)).toBeNull();
  });
  it("keeps instalments equal to the total after a price change", () => {
    const cost = { ...newCost("x"), amount: 10000, instalments: parseTerms("50% now, 50% after the event", 10000)! };
    const next = withAmount(cost, 3333.33);
    expect(instalmentGap(next)).toBe(0);
    expect(next.instalments.map((i) => i.amount)).toEqual([1666.67, 1666.66]);
    const uneven = { ...cost, instalments: parseTerms("30% now, 70% later", 10000)! };
    const retyped = [0, 2, 20, 200].reduce(withAmount, uneven);
    expect(retyped.instalments.map((i) => i.amount)).toEqual([60, 140]);
    expect(split(10, [1, 1, 1])).toEqual([3.33, 3.33, 3.34]);
  });
  it("does not count a foreign cost without a rate, and says so", () => {
    const plan = { ...EXAMPLE_PLAN, costs: [{ ...newCost("x"), name: "Lights", amount: 100, currency: "GBP", instalments: [{ label: "All", amount: 100, day: 0 }] }] };
    expect(evaluate(plan)).toMatchObject({ cost: 0 });
    expect(evaluate(plan).warnings.join()).toContain("no exchange rate");
  });
  it("exports the same figures, and no live formulas", () => {
    const csv = planCsv({ ...EXAMPLE_PLAN, name: "=1+1" });
    expect(csv).toContain('"Profit",7600');
    expect(csv).toContain(`"'=1+1"`);
  });
});

describe("catalogue", () => {
  it("has 29 categories and 130 items with their own ids", () => {
    expect([CATEGORIES.length, DELIVERABLES.length, new Set(DELIVERABLES.map((d) => d.id)).size]).toEqual([29, 130, 130]);
  });
  it("only names functions and items that exist, never in a circle", () => {
    for (const c of CATEGORIES) expect(FUNCTIONS_OF_AN_EVENT).toContain(c.fn);
    const visit = (id: string, path: string[]) => {
      expect(path).not.toContain(id);
      expect(deliverable(id), id).toBeTruthy();
      deliverable(id)!.after.forEach((next) => visit(next, [...path, id]));
    };
    DELIVERABLES.forEach((d) => visit(d.id, []));
  });
  it("never asks for work before the work it waits for", () => {
    for (const d of DELIVERABLES) for (const id of d.after) expect(deliverable(id)!.day, `${id} before ${d.id}`).toBeLessThanOrEqual(d.day);
  });
  it("offers more work for a bigger event, with nothing missing", () => {
    expect(forScale(3)).toHaveLength(130);
    expect(forScale(1).length).toBeLessThan(forScale(2).length);
    for (const scale of [1, 2]) {
      const picks = forScale(scale).map((id): Pick => ({ id, ownerId: null, department: "Creative" }));
      expect(missingDependencies([], SAMPLE_EPISODES[1], picks)).toEqual([]);
    }
  });
});

describe("episodes", () => {
  const [club, lisbon] = SAMPLE_EPISODES;
  it("starts blank and lists what is open", () => {
    const e = newEpisode("x");
    expect(e.scope).toEqual([]);
    expect(stillOpen(e)).toContain("Date");
    expect(checkEpisode(e, SAMPLE_EPISODES)).toBe("Enter a working name.");
    expect(checkEpisode({ ...e, name: "New", code: "S2/E03" }, SAMPLE_EPISODES)).toMatch(/already belongs/);
    expect(checkEpisode({ ...e, name: "New", code: "S2/E04" }, SAMPLE_EPISODES)).toBe("");
  });
  it("gives production to the venue when the deal says so", () => {
    expect(holdersFor("venue")).toMatchObject({ "Security & crowd operations": "Venue", "Brand & creative": "FoN" });
    expect(holdersFor("manual")).toEqual({});
  });

  const picks: Pick[] = [
    { id: "utms-conversion-events-and-attribution", ownerId: "marketing-lead", department: "Marketing" },
    { id: "permits-licences-and-insurance-schedule", ownerId: null, department: "Production" },
  ];
  const dated = { ...lisbon, date: "2027-06-19" };
  it("creates each task once, and keeps what people changed", () => {
    const first = newTasks(SAMPLE_WORK, dated, picks);
    expect(first.filter((i) => i.type === "task")).toHaveLength(2);
    expect(first.find((i) => i.id === taskId(dated.id, picks[1].id))).toMatchObject({ due: "2027-04-20", ownerId: null, department: "Production" });
    const changed = [...SAMPLE_WORK, ...first].map((i) => (i.id === taskId(dated.id, picks[0].id) ? { ...i, ownerId: "digital-team" } : i));
    expect(newTasks(changed, dated, picks)).toEqual([]);
    expect(newTasks(changed, { ...club, date: null }, picks).filter((i) => i.type === "task")).toHaveLength(2);
  });
  it("moves only the deadlines nobody touched", () => {
    const work = newTasks([], dated, picks).map((i) => (i.id === taskId(dated.id, picks[0].id) ? { ...i, due: "2027-05-01" } : i));
    const moved = dueChanges(work, { ...dated, date: "2027-06-26" });
    expect(moved.map((c) => [c.item.template!.id, c.to])).toEqual([[picks[1].id, "2027-04-27"]]);
  });
  it("names the work a choice is waiting for", () => {
    expect(missingDependencies([], dated, picks)).toEqual([{ task: "UTMs, conversion events and attribution", needs: "Festival website and information pages" }]);
  });
});
