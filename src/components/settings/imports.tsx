"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { sampleImport } from "@/data/import-sample";
import { countRows, fieldsOf, importKind, type CheckedRow, type ImportKind, type Imports, type PastImport, type RowState, type WaitingImport } from "@/data/imports";
import { isSignedIn, mayRun } from "@/data/me";
import { useScopes } from "@/data/setup-store";
import { formatDate, personName, scopeLabel, STATUSES } from "@/data/work";
import { When } from "../cases/parts";
import { Problem } from "../purchases/parts";
import { useWorkspace } from "../workspace";
import { askPortal } from "./google-access";

const STATE: Record<RowState, [string, string]> = { invalid: ["Problem", "badge badge-blocked"], changed: ["Change", "badge badge-review"], new: ["New", "badge badge-in-progress"], same: ["Already here", "badge"] };
const ORDER: RowState[] = ["invalid", "changed", "new", "same"];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
function shown(kind: ImportKind, field: string, v: string | number) {
  const type = fieldsOf(kind).find((f) => f.id === field)?.type;
  if (v === "") return "nothing";
  if (type === "day") return `${formatDate(String(v))} ${String(v).slice(0, 4)}`;
  if (type === "amount") return Number(v).toLocaleString("en-IE", { minimumFractionDigits: 2 });
  return type === "person" ? personName(String(v)) : field === "status" ? STATUSES.find((s) => s.id === v)?.label ?? String(v) : String(v);
}
const labelOf = (kind: ImportKind, field: string) => fieldsOf(kind).find((f) => f.id === field)?.label ?? field;

/** Lists from files that an agent proposed. A person looks at every row and lets them in. */
export function ImportLists() {
  const on = isSignedIn();
  const [all, setAll] = useState<Imports | null>(null), [problem, setProblem] = useState(""), [done, setDone] = useState("");
  const load = useCallback(async () => {
    const r = await askPortal<Imports>("/api/imports");
    if ("data" in r) setAll(r.data); else setProblem(r.problem);
  }, []);
  useEffect(() => { if (on) void load(); }, [on, load]);
  const waiting = on ? all?.waiting ?? [] : [sampleImport()];
  async function decide(i: WaitingImport, skip: string[] | null) {
    setProblem(""); setDone("");
    const { many } = importKind(i.kind);
    const r = await askPortal<Partial<NonNullable<PastImport["counts"]>>>(skip ? "/api/imports" : `/api/imports?id=${i.id}`, skip ? "POST" : "DELETE", skip ? { id: i.id, seen: i.seen, skip } : undefined);
    if ("problem" in r) setProblem(r.problem);
    else if (skip) setDone(`Saved: ${r.data.added} new, ${r.data.changed} changed (${many}).${r.data.left ? ` ${plural(r.data.left, "row was", "rows were")} left out.` : ""}`);
    else setDone("Declined. Nothing was added.");
    await load();
  }
  return (
    <section className="panel" aria-labelledby="imports">
      <header><div><h2 id="imports">Imports to approve</h2><p>Lists that an agent read from your files. Nothing is added before you approve it.</p></div></header>
      <Problem text={problem} />
      {done ? <p role="status" className="notice">{done}</p> : null}
      {on ? null : <p className="quiet">This is a sample. It adds nothing.</p>}
      {waiting.map((i) => <WaitingList key={`${i.id} ${i.seen}`} i={i} onDecide={on ? (skip) => decide(i, skip) : null} />)}
      {on && all && !waiting.length ? <p className="empty">No list is waiting. Ask your agent: “Read this file and propose its suppliers to the portal.”</p> : null}
      {all?.past.length ? (
        <details className="finance-more stacked"><summary>Earlier lists</summary>
          <ul className="rows">{all.past.map((p) => (
            <li key={p.id}>
              <div><b>{p.source}</b><small>{importKind(p.kind).many} · {p.agent} · <When at={p.decidedAt} /></small>{p.counts ? <small>{p.counts.added} new, {p.counts.changed} changed, {p.counts.same} already here, {p.counts.left} left out</small> : null}</div>
              <span className={p.approved ? "badge badge-done" : "badge"}>{p.approved ? "Approved" : "Declined"}</span>
            </li>
          ))}</ul>
        </details>
      ) : null}
    </section>
  );
}

