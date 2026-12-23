/** The money behind an episode or an idea. Amounts are in EUR unless a cost says otherwise. Days count from the event: -30 is 30 days before. */

export const HOLDERS = ["FoN", "Local Hero", "Venue", "Shared", "Out of scope"] as const;
export type Holder = (typeof HOLDERS)[number] | "";

export const STREAMS = [
  { id: "tickets", label: "Tickets", unit: "Price per ticket", perHead: true },
  { id: "bar", label: "Bar and food", unit: "Per visitor", perHead: true },
  { id: "merchandise", label: "Merchandise", unit: "Per visitor", perHead: true },
  { id: "sponsorship", label: "Sponsorship", unit: "Fixed amount", perHead: false },
  { id: "media", label: "Media and recording", unit: "Fixed amount", perHead: false },
] as const;
export type StreamId = (typeof STREAMS)[number]["id"];
/** `share` is FoN's part in percent. Blank means everything when FoN holds the right, and nothing otherwise. */
export type Stream = { holder: Holder; value: number; share: number | null; payDay: number | null };
export type Advance = { id: string; stream: StreamId; amount: number; day: number | null };
/** `weight` remembers the agreed proportion while a price is being retyped. Editing a payment by hand clears it. */
export type Instalment = { label: string; amount: number; day: number | null; weight?: number };
export const CURRENCIES = ["EUR", "GBP", "USD"] as const;
export type Cost = { id: string; name: string; amount: number; currency: string; rate: number | null; terms: string; instalments: Instalment[] };
export type Plan = {
  id: string; name: string; capacity: number; attendance: number; fee: number; opening: number;
  streams: Record<StreamId, Stream>; advances: Advance[]; costs: Cost[];
};

const cents = (n: number) => Math.round(n * 100) / 100;
const sum = (list: number[]) => cents(list.reduce((a, b) => a + b, 0));

/** Splits a total by weight. The last part takes the odd cent, so the parts always add up. */
export function split(total: number, weights: number[]): number[] {
  const all = weights.reduce((a, b) => a + b, 0);
  const parts = weights.map((w) => cents(total * (all ? w / all : 1 / weights.length)));
  parts[parts.length - 1] = cents(total - sum(parts.slice(0, -1)));
  return parts;
}

/** Reads terms such as "50% now, 50% after the event". Null when the percentages are missing or are not 100 together. */
export function parseTerms(terms: string, amount: number): Instalment[] | null {
  const found = [...terms.matchAll(/(\d+(?:\.\d+)?)\s*%\s*([^%,;]*?)(?=\s*(?:[,;]|\band\b|\d+(?:\.\d+)?\s*%|$))/gi)];
  if (!found.length || Math.abs(found.reduce((t, m) => t + Number(m[1]), 0) - 100) > 0.001) return null;
  const amounts = split(amount, found.map((m) => Number(m[1])));
  return found.map((m, i) => ({ label: m[2].trim() || `Part ${i + 1}`, amount: amounts[i], day: dayIn(m[2]), weight: Number(m[1]) }));
}
/** Only a day the words really state. "After the event" stays open. */
function dayIn(text: string): number | null {
  const m = /(\d+)\s*days?\s*(before|after)/i.exec(text);
  if (m) return m[2].toLowerCase() === "before" ? -Number(m[1]) : Number(m[1]);
  return /on the (event |show )?day/i.test(text) ? 0 : null;
}

/** A new price keeps the same proportions. */
export function withAmount(cost: Cost, amount: number): Cost {
  const weights = cost.instalments.map((i) => i.weight ?? i.amount);
  const parts = split(amount, weights);
  return { ...cost, amount, instalments: cost.instalments.map((i, n) => ({ ...i, amount: parts[n], weight: weights[n] })) };
}
export const instalmentGap = (cost: Cost) => cents(cost.amount - sum(cost.instalments.map((i) => i.amount)));
export const newCost = (id: string): Cost => ({ id, name: "", amount: 0, currency: "EUR", rate: null, terms: "", instalments: [{ label: "Full amount", amount: 0, day: null }] });

export const shareOf = (s: Stream) => (s.share ?? (s.holder === "FoN" ? 100 : 0)) / 100;
const costInEur = (c: Cost) => cents(c.amount * (c.currency === "EUR" ? 1 : (c.rate ?? 0)));

