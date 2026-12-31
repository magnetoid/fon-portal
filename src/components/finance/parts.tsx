"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { money } from "@/data/artists";
import { closingOf, isClosed, type Report, type ReportLine } from "@/data/finance";
import { resetFinance, useFinance, useSources } from "@/data/finance-store";
import { isSignedIn } from "@/data/me";
import { LEDGER, ledgerState, obligations, type LedgerState, type Obligation } from "@/data/obligations";
import { useAccess } from "@/data/settings-store";
import { useToday } from "@/data/work-store";
import { ModulePage } from "../module-page";
import { Badge } from "../production/parts";
import { SelectField } from "../work/fields";
import { useWorkspace } from "../workspace";

export const FINANCE = "Budgets, cash & settlements";
const LINKS: [string, string, string][] = [["Ledger", "/finance", FINANCE], ["Budget & cash", "/budget", FINANCE], ["Sales", "/sales", FINANCE], ["Partner settlements", "/settlements", FINANCE], ["Closing", "/closing", FINANCE]];

/** Finance works in one episode at a time. A link decides first, then the top bar, and otherwise the screen asks. */
export function useFinanceData() {
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const f = useFinance();
  const src = useSources();
  const today = useToday();
  const asked = useSearchParams().get("episode");
  const [chosen, setChosen] = useState("");
  // Every figure here is a financial detail, so reading alone is not enough.
  const open = src.episodes.filter((e) => (e.status === "active" || (e.status === "archived" && e.id === asked)) && may(FINANCE, e.id, "read") && may(FINANCE, e.id, "finance"));
  const inBar = open.find((e) => e.id === episodeId);
  const episode = open.find((e) => e.id === chosen) ?? open.find((e) => e.id === asked) ?? inBar ?? open.find((e) => !e.illustrative) ?? open[0];
  const scope = episode?.id ?? "";
  const list = useMemo(() => (scope ? obligations(f, src, scope, today) : []), [f, src, scope, today]);
  // An archived episode opens only from its own link, and only to be read.
  const past = episode?.status === "archived";
  const closed = isClosed(f, scope);
  return {
    f, src, today, episode, scope, list, closed, past, may, roleId,
    canEdit: may(FINANCE, scope, "edit") && !closed && !past, canApprove: may(FINANCE, scope, "approve") && !closed && !past, mayApprove: may(FINANCE, scope, "approve") && !past,
    picker: open.length > 1 && (!inBar || inBar.id !== scope) ? <SelectField label="Episode" value={scope} options={open.map((e) => ({ id: e.id, label: `${e.code} ${e.name}` }))} onChange={setChosen} /> : null,
  };
}
export type FinanceData = ReturnType<typeof useFinanceData>;

export function FinancePage({ d, children, ...props }: { d: FinanceData; title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  const report = closingOf(d.f, d.scope);
  return (
    <ModulePage {...props} action={d.episode ? props.action : undefined} needs={FINANCE} module="Finance" links={LINKS} onReset={resetFinance} resetLabel="Reset finance"
      sample={isSignedIn() ? "What you add is shared with colleagues who may see it. The samples are in this browser only, and they step aside in an event that has its own records. The portal pays nobody and is not connected to a bank." : "Sample figures with invented names, saved in this browser only. The portal pays nobody and is not connected to a bank."}
      resetQuestion={isSignedIn() ? "Bring back the sample finance? What you share with others stays." : "Remove your changes to finance and bring back the samples? Orders, bookings and sponsors stay as they are."}>
      {d.episode ? (
        <>
          {d.picker ? <div className="view-options">{d.picker}</div> : null}
          {d.past ? <p className="returned">{d.episode.name} is in the <Link href={`/archive?episode=${d.scope}`}>archive</Link>. Its figures can only be read.</p> : d.closed ? <p className="returned">{d.episode.name} is closed with report {report!.n}. Nothing changes here until it is <Link href={`/closing?episode=${d.scope}`}>reopened</Link>.</p> : null}
          {children}
        </>
      ) : <p className="empty">Your role cannot see amounts here.</p>}
    </ModulePage>
  );
}

const COLOURS: Record<LedgerState, string> = { committed: "", invoiced: "review", partly: "in-progress", paid: "done", recover: "blocked", none: "" };
export const LedgerBadge = ({ o }: { o: Obligation }) => { const s = ledgerState(o); return <Badge colour={COLOURS[s]}>{s === "paid" && o.dir === "in" ? "Received" : s === "partly" && o.dir === "in" ? "Partly received" : LEDGER[s]}</Badge>; };
export const eur = (n: number) => money(n, "EUR");
export const Amount = ({ n, currency = "EUR" }: { n: number; currency?: string }) => <span className={n < 0 ? "loss" : undefined}>{money(n, currency)}</span>;
export const Counts = ({ items }: { items: [string, ReactNode][] }) => <dl className="counts">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;

/** Every table of amounts. All columns but the first are numbers. */
export function MoneyTable({ label, head, children }: { label: string; head: string[]; children: ReactNode }) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={label}>
      <table className="work-table entry money-table">
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

const known = (n: number | null) => (n === null ? "–" : eur(n));
const Lines = ({ list, left }: { list: ReportLine[]; left: boolean }) => list.map((l) => (
  <tr key={l.id}><th scope="row">{l.label}</th><td>{known(l.first)}</td><td>{known(l.now)}</td><td>{eur(l.committed)}</td><td>{eur(l.paid)}</td><td><Amount n={l.open} /></td>{left ? <td>{l.now === null ? "–" : <Amount n={Math.round((l.now - l.committed) * 100) / 100} />}</td> : null}</tr>
));
/** Used by the live comparison and by closed reports, so both read the same. */
export function ReportView({ r }: { r: Report }) {
  return (
    <>
      {r.noRate.length ? <p className="returned">{r.noRate.join(", ")} has no exchange rate, so these amounts are missing from the EUR figures.</p> : null}
      <h3>Costs</h3>
      <MoneyTable label="Costs against the budget" head={["Budget line", "First budget", "Plan now", "Agreed", "Paid", "Still open", "Left in the plan"]}><Lines list={r.lines} left /></MoneyTable>
      <h3>Income</h3>
      <MoneyTable label="Income against the budget" head={["Income", "First budget", "Plan now", "Agreed or sold", "Received directly", "Still open"]}><Lines list={r.income} left={false} /></MoneyTable>
      <p>Provider fees {eur(r.fees)}. Tax collected {eur(r.tax)}, which is not income. <b>Result of what is agreed and sold: <Amount n={r.result} /></b></p>
    </>
  );
}
/** In the original currencies, without any exchange rate. */
export function GroupsTable({ r }: { r: Report }) {
  return (
    <MoneyTable label="By category and currency" head={["Category", "Agreed", "Invoiced", "Paid", "Still open"]}>
      {r.groups.map((g) => <tr key={`${g.currency}${g.dir}${g.category}`}><th scope="row">{g.category}<small>{g.dir === "out" ? "To pay" : "To receive"}, {g.currency}</small></th>{[g.committed, g.invoiced, g.paid, g.open].map((n, i) => <td key={i}><Amount n={n} currency={g.currency} /></td>)}</tr>)}
    </MoneyTable>
  );
}
