"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { downloadCsv } from "@/data/csv";
import { acceptBudget, breakEven, budgetsOf, cashCsv, cashOf, rateOf, reportCsv, reportOf, setRate } from "@/data/finance";
import { changeFinance } from "@/data/finance-store";
import { evaluate } from "@/data/plan";
import { planOf } from "@/data/setup";
import { personName } from "@/data/work";
import { When } from "../cases/parts";
import { Badge } from "../production/parts";
import { dateText, Problem } from "../purchases/parts";
import { NumberField, TextField } from "../work/fields";
import { Amount, Counts, eur, FinancePage, GroupsTable, MoneyTable, ReportView, useFinanceData, type FinanceData } from "./parts";

export function BudgetScreen() {
  const d = useFinanceData();
  return <FinancePage d={d} title="Budget & cash" note="The plan from Setup next to what is agreed, sold and paid. All figures are in EUR.">{d.episode ? <Budget key={d.scope} d={d} /> : null}</FinancePage>;
}

const tickets = (n: number | null) => n ?? "None";
const KIND = { done: ["Moved", "done"], agreed: ["Agreed", "in-progress"], plan: ["Planned", ""] } as const;
function Budget({ d }: { d: FinanceData }) {
  const [withPlan, setWithPlan] = useState(true);
  const { f, src, scope, today } = d;
  const cash = useMemo(() => cashOf(f, src, scope, today, withPlan), [f, src, scope, today, withPlan]);
  const report = useMemo(() => reportOf(f, src, scope, today), [f, src, scope, today]);
  const even = useMemo(() => breakEven(f, scope, planOf(d.episode!), report), [f, scope, d.episode, report]);
  const name = d.episode!.name;
  const later = cash.undated.reduce((n, m) => n + m.amount, 0);
  return (
    <>
      <section className="panel" aria-label="Cash by day">
        <header><div><h2>Cash by day</h2><p>An agreed cost replaces its planned line, so nothing counts twice.</p></div><button type="button" className="text-button" onClick={() => downloadCsv(`${name} cash`, cashCsv(cash))}>Download as a spreadsheet (CSV)</button></header>
        <div className="view-tabs" role="group" aria-label="What to count">{([[true, "With the plan"], [false, "Only agreed and paid"]] as const).map(([id, label]) => <button key={label} type="button" aria-pressed={withPlan === id} onClick={() => setWithPlan(id)}>{label}</button>)}</div>
        <Counts items={[["At the start", eur(cash.opening)], ["Cash needed first", eur(cash.need)], ["After the last day", <Amount key="end" n={cash.end} />], ["Without a day", <Amount key="later" n={Math.round(later * 100) / 100} />]]} />
        {cash.needDate ? <p>The most money is needed by {dateText(cash.needDate)}.</p> : null}
        {cash.noDate || cash.noRate.length ? <ul className="warnings">{cash.noDate ? <li>The event has no date in <Link href="/setup?view=scope">Setup</Link>, so planned amounts have no day.</li> : null}{cash.noRate.length ? <li>{cash.noRate.join(", ")} has no exchange rate, so these amounts are missing here.</li> : null}</ul> : null}
        {cash.days.length || cash.undated.length ? (
          <MoneyTable label="Cash movements" head={["Day and what", "Change", "Balance", "State"]}>
            {cash.days.flatMap((day) => day.items.map((m, i) => <tr key={`${day.date}${i}`}><th scope="row">{m.label}<small>{dateText(day.date)}{m.late ? ", was due earlier" : ""}</small></th><td><Amount n={m.amount} /></td><td>{i === day.items.length - 1 ? <b><Amount n={day.balance} /></b> : null}</td><td><Badge colour={KIND[m.kind][1]}>{KIND[m.kind][0]}</Badge></td></tr>))}
            {cash.undated.map((m, i) => <tr key={`u${i}`}><th scope="row">{m.label}<small>No day yet</small></th><td><Amount n={m.amount} /></td><td>–</td><td><Badge colour={KIND[m.kind][1]}>{KIND[m.kind][0]}</Badge></td></tr>)}
          </MoneyTable>
        ) : <p className="empty">No money is planned or agreed yet.</p>}
      </section>

      <section className="panel" aria-label="Break-even">
        <h2>Tickets to break even</h2>
        <p>Worked out from the plan in <Link href="/setup?view=budget">Setup</Link>: ticket price, spending per visitor, sponsors and costs.</p>
        <Counts items={[["In the plan", tickets(even.planned)], ["With what is agreed", tickets(even.now)], ["Share of the capacity", even.now === null || !even.capacity ? "–" : `${Math.ceil((even.now * 100) / even.capacity)}%`], ["Sold so far", even.sold], ["Still to sell", even.now === null ? "–" : Math.max(0, even.now - even.sold)]]} />
        {even.now === null ? <p className="returned">Each visitor costs more than they bring in, so no number of tickets covers the costs.</p> : even.capacity && even.now > even.capacity ? <p className="returned">This is more than the capacity of {even.capacity}.</p> : null}
        {even.over ? <p className="quiet">{eur(even.over)} more was agreed than the plan has for these costs.</p> : null}
      </section>

      <section className="panel" aria-label="Budget against reality">
        <header><div><h2>Budget against reality</h2><p>Agreed amounts include what is already paid.</p></div><button type="button" className="text-button" onClick={() => downloadCsv(`${name} report`, reportCsv(report))}>Download as a spreadsheet (CSV)</button></header>
        <ReportView r={report} />
        <details className="finance-more"><summary>In the original currencies</summary><GroupsTable r={report} /></details>
      </section>

      <div className="two-columns"><Versions d={d} /><Rates d={d} /></div>
    </>
  );
}