export function evaluate(plan: Plan) {
  const { streams } = plan;
  const visitors = Math.floor((plan.capacity * plan.attendance) / 100 + 1e-9);
  const each = (id: StreamId) => (streams[id].value - (id === "tickets" ? plan.fee : 0)) * shareOf(streams[id]);
  const income = Object.fromEntries(STREAMS.map((s) => [s.id, cents(each(s.id) * (s.perHead ? visitors : 1))])) as Record<StreamId, number>;
  const revenue = sum(Object.values(income));
  const cost = sum(plan.costs.map(costInEur));
  const perHead = STREAMS.filter((s) => s.perHead).reduce((t, s) => t + each(s.id), 0);
  const fixed = income.sponsorship + income.media;
  const uncovered = cents(cost - fixed);
  const breakeven = uncovered <= 0 ? 0 : perHead > 0 ? Math.ceil(uncovered / perHead - 1e-9) : null;

  const moves: { day: number | null; label: string; amount: number }[] = [];
  for (const c of plan.costs) {
    split(costInEur(c), c.instalments.map((i) => i.amount)).forEach((amount, n) =>
      moves.push({ day: c.instalments[n].day, label: `${c.name || "Unnamed cost"}: ${c.instalments[n].label}`, amount: -amount }));
  }
  for (const s of STREAMS) {
    const early = plan.advances.filter((a) => a.stream === s.id);
    for (const a of early) moves.push({ day: a.day, label: `${s.label}: advance`, amount: a.amount });
    moves.push({ day: streams[s.id].payDay, label: early.length ? `${s.label}: remainder` : s.label, amount: cents(income[s.id] - sum(early.map((a) => a.amount))) });
  }
  const real = moves.filter((m) => m.amount);
  const days = [...new Set(real.flatMap((m) => (m.day === null ? [] : [m.day])))].sort((a, b) => a - b);
  let balance = plan.opening;
  const cash = days.map((day) => {
    const items = real.filter((m) => m.day === day);
    const change = sum(items.map((m) => m.amount));
    balance = cents(balance + change);
    return { day, labels: items.map((m) => m.label), change, balance };
  });
  const undated = real.filter((m) => m.day === null);
  const lowest = cash.reduce((low, row) => (row.balance < low.balance ? row : low), { day: null as number | null, balance: plan.opening });

  const warnings: string[] = [];
  if (breakeven === null) warnings.push("Each visitor costs more than they bring in, so there is no breakeven.");
  else if (breakeven > plan.capacity) warnings.push(`Breakeven needs ${breakeven} tickets, more than the capacity of ${plan.capacity}.`);
  if (undated.length) warnings.push(`${undated.length} ${undated.length === 1 ? "payment has" : "payments have"} no day yet, so the cash position is not complete.`);
  for (const c of plan.costs) {
    if (c.currency !== "EUR" && !c.rate) warnings.push(`${c.name || "A cost"} is in ${c.currency} and has no exchange rate, so it is not counted.`);
    if (instalmentGap(c)) warnings.push(`The payments for ${c.name || "a cost"} do not add up to its amount.`);
  }
  for (const s of STREAMS) {
    if (sum(plan.advances.filter((a) => a.stream === s.id).map((a) => a.amount)) > income[s.id]) warnings.push(`The advance on ${s.label.toLowerCase()} is more than the income expected.`);
  }
  return { visitors, income, revenue, cost, profit: cents(revenue - cost), breakeven, cash, undated, peakFunding: Math.max(0, -lowest.balance), peakDay: lowest.day, closing: balance, warnings };
}

const stream = (value: number, payDay: number | null, holder: Holder = "FoN"): Stream => ({ holder, value, share: null, payDay });
export const emptyPlan = (id: string, name: string, holder: Holder = "FoN"): Plan => ({
  id, name, capacity: 0, attendance: 70, fee: 0, opening: 0, advances: [], costs: [],
  streams: { tickets: stream(0, null, holder), bar: stream(0, null, holder), merchandise: stream(0, null, holder), sponsorship: stream(0, null, holder), media: stream(0, null, holder) },
});

const cost = (name: string, parts: [label: string, amount: number, day: number][]): Cost => ({
  id: name.toLowerCase(), name, amount: sum(parts.map((p) => p[1])), currency: "EUR", rate: null, terms: "", instalments: parts.map(([label, amount, day]) => ({ label, amount, day })),
});
/** An invented event with round numbers, used as the first example and in the tests. */
export const EXAMPLE_PLAN: Plan = {
  ...emptyPlan("example", "Example event"), capacity: 1000, fee: 2,
  streams: { tickets: stream(40, 7), bar: stream(5, 1), merchandise: stream(0, null), sponsorship: stream(3000, 7), media: stream(0, null) },
  advances: [{ id: "a1", stream: "sponsorship", amount: 1000, day: -30 }, { id: "a2", stream: "tickets", amount: 14000, day: -3 }],
  costs: [
    cost("Venue", [["Deposit", 4000, -60], ["Remainder", 5000, 0]]),
    cost("Artists", [["Deposit", 3000, -60], ["Remainder", 5500, 0]]),
    cost("Staff", [["Full amount", 2000, 0]]),
    cost("Photo and video", [["Full amount", 1000, 0]]),
    cost("Travel", [["Full amount", 1600, -7]]),
    cost("Marketing", [["Full amount", 2500, -30]]),
    cost("Insurance", [["Full amount", 900, 0]]),
  ],
};

export const euro = (n: number) => n.toLocaleString("en-IE", { style: "currency", currency: "EUR", minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });
export const dayLabel = (day: number | null) => (day === null ? "No day yet" : day === 0 ? "Event day" : `${Math.abs(day)} ${Math.abs(day) === 1 ? "day" : "days"} ${day < 0 ? "before" : "after"}`);

/** The figures on screen as a spreadsheet file. A leading quote stops a spreadsheet from running a name as a formula. */
export function planCsv(plan: Plan): string {
  const r = evaluate(plan);
  const cell = (v: string | number) => (typeof v === "number" ? String(v) : `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`);
  const rows: (string | number)[][] = [
    ["Plan", plan.name], ["Capacity", plan.capacity], ["Attendance %", plan.attendance], ["Visitors", r.visitors],
    ...STREAMS.map((s) => [s.label, r.income[s.id]]),
    ["Revenue", r.revenue], ["Costs", r.cost], ["Profit", r.profit], ["Breakeven tickets", r.breakeven ?? "None"], ["Peak funding", r.peakFunding],
    [], ["Day", "What", "Change", "Balance"],
    ...r.cash.map((row) => [row.day, row.labels.join("; "), row.change, row.balance]),
    ...r.undated.map((m) => ["No day yet", m.label, m.amount, ""]),
    [], ["Note", "In the plan"], ...r.warnings.map((w) => ["Warning", w]),
  ];
  return rows.map((row) => row.map(cell).join(",")).join("\r\n");
}
