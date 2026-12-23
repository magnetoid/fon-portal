"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CURRENCIES, dayLabel, emptyPlan, euro, evaluate, instalmentGap, newCost, parseTerms, planCsv, STREAMS, withAmount, type Cost, type Plan, type StreamId } from "@/data/plan";
import { newEpisode, planOf } from "@/data/setup";
import { removeSetup, saveSetup, useSetup } from "@/data/setup-store";
import { addDays, formatDate } from "@/data/work";
import { useToday } from "@/data/work-store";
import { NumberField, SelectField, TextField } from "../work/fields";
import { useEpisode } from "./episode-parts";

export function IdeaView() {
  const { ideas } = useSetup();
  const router = useRouter();
  const [id, setId] = useState("");
  const plan = ideas.find((p) => p.id === id) ?? ideas[0];
  function add(from?: Plan) {
    const next = from ? { ...structuredClone(from), id: crypto.randomUUID(), name: `${from.name} (copy)` } : emptyPlan(crypto.randomUUID(), "New idea");
    saveSetup("ideas", next);
    setId(next.id);
  }
  function toEpisode() {
    const draft = newEpisode(crypto.randomUUID());
    saveSetup("episodes", { ...draft, name: plan.name, capacity: plan.capacity || null, plan: { ...structuredClone(plan), id: draft.id } });
    router.push(`/setup?view=new&draft=${draft.id}`);
  }
  return (
    <>
      <div className="view-options">
        {plan ? <SelectField label="Idea" value={plan.id} options={ideas.map((p) => ({ id: p.id, label: p.name || "Unnamed idea" }))} onChange={setId} /> : null}
        <button type="button" className="button" onClick={() => add()}>New idea</button>
        {plan ? (
          <>
            <button type="button" className="button" onClick={() => add(plan)}>Copy</button>
            <button type="button" className="button" onClick={() => window.confirm(`Delete “${plan.name}”?`) && removeSetup("ideas", plan.id)}>Delete</button>
            <button type="button" className="button button-primary" onClick={toEpisode}>Start an episode from this</button>
          </>
        ) : null}
      </div>
      {plan ? <Planner key={plan.id} plan={plan} onChange={(p) => saveSetup("ideas", p)} /> : <p className="empty">No ideas yet.</p>}
    </>
  );
}

export function BudgetView() {
  const { episode, save } = useEpisode();
  const [note, setNote] = useState("");
  return (
    <>
      <div className="view-options">
        <button type="button" className="button" onClick={() => {
          saveSetup("ideas", { ...structuredClone(planOf(episode)), id: crypto.randomUUID(), name: `${episode.name} scenario` });
          setNote("Saved. You can change the copy without changing this budget.");
        }}>Save a copy as an idea</button>
        <p role="status" className="quiet">{note} {note ? <Link href="/setup?view=idea">Open ideas</Link> : null}</p>
      </div>
      <Planner episode plan={planOf(episode)} date={episode.date} onChange={(plan) => save({ plan })} />
    </>
  );
}