function WaitingList({ i, onDecide }: { i: WaitingImport; onDecide: ((skip: string[] | null) => Promise<void>) | null }) {
  const scopes = useScopes(), { one, many, companyWide } = importKind(i.kind);
  const [skip, setSkip] = useState<string[]>([]), [same, setSame] = useState(false), [busy, setBusy] = useState(false);
  const n = countRows(i.rows), adds = (r: CheckedRow) => r.state === "new" || r.state === "changed";
  const chosen = i.rows.filter((r) => adds(r) && !skip.includes(r.key)), total = n.new + n.changed;
  const rows = ORDER.filter((s) => s !== "same" || same).flatMap((s) => i.rows.filter((r) => r.state === s));
  const run = async (what: string[] | null) => { setBusy(true); await onDecide!(what); setBusy(false); };
  return (
    <section className="import-list" aria-label={i.source}>
      <h3>{i.source}</h3>
      <p className="quiet">{plural(i.rows.length, one, many)}{companyWide ? "" : ` for ${scopeLabel(scopes, i.scope)}`} · {i.agent} · <When at={i.madeAt} /></p>
      <p className="import-counts">{ORDER.filter((s) => n[s]).map((s) => <span key={s} className={STATE[s][1]}>{STATE[s][0]}: {n[s]}</span>)}</p>
      <div className="table-scroll" tabIndex={0} role="region" aria-label={`Rows of ${i.source}`}>
        <table className="work-table entry import-table">
          <thead><tr><th scope="col">Add</th><th scope="col">In the file</th><th scope="col">Name</th><th scope="col">What happens</th><th scope="col">Details</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={`${r.where} ${r.key}`}>
              <td>{adds(r) ? <input type="checkbox" aria-label={`Add ${r.name}`} checked={!skip.includes(r.key)} onChange={(e) => setSkip(e.target.checked ? skip.filter((k) => k !== r.key) : [...skip, r.key])} /> : null}</td>
              <td>{r.where}</td>
              <th scope="row">{r.name}</th>
              <td><span className={STATE[r.state][1]}>{STATE[r.state][0]}</span></td>
              <td>{r.note || (r.state === "changed" ? r.changes.map((c) => <span key={c.field} className="import-change">{labelOf(i.kind, c.field)}: <del>{shown(i.kind, c.field, c.from)}</del> → <b>{shown(i.kind, c.field, c.to)}</b></span>)
                : Object.entries(r.values).filter(([f, v]) => v !== "" && v !== r.name && f !== "name").map(([f, v]) => `${labelOf(i.kind, f)}: ${shown(i.kind, f, v)}`).join(" · "))}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {n.same ? <button type="button" className="text-button" aria-expanded={same} onClick={() => setSame(!same)}>{same ? "Hide the rows that are already here" : `Show ${plural(n.same, "row that is", "rows that are")} already here`}</button> : null}
      {n.invalid ? <p className="quiet">Rows with a problem are not added. Correct them in the file, and ask the agent to send the list again.</p> : null}
      <div className="form-actions">
        <button type="button" className="button" disabled={!onDecide || busy} onClick={() => window.confirm("Decline this list? Nothing is added.") && void run(null)}>Decline</button>
        <button type="button" className="button button-primary" disabled={!onDecide || busy || !chosen.length} onClick={() => void run(skip)}>{busy ? "One moment…" : total ? `Approve ${plural(chosen.length, "row", "rows")}` : "Nothing to add"}</button>
      </div>
    </section>
  );
}

/** In My Work, while a list from an agent waits for this person. */
export function ImportAlert() {
  const me = useWorkspace().me, may = !!me && isSignedIn() && mayRun("company");
  const [n, setN] = useState(0);
  useEffect(() => { if (may) void askPortal<{ waiting?: number }>("/api/imports?count=1").then((r) => { if ("data" in r && typeof r.data.waiting === "number") setN(r.data.waiting); }); }, [may]);
  if (!n) return null;
  return <p className="queue-more"><Link href="/settings?view=mcp#imports">{plural(n, "list from a file waits", "lists from files wait")} for your approval</Link></p>;
}