function Versions({ d }: { d: FinanceData }) {
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const all = budgetsOf(d.f, d.scope);
  const plan = planOf(d.episode!);
  return (
    <section className="panel" aria-label="Accepted budgets">
      <h2>Accepted budgets</h2>
      <p>The first one never changes. Later ones are forecasts. Change the plan itself in <Link href="/setup?view=budget">Setup</Link>.</p>
      {all.length ? <ul className="rows">{all.map((b) => <li key={b.n}><div><b>{b.n === 1 ? "First budget" : `Forecast ${b.n}`}: {eur(evaluate(b.plan).profit)} profit</b><small>{b.note ? `${b.note} · ` : ""}{personName(b.by)}, <When at={b.at} /></small></div></li>)}</ul> : <p className="quiet">No budget is accepted yet.</p>}
      {d.canApprove ? (
        <form onSubmit={(e) => { e.preventDefault(); const no = changeFinance((s, act) => acceptBudget(s, d.scope, plan, d.episode!.date, all.length, note, act)); setProblem(no); if (!no) setNote(""); }}>
          {all.length ? <TextField label="What changed" value={note} onChange={setNote} /> : null}
          <button className="button button-small">{all.length ? "Accept the plan as a forecast" : "Accept the plan as the first budget"}</button>
          <Problem text={problem} />
        </form>
      ) : null}
    </section>
  );
}

function Rates({ d }: { d: FinanceData }) {
  const used = [...new Set([...d.list.map((o) => o.currency), ...d.f.sales.filter((x) => x.scope === d.scope).map((x) => x.currency), ...d.f.payouts.filter((x) => x.scope === d.scope).map((x) => x.currency)])].filter((c) => c !== "EUR").sort();
  return (
    <section className="panel" aria-label="Exchange rates">
      <h2>Exchange rates</h2>
      <p>Used only to add amounts up in EUR. Every entry keeps its own currency.</p>
      {used.length ? used.map((c) => <RateForm key={c} d={d} currency={c} />) : <p className="quiet">Everything here is in EUR.</p>}
    </section>
  );
}
function RateForm({ d, currency }: { d: FinanceData; currency: string }) {
  const now = rateOf(d.f, d.scope, currency);
  const [rate, setValue] = useState<number | null>(now);
  const [problem, setProblem] = useState("");
  if (!d.canEdit) return <p>1 {currency} = {now ?? "unknown"} EUR</p>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); setProblem(changeFinance((s, act) => setRate(s, d.scope, currency, rate, act))); }}>
      <NumberField label={`EUR for 1 ${currency}`} min={0} step="0.0001" value={rate} onChange={setValue} />
      <button className="button button-small" disabled={rate === now}>Save the rate</button>
      <Problem text={problem} />
    </form>
  );
}
