"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { money } from "@/data/artists";
import { downloadCsv } from "@/data/csv";
import { CATEGORIES, emptyExpense, ledgerCsv } from "@/data/finance";
import { CURRENT_PERSON_ID, personName } from "@/data/work";
import { entryHref, LEDGER, ledgerState, openParts, sum, type Obligation } from "@/data/obligations";
import { DueText } from "../cases/parts";
import { SelectField } from "../work/fields";
import { EntryView } from "./entry";
import { ExpenseForm } from "./expense-form";
import { Amount, FinancePage, LedgerBadge, MoneyTable, useFinanceData } from "./parts";

const options = (list: string[]) => [...new Set(list)].sort().map((x) => ({ id: x, label: x }));

export function LedgerScreen() {
  const d = useFinanceData();
  const key = useSearchParams().get("entry");
  const [dir, setDir] = useState<"out" | "in">("out");
  const [category, setCategory] = useState("");
  const [state, setState] = useState("");
  const [currency, setCurrency] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [adding, setAdding] = useState(false);
  const entry = key ? d.list.find((o) => o.key === key) : undefined;
  const side = d.list.filter((o) => o.dir === dir);
  const shown = side.filter((o) => (!category || o.category === category) && (!state || ledgerState(o) === state) && (!currency || o.currency === currency) && (!ownerId || o.ownerId === ownerId));
  const currencies = [...new Set(d.list.map((o) => o.currency))].sort();
  return (
    <FinancePage d={d} title="Ledger" note="Everything to pay and to receive. Orders, bookings, crew, sponsors and traders come from their own records." action={d.canEdit && !key ? <button type="button" className="button button-primary" onClick={() => setAdding(true)}>Add a cost or income</button> : undefined}>
      {key ? (
        <>
          <p className="record-path"><Link href={`/finance?episode=${d.scope}`}>All entries</Link></p>
          {entry ? <EntryView key={entry.key} d={d} o={entry} /> : <p className="empty">This entry does not exist here, or your role cannot open it.</p>}
        </>
      ) : (
        <>
          <section className="panel" aria-label="Totals">
            <MoneyTable label="Totals by currency" head={["Currency", "To pay", "Paid", "Still to pay", "To receive", "Received", "Still to receive"]}>
              {currencies.map((c) => <tr key={c}><th scope="row">{c}</th>{(["out", "in"] as const).flatMap((side) => (["amount", "paid", "open"] as const).map((f) => <td key={side + f}><Amount currency={c} n={sum(d.list.filter((o) => o.currency === c && o.dir === side).map((o) => o[f]))} /></td>))}</tr>)}
            </MoneyTable>
            <p className="quiet">Ticket, bar and shop sales are in <Link href={`/sales?episode=${d.scope}`}>Sales</Link>.</p>
          </section>
          <section className="panel" aria-label="Entries">
            <div className="view-tabs" role="group" aria-label="Direction">{([["out", "To pay"], ["in", "To receive"]] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={dir === id} onClick={() => { setDir(id); setCategory(""); setOwnerId(""); }}>{label}</button>)}</div>
            <div className="view-options">
              <SelectField label="Category" value={category} empty="All" options={options(side.map((o) => o.category))} onChange={setCategory} />
              <SelectField label="State" value={state} empty="All" options={Object.entries(LEDGER).map(([id, label]) => ({ id, label }))} onChange={setState} />
              <SelectField label="Owner" value={ownerId} empty="All" options={[...new Set(side.map((o) => o.ownerId))].map((id) => ({ id, label: personName(id) })).toSorted((a, b) => a.label.localeCompare(b.label))} onChange={setOwnerId} />
              {currencies.length > 1 ? <SelectField label="Currency" value={currency} empty="All" options={options(currencies)} onChange={setCurrency} /> : null}
              {shown.length ? <button type="button" className="text-button" onClick={() => downloadCsv(`${d.episode!.name} ledger`, ledgerCsv(shown))}>Download as a spreadsheet (CSV)</button> : null}
            </div>
            {shown.length ? (
              <MoneyTable label="Entries of the ledger" head={["Who and what", "Agreed", dir === "out" ? "Paid" : "Received", "Still open", "Next due", "State"]}>
                {shown.map((o) => <Row key={o.key} o={o} />)}
              </MoneyTable>
            ) : <p className="empty">{side.length ? "Nothing matches these filters." : "Nothing here yet."}</p>}
          </section>
        </>
      )}
      {adding ? <ExpenseForm title="Add a cost or income" categories={CATEGORIES} initial={{ ...emptyExpense(d.scope), ownerId: CURRENT_PERSON_ID }} onClose={() => setAdding(false)} /> : null}
    </FinancePage>
  );
}

function Row({ o }: { o: Obligation }) {
  const next = openParts(o)[0];
  return (
    <tr>
      <th scope="row"><Link href={entryHref(o.scope, o.key)}>{o.party}</Link><small>{o.title} · {o.category} · {personName(o.ownerId)}{o.note ? ` · ${o.note}` : ""}</small></th>
      <td>{money(o.amount, o.currency)}</td><td>{money(o.paid, o.currency)}</td><td><Amount n={o.open} currency={o.currency} /></td>
      <td>{!next ? "–" : next.due ? <DueText due={next.due} /> : "No day"}</td><td><LedgerBadge o={o} /></td>
    </tr>
  );
}
