"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { DELIVERABLES } from "@/data/catalogue";
import { RACI, raciKey } from "@/data/setup";
import { Select } from "../select";
import { HolderFields, RightsTable, useEpisode } from "./episode-parts";

export function ResponsibilitiesView() {
  const { episode: e, save } = useEpisode();
  const [party, setParty] = useState("");
  const rows = DELIVERABLES.filter((d) => e.scope.includes(d.id));
  const name = party.trim();
  function add(event: FormEvent) {
    event.preventDefault();
    if (!name || e.parties.some((p) => p.toLowerCase() === name.toLowerCase())) return;
    save({ parties: [...e.parties, name] });
    setParty("");
  }
  function assign(id: string, p: string, value: string) {
    const raci = { ...e.raci };
    if (value) raci[raciKey(id, p)] = value as "R" | "C" | "I";
    else delete raci[raciKey(id, p)];
    save({ raci });
  }
  function remove(p: string) {
    if (!window.confirm(`Remove ${p} and its choices?`)) return;
    save({ parties: e.parties.filter((x) => x !== p), raci: Object.fromEntries(Object.entries(e.raci).filter(([key]) => key.slice(key.indexOf("|") + 1) !== p)) });
  }
  return (
    <>
      <section className="panel">
        <h2>Who holds each function</h2>
        <p>This decides which work the task generator suggests. It gives nobody access: that is set in <Link href="/settings?view=roles">Roles &amp; permissions</Link>.</p>
        <HolderFields episode={e} set={save} />
      </section>
      <section className="panel">
        <h2>Revenue rights</h2>
        <p>The budget uses these. A blank share means all of it when FoN holds the right, and none otherwise.</p>
        <RightsTable episode={e} set={save} />
      </section>
      <section className="panel">
        <header>
          <div><h2>Responsibility matrix</h2><p>R does the work, C is asked first, I is told. Blank means not agreed.</p></div>
          <form className="inline-form" onSubmit={add}><input aria-label="New organisation" placeholder="Organisation…" value={party} onChange={(ev) => setParty(ev.target.value)} /><button className="button" disabled={!name}>Add column</button></form>
        </header>
        {rows.length ? (
          <div className="table-scroll tall" tabIndex={0} role="region" aria-label="Responsibility matrix">
            <table className="work-table entry raci">
              <thead><tr><th scope="col">Work</th>{e.parties.map((p) => <th key={p} scope="col">{p} {p === "FoN" ? null : <button type="button" className="text-button" aria-label={`Remove ${p}`} onClick={() => remove(p)}>Remove</button>}</th>)}</tr></thead>
              <tbody>
                {rows.map((d) => {
                  const doing = e.parties.filter((p) => e.raci[raciKey(d.id, p)] === "R").length;
                  return (
                    <tr key={d.id}>
                      <th scope="row">{d.name}{doing > 1 ? <small className="field-error">{doing} do this work. Choose one.</small> : null}</th>
                      {e.parties.map((p) => <td key={p}><Select aria-label={`${d.name}: ${p}`} value={e.raci[raciKey(d.id, p)] ?? ""} onChange={(ev) => assign(d.id, p, ev.target.value)}><option value=""></option>{RACI.map((r) => <option key={r.id}>{r.id}</option>)}</Select></td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="empty">No work is chosen yet. Choose it in <Link href="/setup?view=scope">Episode scope</Link>.</p>}
      </section>
    </>
  );
}