function Planner({ plan, onChange, date, episode = false }: { plan: Plan; onChange: (plan: Plan) => void; date?: string | null; episode?: boolean }) {
  const today = useToday();
  const r = evaluate(plan);
  const set = (change: Partial<Plan>) => onChange({ ...plan, ...change });
  const setStream = (id: StreamId, change: Partial<Plan["streams"][StreamId]>) => set({ streams: { ...plan.streams, [id]: { ...plan.streams[id], ...change } } });
  const setCost = (cost: Cost) => set({ costs: plan.costs.map((c) => (c.id === cost.id ? cost : c)) });
  const when = (day: number | null) => (day !== null && date ? `${dayLabel(day)} · ${formatDate(addDays(date, day), today)}` : dayLabel(day));
  function download() {
    const url = URL.createObjectURL(new Blob(["\ufeff", planCsv(plan)], { type: "text/csv" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: `${plan.name.replace(/[^\w]+/g, "-") || "plan"}.csv` });
    link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <>
      <section className="panel results" aria-label="Result">
        <dl className="counts">
          <div><dt>Profit</dt><dd className={r.profit < 0 ? "loss" : ""}>{euro(r.profit)}</dd></div>
          <div><dt>Breakeven</dt><dd>{r.breakeven === null ? "None" : `${r.breakeven} tickets`}</dd></div>
          <div><dt>Cash needed first</dt><dd>{euro(r.peakFunding)}</dd></div>
          <div><dt>FoN income</dt><dd>{euro(r.revenue)}</dd></div>
          <div><dt>Costs</dt><dd>{euro(r.cost)}</dd></div>
        </dl>
        <label className="slider">
          <span>Tickets sold: <b>{plan.attendance}%</b>, {r.visitors} visitors</span>
          <input type="range" min={0} max={100} value={plan.attendance} onChange={(e) => set({ attendance: Number(e.target.value) })} />
        </label>
        {r.warnings.length ? <ul className="warnings" role="status">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul> : null}
        <button type="button" className="text-button" onClick={download}>Download as a spreadsheet (CSV)</button>
      </section>

      <section className="panel">
        <h2>Income</h2>
        <p>{episode ? <>Capacity comes from <Link href="/setup?view=scope">Episode scope</Link>. Who holds each income is set in <Link href="/setup?view=responsibilities">Responsibilities</Link>.</> : "One ticket for each visitor. Leave out VAT and free entries."}</p>
        <div className="record-fields">
          {episode ? null : <TextField label="Idea name" value={plan.name} onChange={(name) => set({ name })} />}
          <NumberField label="Capacity" min={0} readOnly={episode} value={plan.capacity} onChange={(v) => set({ capacity: Math.max(0, v ?? 0) })} />
          <NumberField label="Fee per ticket (EUR)" min={0} value={plan.fee} onChange={(v) => set({ fee: v ?? 0 })} />
          <NumberField label="Money at the start (EUR)" value={plan.opening} onChange={(v) => set({ opening: v ?? 0 })} />
        </div>
        <div className="table-scroll stacked" tabIndex={0} role="region" aria-label="Income">
          <table className="work-table entry">
            <thead><tr><th scope="col">Income</th><th scope="col">Amount (EUR)</th><th scope="col">Paid, days after the event</th><th scope="col">FoN receives</th></tr></thead>
            <tbody>
              {STREAMS.map((s) => (
                <tr key={s.id}>
                  <th scope="row">{s.label}<small>{s.unit}</small></th>
                  <td><input type="number" min={0} aria-label={`${s.label}: amount`} value={plan.streams[s.id].value} onChange={(e) => setStream(s.id, { value: Number(e.target.value) })} /></td>
                  <td><input type="number" aria-label={`${s.label}: paid after`} placeholder="No day yet" value={plan.streams[s.id].payDay ?? ""} onChange={(e) => setStream(s.id, { payDay: e.target.value === "" ? null : Number(e.target.value) })} /></td>
                  <td>{euro(r.income[s.id])}{plan.streams[s.id].holder === "FoN" ? null : <small>{plan.streams[s.id].holder || "Holder not agreed"}</small>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3>Money received early</h3>
        <ul className="rows">
          {plan.advances.map((a) => {
            const change = (patch: Partial<typeof a>) => set({ advances: plan.advances.map((x) => (x.id === a.id ? { ...x, ...patch } : x)) });
            return (
              <li key={a.id} className="entry-row">
                <SelectField label="From" value={a.stream} options={STREAMS} onChange={(v) => change({ stream: v as StreamId })} />
                <NumberField label="Amount (EUR)" min={0} value={a.amount} onChange={(v) => change({ amount: v ?? 0 })} />
                <NumberField label="Days from the event" value={a.day} onChange={(day) => change({ day })} />
                <button type="button" className="text-button" onClick={() => set({ advances: plan.advances.filter((x) => x.id !== a.id) })}>Remove</button>
              </li>
            );
          })}
        </ul>
        <button type="button" className="button button-small" onClick={() => set({ advances: [...plan.advances, { id: crypto.randomUUID(), stream: "tickets", amount: 0, day: null }] })}>Add an advance</button>
      </section>

      <section className="panel">
        <h2>Costs</h2>
        <p>Write the terms as agreed, such as “50% now, 50% after the event”, then split them into payments. Days before the event are negative.</p>
        {plan.costs.map((c) => <CostRow key={c.id} cost={c} onChange={setCost} onRemove={() => set({ costs: plan.costs.filter((x) => x.id !== c.id) })} />)}
        <button type="button" className="button" onClick={() => set({ costs: [...plan.costs, newCost(crypto.randomUUID())] })}>Add a cost</button>
      </section>

      <section className="panel">
        <h2>If fewer or more people come</h2>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Attendance comparison">
          <table className="work-table entry">
            <thead><tr><th scope="col">Tickets sold</th><th scope="col">Visitors</th><th scope="col">FoN income</th><th scope="col">Profit</th><th scope="col">Cash needed first</th></tr></thead>
            <tbody>{[50, 70, 90].map((attendance) => { const x = evaluate({ ...plan, attendance }); return <tr key={attendance}><th scope="row">{attendance}%</th><td>{x.visitors}</td><td>{euro(x.revenue)}</td><td>{euro(x.profit)}</td><td>{euro(x.peakFunding)}</td></tr>; })}</tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <h2>Cash by day</h2>
        {r.cash.length || r.undated.length ? (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Cash by day">
            <table className="work-table entry">
              <thead><tr><th scope="col">Day</th><th scope="col">What</th><th scope="col">Change</th><th scope="col">Balance</th></tr></thead>
              <tbody>
                {r.cash.map((row) => <tr key={row.day}><th scope="row">{when(row.day)}</th><td>{row.labels.join(", ")}</td><td>{euro(row.change)}</td><td className={row.balance < 0 ? "loss" : ""}>{euro(row.balance)}</td></tr>)}
                {r.undated.map((m, i) => <tr key={`u${i}`}><th scope="row">No day yet</th><td>{m.label}</td><td>{euro(m.amount)}</td><td>Not counted</td></tr>)}
              </tbody>
            </table>
          </div>
        ) : <p className="empty">Add income or a cost to see the cash position.</p>}
      </section>
    </>
  );
}

function CostRow({ cost: c, onChange, onRemove }: { cost: Cost; onChange: (cost: Cost) => void; onRemove: () => void }) {
  const [message, setMessage] = useState("");
  const name = c.name || "New cost";
  function splitTerms() {
    const instalments = parseTerms(c.terms, c.amount);
    if (instalments) onChange({ ...c, instalments });
    setMessage(instalments ? "" : "These terms need percentages that add up to 100. You can also enter the payments by hand.");
  }
  const setPart = (n: number, patch: Partial<Cost["instalments"][number]>) => onChange({ ...c, instalments: c.instalments.map((i, x) => ({ ...i, ...(x === n ? patch : {}), ...("amount" in patch ? { weight: undefined } : {}) })) });
  const gap = instalmentGap(c);
  return (
    <fieldset className="cost">
      <legend className="sr-only">{name}</legend>
      <div className="entry-row">
        <TextField label="Cost" value={c.name} onChange={(v) => onChange({ ...c, name: v })} />
        <NumberField label="Amount" min={0} step="0.01" value={c.amount} onChange={(v) => onChange(withAmount(c, v ?? 0))} />
        <SelectField label="Currency" value={c.currency} options={CURRENCIES.map((x) => ({ id: x, label: x }))} onChange={(currency) => onChange({ ...c, currency, rate: null })} />
        {c.currency === "EUR" ? null : <NumberField label={`EUR for 1 ${c.currency}`} min={0} step="0.0001" value={c.rate} onChange={(rate) => onChange({ ...c, rate })} />}
        <TextField label="Payment terms" value={c.terms} onChange={(terms) => { setMessage(""); onChange({ ...c, terms }); }} />
        <button type="button" className="button button-small" disabled={!c.terms.trim()} onClick={splitTerms}>Split</button>
        <button type="button" className="text-button" aria-label={`Remove ${name}`} onClick={onRemove}>Remove</button>
      </div>
      {message ? <p role="alert" className="field-error">{message}</p> : null}
      {c.instalments.map((i, n) => (
        <div key={n} className="entry-row part">
          <TextField label="Payment" value={i.label} onChange={(label) => setPart(n, { label })} />
          <NumberField label="Amount" min={0} step="0.01" value={i.amount} onChange={(v) => setPart(n, { amount: v ?? 0 })} />
          <NumberField label="Days from the event" placeholder="No day yet" value={i.day} onChange={(day) => setPart(n, { day })} />
          {c.instalments.length > 1 ? <button type="button" className="text-button" onClick={() => onChange({ ...c, instalments: c.instalments.filter((_, x) => x !== n).map((i) => ({ ...i, weight: undefined })) })}>Remove</button> : null}
        </div>
      ))}
      {gap ? <p role="alert" className="field-error">The payments are {Math.abs(gap)} {c.currency} {gap > 0 ? "less" : "more"} than the amount.</p> : null}
      <button type="button" className="text-button" onClick={() => onChange({ ...c, instalments: [...c.instalments.map((i) => ({ ...i, weight: undefined })), { label: `Part ${c.instalments.length + 1}`, amount: Math.max(0, gap), day: null }] })}>Add a payment</button>
    </fieldset>
  );
}
