"use client";

import Link from "next/link";
import { useState } from "react";
import type { Case } from "@/data/cases";
import { itemState, STATE_LABELS } from "@/data/cases";
import { useCases } from "@/data/cases-store";
import { changeCommercial } from "@/data/commercial-store";
import { downloadCsv, toCsv } from "@/data/csv";
import { personName, scopeLabel } from "@/data/work";
import { addRows, annexChanges, annexesOf, annexProblems, annexRows, editRow, FON, freezeAnnex, groupsOf, partyName, removeParty, removeRow, ROLE_WORDS, rowProblem, saveParty, setRole, sheetOf, WORK_LIST, type Annex, type AnnexRow, type Party, type Role, type Row, type Sheet } from "@/data/worksheet";
import { Select } from "../select";
import { Area } from "../artists/parts";
import { caseHref, When } from "../cases/parts";
import { PrintButton } from "../print-button";
import { FileLink, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { OPTIONS, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { CommercialPage, useCommercialData } from "./parts";

const GROUPS = WORK_LIST.map((g) => g.group);
const key = (group: string, work: string) => `${group}|${work}`;

export function WorksheetScreen() {
  const d = useCommercialData("Partners & Local Heroes");
  const events = d.scopes.filter((x) => x.id !== "company" && x.id !== "global" && d.can(x.id, "read"));
  const [picked, setPicked] = useState("");
  const scope = events.find((x) => x.id === d.episodeId)?.id ?? events.find((x) => x.id === picked)?.id ?? (events.find((x) => sheetOf(d.s, x.id).rows.length) ?? events[0])?.id ?? "";
  const cases = useCases(d.roleId).filter((c) => c.scope === scope && !c.outcome && ["partner", "local-hero"].includes(c.typeId));
  const [adding, setAdding] = useState(false);
  const [row, setRow] = useState<Row | null>(null);
  const [party, setParty] = useState<Party | null>(null);
  const [freezing, setFreezing] = useState<Party | null>(null);
  const [problem, setProblem] = useState("");
  const x = sheetOf(d.s, scope);
  const canEdit = !!scope && d.can(scope, "edit");
  const place = scopeLabel(d.scopes, scope);
  const open = x.rows.filter((r) => rowProblem(r, x.parties)).length;
  return (
    <CommercialPage title="Responsibilities & drives" needs="Partners & Local Heroes" note="Every line of work at the event, and who does it. Each partner gets a frozen annex with their own lines only."
      action={canEdit ? <div className="inline-actions wrap"><button type="button" className="button button-primary" onClick={() => setAdding(true)}>Add work</button><button type="button" className="button" onClick={() => setParty({ id: "", name: "", caseId: "" })}>Add a partner</button></div> : undefined}>
      {events.some((e) => e.id === d.episodeId) || events.length < 2 ? null : <div className="view-options"><SelectField label="Worksheet for" value={scope} options={events} onChange={setPicked} /></div>}
      <Problem text={problem} />
      <section className="panel" aria-label="Worksheet">
        <header>
          <div><h2>Worksheet, {place}</h2><p>R does the work, C is asked first, I is told. {x.rows.length ? (open ? `${open} of ${x.rows.length} lines are not settled.` : `All ${x.rows.length} lines are settled.`) : ""}</p></div>
          {x.rows.length && d.can(scope, "share") ? <button type="button" className="button button-small" onClick={() => downloadCsv(`${place} responsibilities`, sheetCsv(x))}>Download</button> : null}
        </header>
        {x.rows.length ? (
          <div className="table-scroll tall" tabIndex={0} role="region" aria-label="Lines of work">
            <table className="work-table entry raci worksheet">
              <thead><tr><th scope="col">Work</th>{x.parties.map((p) => <th key={p.id} scope="col">{p.id === FON || !canEdit ? partyName(p) : <button type="button" className="text-button" onClick={() => setParty(p)}>{partyName(p)}<span className="sr-only">, change</span></button>}</th>)}<th scope="col">Note for both</th><th scope="col">Our owner</th></tr></thead>
              {groupsOf(x.rows).map((g) => (
                <tbody key={g}>
                  <tr><th scope="rowgroup" colSpan={x.parties.length + 3} className="group-row">{g}</th></tr>
                  {x.rows.filter((r) => r.group === g).map((r) => {
                    const why = rowProblem(r, x.parties);
                    return (
                      <tr key={r.id}>
                        <th scope="row">{canEdit ? <button type="button" className="text-button" onClick={() => setRow(r)}>{r.work}</button> : r.work}{r.details ? <small>{r.details}</small> : null}{r.decides ? <small>Decides: {r.decides}</small> : null}{why ? <small className="field-error">{why}</small> : null}</th>
                        {x.parties.map((p) => <td key={p.id}>{canEdit ? <Select aria-label={`${r.work}: ${partyName(p)}`} value={r.roles[p.id] ?? ""} onChange={(e) => changeCommercial((s) => setRole(s, scope, r.id, p.id, e.target.value as Role | ""))}><option value="">–</option>{(["R", "C", "I"] as const).map((v) => <option key={v} value={v}>{v}</option>)}</Select> : r.roles[p.id] ?? "–"}</td>)}
                        <td>{r.note || "–"}</td>
                        <td>{r.ownerId ? personName(r.ownerId) : "–"}{r.remark ? <small>Staff only: {r.remark}</small> : null}{r.link ? <small><FileLink link={r.link}>Drive</FileLink></small> : null}</td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        ) : <p className="empty">Nothing here yet.{canEdit ? " Add work from the list, or write your own lines." : ""}</p>}
        <p className="quiet stacked">Owners, staff notes and Drive links never go into an annex.</p>
      </section>
      {x.parties.filter((p) => p.id !== FON).map((p) => <PartyPanel key={p.id} x={x} p={p} c={cases.find((c) => c.id === p.caseId)} place={place} canEdit={canEdit} canFreeze={!!scope && d.can(scope, "approve")} onEdit={() => setParty(p)} onFreeze={() => setFreezing(p)} />)}
      {x.annexes.filter((a) => !x.parties.some((p) => p.id === a.partyId)).map((a) => <section key={`${a.partyId} ${a.n}`} className="panel" aria-label={`${a.name}, annex ${a.n}`}><h2>{a.name}, annex {a.n}</h2><p>Their column was removed later. The annex stays.</p><AnnexCopy a={a} place={place} /></section>)}

      {adding ? <AddWork x={x} onClose={() => setAdding(false)} onSave={(list) => changeCommercial((s) => addRows(s, scope, list))} /> : null}
      {row ? (
        <FormModal title={row.work} initial={{ group: row.group, work: row.work, details: row.details, decides: row.decides, note: row.note, remark: row.remark, ownerId: row.ownerId, link: row.link }} onClose={() => setRow(null)} onSave={(r) => changeCommercial((s) => editRow(s, scope, row.id, r))}>
          {(r, set) => (
            <>
              <h3>In the annex</h3>
              <div className="record-fields two">
                <TextField label="Work" value={r.work} onChange={(work) => set({ work })} />
                <TextField label="Group" list="work-groups" value={r.group} onChange={(group) => set({ group })} />
              </div>
              <datalist id="work-groups">{GROUPS.map((g) => <option key={g} value={g} />)}</datalist>
              <Area label="What exactly is included" rows={2} value={r.details} onChange={(details) => set({ details })} />
              <TextField label="Who decides, when two do it together" value={r.decides} onChange={(decides) => set({ decides })} />
              <Area label="Note for both sides" rows={2} value={r.note} onChange={(note) => set({ note })} />
              <h3>Only for staff</h3>
              <div className="record-fields two">
                <SelectField label="Our owner" value={r.ownerId} empty="Nobody yet" options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
                <FileField label="Drive link" value={r.link} onChange={(link) => set({ link })} />
              </div>
              <Area label="Staff note" rows={2} value={r.remark} onChange={(remark) => set({ remark })} />
              <p><button type="button" className="text-button" onClick={() => { if (window.confirm(`Remove “${row.work}” from the worksheet? Annexes that are already frozen keep it.`)) { changeCommercial((s) => removeRow(s, scope, row.id)); setRow(null); } }}>Remove this line</button></p>
            </>
          )}
        </FormModal>
      ) : null}
      {party ? (
        <FormModal title={party.id ? partyName(party) : "Add a partner"} initial={party} onClose={() => setParty(null)} onSave={(r) => changeCommercial((s) => saveParty(s, cases, scope, r))}>
          {(r, set) => (
            <>
              <SelectField label="Partner or Local Hero" value={r.caseId} empty="Not known yet" options={cases.map((c) => ({ id: c.id, label: `${c.party}, ${c.code}` }))} onChange={(caseId) => set({ caseId, name: cases.find((c) => c.id === caseId)?.party ?? r.name })} />
              <TextField label="Name of the organisation in the annex" value={r.name} onChange={(name) => set({ name })} />
              <p className="quiet">A partner who is not here yet needs a case first. <Link href="/cases?type=partner&new=1">Open a case</Link></p>
              {party.id ? <p><button type="button" className="text-button" onClick={() => { if (window.confirm(`Remove the column of ${partyName(party)} with their choices? Frozen annexes stay.`)) { setProblem(changeCommercial((s) => removeParty(s, scope, party.id))); setParty(null); } }}>Remove this column</button></p> : null}
            </>
          )}
        </FormModal>
      ) : null}
      {freezing ? <Freeze x={x} p={freezing} onClose={() => setFreezing(null)} /> : null}
    </CommercialPage>
  );
}

function sheetCsv(x: Sheet) {
  return toCsv([["Group", "Work", "Details", ...x.parties.map(partyName), "Who decides", "Note for both", "Staff note", "Our owner", "Drive link"],
    ...groupsOf(x.rows).flatMap((g) => x.rows.filter((r) => r.group === g)).map((r) => [r.group, r.work, r.details, ...x.parties.map((p) => r.roles[p.id] ?? ""), r.decides, r.note, r.remark, r.ownerId ? personName(r.ownerId) : "", r.link])]);
}

function PartyPanel({ x, p, c, place, canEdit, canFreeze, onEdit, onFreeze }: { x: Sheet; p: Party; c?: Case; place: string; canEdit: boolean; canFreeze: boolean; onEdit: () => void; onFreeze: () => void }) {
  const annexes = annexesOf(x, p.id);
  const last = annexes.at(-1);
  const rows = annexRows(x, p.id);
  const problems = annexProblems(x, p.id);
  const changes = last ? annexChanges(last.rows, rows) : [];
  const signed = c?.items.find((i) => i.title === "Responsibilities confirmed" || i.title === "Signed agreement");
  const answered = signed?.revisions.at(-1)?.decisions.at(-1);
  return (
    <section className="panel setup" aria-label={partyName(p)}>
      <header>
        <div><h2>{partyName(p)}</h2><p>{rows.length} {rows.length === 1 ? "line" : "lines"}, {rows.filter((r) => r.theirs === "R").length} to do{c ? <> · <Link href={caseHref(c.id)}>{c.code}</Link></> : null}</p></div>
        <span className="inline-actions">{canEdit ? <button type="button" className="text-button" onClick={onEdit}>Change<span className="sr-only"> {partyName(p)}</span></button> : null}{canFreeze && !problems.length && (!last || changes.length || last.name !== p.name) ? <button type="button" className="button button-small" onClick={onFreeze}>Read and freeze annex {annexes.length + 1}<span className="sr-only"> for {partyName(p)}</span></button> : null}</span>
      </header>
      {problems.length ? <div className="returned stacked"><b>Before the {last ? "next" : "first"} annex</b><ul>{problems.slice(0, 5).map((t) => <li key={t}>{t}</li>)}{problems.length > 5 ? <li>And {problems.length - 5} more.</li> : null}</ul></div> : null}
      {last && changes.length ? <p className="stacked">The worksheet changed after annex {last.n}: {changes.join("; ")}. The annex stays as it is.</p> : null}
      {last ? <AnnexCopy a={last} place={place} /> : <p className="quiet stacked">No annex yet.</p>}
      {last && signed ? <p className="stacked">“{signed.title}” in the case: {itemState(signed) === "accepted" && answered && answered.at < last.at ? `accepted before annex ${last.n}. Ask for it again.` : `${STATE_LABELS[itemState(signed)].toLowerCase()}.`}</p> : null}
      {annexes.length > 1 ? <details className="stacked"><summary>Earlier annexes</summary>{annexes.toReversed().slice(1).map((a) => <div key={a.n} className="revision"><AnnexCopy a={a} place={place} /></div>)}</details> : null}
    </section>
  );
}

export const AnnexTable = ({ rows, name }: { rows: AnnexRow[]; name: string }) => (
  <div className="table-scroll" tabIndex={0} role="region" aria-label={`Lines for ${name}`}>
    <table className="work-table entry annex-table">
      <thead><tr><th scope="col">Work</th><th scope="col">FoN</th><th scope="col">{name}</th></tr></thead>
      {groupsOf(rows).map((g) => (
        <tbody key={g}>
          <tr><th scope="rowgroup" colSpan={3} className="group-row">{g}</th></tr>
          {rows.filter((r) => r.group === g).map((r) => <tr key={r.id}><th scope="row">{r.work}{[r.details, r.note, r.decides ? `Decides: ${r.decides}` : "", r.other ? "Another organisation is part of this." : ""].filter(Boolean).map((t) => <small key={t}>{t}</small>)}</th><td>{r.fon ? ROLE_WORDS[r.fon] : "–"}</td><td>{ROLE_WORDS[r.theirs]}</td></tr>)}
        </tbody>
      ))}
    </table>
  </div>
);
export const AnnexCopy = ({ a, place, staff = true }: { a: Pick<Annex, "n" | "name" | "rows" | "at"> & { by?: string }; place: string; staff?: boolean }) => (
  <div data-print="">
    <h3>Annex {a.n}: responsibilities of {a.name}</h3>
    <p className="quiet">Frozen <When at={a.at} />{staff && a.by ? ` by ${personName(a.by)}` : ""}.</p>
    <AnnexTable rows={a.rows} name={a.name} />
    <p><PrintButton about={place} label={`Print or save annex ${a.n} as PDF`} /></p>
  </div>
);

function Freeze({ x, p, onClose }: { x: Sheet; p: Party; onClose: () => void }) {
  // The lines as they were when this opened: a change in another window is then noticed.
  const [rows] = useState(() => annexRows(x, p.id));
  const [seen] = useState(() => annexesOf(x, p.id).length);
  return (
    <FormModal title={`Annex ${seen + 1} for ${p.name}`} saveLabel={`Freeze annex ${seen + 1}`} initial={{}} onClose={onClose} onSave={() => changeCommercial((s, act) => freezeAnnex(s, x.scope, p.id, seen, rows, act))}>
      {() => <><p>{p.name} will read exactly this in the portal. A frozen annex cannot be changed, only followed by a new one. Nothing is signed here.</p><AnnexTable rows={rows} name={p.name} /></>}
    </FormModal>
  );
}

function AddWork({ x, onClose, onSave }: { x: Sheet; onClose: () => void; onSave: (list: { group: string; work: string }[]) => string }) {
  const here = new Set(x.rows.map((r) => key(r.group, r.work).toLowerCase()));
  const [all, setAll] = useState(false);
  return (
    <FormModal title="Add work" saveLabel="Add to the worksheet" initial={{ picked: [] as string[], own: "", group: GROUPS[0] }} onClose={onClose} onSave={(r) => {
      const own = r.own.split("\n").map((t) => t.trim()).filter(Boolean).map((work) => ({ group: r.group, work }));
      return onSave([...WORK_LIST.flatMap((g) => g.items.filter((i) => r.picked.includes(key(g.group, i))).map((work) => ({ group: g.group, work }))), ...own]);
    }}>
      {(r, set) => (
        <>
          <p>This adds the lines only. Nobody gets work until you choose them in the table.</p>
          <div className="picker-start"><button type="button" className="toggle" aria-pressed={!all} onClick={() => setAll(false)}>Usual for a festival</button><button type="button" className="toggle" aria-pressed={all} onClick={() => setAll(true)}>Everything</button></div>
          <div className="picker">{WORK_LIST.filter((g) => all || g.common).map((g) => {
            const free = g.items.filter((i) => !here.has(key(g.group, i).toLowerCase())).map((i) => key(g.group, i));
            const on = free.filter((k) => r.picked.includes(k));
            return (
              <details key={g.group}>
                <summary>{g.group} <span>{on.length} of {free.length} chosen</span></summary>
                {free.length ? <><button type="button" className="text-button" onClick={() => set({ picked: on.length === free.length ? r.picked.filter((k) => !free.includes(k)) : [...new Set([...r.picked, ...free])] })}>{on.length === free.length ? "Clear" : "Choose all"}<span className="sr-only"> in {g.group}</span></button>
                  <div>{free.map((k) => <label key={k} className="check"><input type="checkbox" checked={r.picked.includes(k)} onChange={(e) => set({ picked: e.target.checked ? [...r.picked, k] : r.picked.filter((y) => y !== k) })} /> {k.split("|")[1]}</label>)}</div></> : <p className="quiet">All of these are in the worksheet.</p>}
              </details>
            );
          })}</div>
          <h3>Your own lines</h3>
          <SelectField label="Group" value={r.group} options={GROUPS.map((g) => ({ id: g, label: g }))} onChange={(group) => set({ group })} />
          <Area label="One on each line" rows={3} value={r.own} onChange={(own) => set({ own })} />
        </>
      )}
    </FormModal>
  );
}
