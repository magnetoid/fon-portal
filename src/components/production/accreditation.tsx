"use client";

import { useState } from "react";
import { downloadCsv, toCsv } from "@/data/csv";
import { changeProduction } from "@/data/production-store";
import { batchCsv, correctPass, decidePass, emptyZone, exportBatch, gateCsv, gateList, namesToAdd, nominate, passZones, quotaUsed, recordAnswer, replacePass, rowsToExport, saveCategory, saveOrganisation, saveZone, type Category, type Nomination, type Organisation, type PassState, type Zone } from "@/data/site";
import { formatDate, personName } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { PrintButton } from "../print-button";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, SelectField, TextField } from "../work/fields";
import { Badge, ProductionPage, useProductionData, type ProductionData } from "./parts";

const FN = "Accreditation planning";
const STATE: Record<PassState, [string, string]> = { submitted: ["To review", "review"], returned: ["Changes asked", "blocked"], approved: ["Approved", "done"], revoked: ["Ended", ""] };
const TABS = [["passes", "Passes"], ["gates", "Gate list"], ["zones", "Zones and categories"], ["organisations", "Organisations"], ["provider", "Provider"]] as const;
type Tab = (typeof TABS)[number][0];

export function AccreditationScreen() {
  const d = useProductionData(FN);
  const [tab, setTab] = useState<Tab>("passes");
  return (
    <ProductionPage title={FN} note="Who may enter which zone. The provider prints the passes and runs the gates." needs={FN}>
      {d.picker ? <div className="view-options">{d.picker}</div> : null}
      <div className="view-tabs" role="group" aria-label="Show">{TABS.map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}</div>
      <div className="setup">{tab === "passes" ? <Passes key={d.scope} d={d} /> : tab === "gates" ? <Gates d={d} /> : tab === "zones" ? <Zones d={d} /> : tab === "organisations" ? <Organisations d={d} /> : <Provider d={d} />}</div>
    </ProductionPage>
  );
}

const organisationsOf = (d: ProductionData) => d.s.organisations.filter((o) => o.scope === d.scope);

type PassForm = "add" | { replace: Nomination } | { correct: Nomination } | { decide: Nomination; to: "returned" | "revoked" };
function Passes({ d }: { d: ProductionData }) {
  const { s, canEdit, canApprove } = d;
  const orgs = organisationsOf(d);
  const [org, setOrg] = useState("");
  const [state, setState] = useState("");
  const [form, setForm] = useState<PassForm | null>(null);
  const [problem, setProblem] = useState("");
  const nameOf = (id: string) => orgs.find((o) => o.id === id)!.name;
  const list = s.nominations.filter((n) => orgs.some((o) => o.id === n.organisationId) && (!org || n.organisationId === org) && (!state || n.state === state));
  return (
    <section className="panel" aria-label="Passes">
      <header><div><h2>Passes</h2><p>Enter names only. Passports and photos go straight to the provider.</p></div>{canEdit && orgs.length ? <button type="button" className="button button-small button-primary" onClick={() => setForm("add")}>Add people</button> : null}</header>
      <div className="view-options"><SelectField label="Organisation" value={org} empty="All" options={orgs.map((o) => ({ id: o.id, label: o.name }))} onChange={setOrg} /><SelectField label="Status" value={state} empty="All" options={Object.entries(STATE).map(([id, [label]]) => ({ id, label }))} onChange={setState} /></div>
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      {list.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="People">
          <table className="work-table entry">
            <thead><tr>{["Name", "Organisation", "Status", "Zones", ""].map((t, i) => <th key={i} scope="col">{t}</th>)}</tr></thead>
            <tbody>{list.map((n) => (
              <tr key={n.id}>
                <th scope="row">{n.name}<small>{n.role}</small></th><td>{nameOf(n.organisationId)}</td>
                <td><Badge colour={STATE[n.state][1]}>{STATE[n.state][0]}</Badge>{n.note ? <small>{n.note}</small> : null}{n.replaces ? <small>Instead of {s.nominations.find((x) => x.id === n.replaces)?.name}</small> : null}</td>
                <td>{passZones(s, n).map((z) => <small key={z.zone.id} className={z.state === "rejected" ? "loss" : undefined}>{z.zone.name}, {formatDate(z.zone.date)}: {z.text}</small>)}</td>
                <td><div className="row-actions">
                  {canApprove && n.state === "submitted" ? <><button type="button" className="text-button" aria-label={`Approve ${n.name}`} onClick={() => setProblem(changeProduction((x) => decidePass(x, n.id, n.version, "approved", "")))}>Approve</button><button type="button" className="text-button" aria-label={`Return ${n.name}`} onClick={() => setForm({ decide: n, to: "returned" })}>Return</button></> : null}
                  {canEdit && n.state !== "revoked" ? <button type="button" className="text-button" aria-label={`Correct ${n.name}`} onClick={() => setForm({ correct: n })}>Correct</button> : null}
                  {canApprove && n.state === "approved" ? <button type="button" className="text-button" aria-label={`Replace ${n.name}`} onClick={() => setForm({ replace: n })}>Replace</button> : null}
                  {canApprove && n.state === "approved" ? <button type="button" className="text-button" aria-label={`End the pass of ${n.name}`} onClick={() => setForm({ decide: n, to: "revoked" })}>End</button> : null}
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="empty">{orgs.length ? "Nobody here." : "Add zones, categories and organisations first."}</p>}
      {form === "add" ? (
        <FormModal title="Add people" saveLabel="Send for review" initial={{ organisationId: org || orgs[0].id, names: "", role: "" }} onClose={() => setForm(null)} onSave={(r) => changeProduction((x) => nominate(x, r.organisationId, r.names, r.role))}>
          {(r, set) => {
            const { fresh, doubled } = namesToAdd(s, r.organisationId, r.names);
            const left = orgs.find((o) => o.id === r.organisationId)!.quota - quotaUsed(s, r.organisationId);
            return <><div className="record-fields two"><SelectField label="Organisation" value={r.organisationId} options={orgs.map((o) => ({ id: o.id, label: o.name }))} onChange={(organisationId) => set({ organisationId })} /><TextField label="Role" value={r.role} onChange={(role) => set({ role })} /></div><Area label="Full names, one on each line" rows={6} value={r.names} onChange={(names) => set({ names })} /><p className={fresh.length > left ? "field-error" : "quiet"}>{fresh.length} new {fresh.length === 1 ? "name" : "names"}{doubled ? `, ${doubled} already sent or doubled` : ""}. {left} {left === 1 ? "pass is" : "passes are"} left for this organisation.</p></>;
          }}
        </FormModal>
      ) : form && "replace" in form ? (
        <FormModal title={`Somebody instead of ${form.replace.name}`} saveLabel="Replace" initial={{ name: "", role: form.replace.role, reason: "" }} onClose={() => setForm(null)} onSave={(r) => changeProduction((x) => replacePass(x, form.replace.id, form.replace.version, r, r.reason))}>
          {(r, set) => <><p>The pass of {form.replace.name} ends now, and the gate list says no at once. The new person is reviewed like everybody else. Send the next file to the provider right away.</p><div className="record-fields two"><TextField label="Full name" value={r.name} onChange={(name) => set({ name })} /><TextField label="Role" value={r.role} onChange={(role) => set({ role })} /></div><Area label="Why somebody else comes" value={r.reason} onChange={(reason) => set({ reason })} /></>}
        </FormModal>
      ) : form && "correct" in form ? (
        <FormModal title={`Correct ${form.correct.name}`} saveLabel="Send for review" initial={{ name: form.correct.name, role: form.correct.role }} onClose={() => setForm(null)} onSave={(r) => changeProduction((x) => correctPass(x, form.correct.id, r))}>
          {(r, set) => <><p>A corrected name is reviewed again. Only what changed goes to the provider.</p><div className="record-fields two"><TextField label="Full name" value={r.name} onChange={(name) => set({ name })} /><TextField label="Role" value={r.role} onChange={(role) => set({ role })} /></div></>}
        </FormModal>
      ) : form ? (
        <FormModal title={form.to === "returned" ? `Return ${form.decide.name}` : `End the pass of ${form.decide.name}`} saveLabel={form.to === "returned" ? "Return" : "End pass"} initial={{ note: "" }} onClose={() => setForm(null)} onSave={(r) => changeProduction((x) => decidePass(x, form.decide.id, form.decide.version, form.to, r.note))}>
          {(r, set) => <>{form.to === "revoked" ? <p>The pass still opens gates until the provider confirms the removal. Send the next file right away.</p> : null}<Area label={form.to === "returned" ? "What should change" : "Why it ends"} value={r.note} onChange={(note) => set({ note })} /></>}
        </FormModal>
      ) : null}
    </section>
  );
}

const ANSWER = { yes: ["Let in", "done"], ask: ["Ask the office", "review"], no: ["Do not let in", "blocked"] } as const;
/** What the people at one gate need for their shift. */
function Gates({ d }: { d: ProductionData }) {
  const all = gateList(d.s, d.scope);
  const [where, setWhere] = useState("");
  const [name, setName] = useState("");
  const places = [...new Map(all.map((r) => [`${r.zone.date} ${r.zone.gate}`, `${formatDate(r.zone.date)}, ${r.zone.gate || "no gate"}`]))].map(([id, label]) => ({ id, label }));
  const place = places.find((p) => p.id === where) ?? places[0];
  const mine = all.filter((r) => `${r.zone.date} ${r.zone.gate}` === place?.id);
  const list = mine.filter((r) => r.name.toLowerCase().includes(name.trim().toLowerCase()));
  if (!place) return <p className="empty">No pass is approved yet, so there is no list for the gates.</p>;
  return (
    <section className="panel" aria-label="Gate list">
      <header><div><h2>Gate list</h2><p>For the people at the gate. A pass that ended or was replaced says no at once, also before the provider removes it.</p></div>{d.may(FN, d.scope, "share") ? <button type="button" className="button button-small" onClick={() => downloadCsv(`gate list ${place.label}`, toCsv(gateCsv(mine)))}>Download this gate</button> : null}</header>
      <div className="view-options"><SelectField label="Day and gate" value={place.id} options={places} onChange={setWhere} /><TextField label="Find a name" type="search" value={name} onChange={setName} /></div>
      <div id="gate-list">
        <h3>{place.label}</h3>
        {list.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="Names at this gate"><table className="work-table entry"><thead><tr>{["Name", "Organisation", "Zone", "Answer"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
          <tbody>{list.map((r) => <tr key={r.key}><th scope="row">{r.name}<small>{r.role}</small></th><td>{r.organisation}</td><td>{r.zone.name}</td><td><Badge colour={ANSWER[r.answer][1]}>{ANSWER[r.answer][0]}</Badge><small>{r.text}</small></td></tr>)}</tbody></table></div> : <p className="empty">Nobody with this name is on the list.</p>}
      </div>
      <p><PrintButton target="gate-list" label="Print this gate" about={d.episode?.name ?? ""} /></p>
    </section>
  );
}

function Zones({ d }: { d: ProductionData }) {
  const { s, scope, canEdit } = d;
  const [zone, setZone] = useState<Zone | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const zones = s.zones.filter((z) => z.scope === scope);
  const categories = s.categories.filter((c) => c.scope === scope);
  return (
    <>
      <section className="panel" aria-label="Zones">
        <header><div><h2>Zones</h2><p>One zone on one day, with its gate.</p></div>{canEdit ? <button type="button" className="button button-small" onClick={() => setZone({ ...emptyZone(scope), date: d.episode?.date ?? zones[0]?.date ?? "" })}>Add a zone</button> : null}</header>
        {zones.length ? <ul className="rows">{zones.map((z) => <li key={z.id}><div><b>{z.name}, {formatDate(z.date)}</b><small>{[z.gate, z.collection ? `passes at ${z.collection}${z.hours ? `, ${z.hours}` : ""}` : "", z.contact ? `contact: ${z.contact}` : ""].filter(Boolean).join(" · ")}</small>{z.requirements ? <small>{z.requirements}</small> : null}</div>{canEdit ? <button type="button" className="text-button" aria-label={`Edit ${z.name}`} onClick={() => setZone(z)}>Edit</button> : null}</li>)}</ul> : <p className="empty">No zones yet.</p>}
      </section>
      <section className="panel" aria-label="Categories">
        <header><div><h2>Categories</h2><p>A change counts for the next reviews. Approved passes keep their zones.</p></div>{canEdit && zones.length ? <button type="button" className="button button-small" onClick={() => setCategory({ id: "", scope, name: "", zoneIds: [] })}>Add a category</button> : null}</header>
        {categories.length ? (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Zones of each category">
            <table className="work-table entry">
              <thead><tr><th scope="col">Category</th>{zones.map((z) => <th key={z.id} scope="col">{z.name}<small>{formatDate(z.date)}</small></th>)}<th scope="col"><span className="sr-only">Change</span></th></tr></thead>
              <tbody>{categories.map((c) => <tr key={c.id}><th scope="row">{c.name}</th>{zones.map((z) => <td key={z.id}>{c.zoneIds.includes(z.id) ? "Yes" : "–"}</td>)}<td>{canEdit ? <button type="button" className="text-button" aria-label={`Edit ${c.name}`} onClick={() => setCategory(c)}>Edit</button> : null}</td></tr>)}</tbody>
            </table>
          </div>
        ) : <p className="empty">No categories yet.</p>}
      </section>
      {zone ? (
        <FormModal title={zone.id ? `Edit ${zone.name}` : "Add a zone"} initial={zone} onClose={() => setZone(null)} onSave={(r) => changeProduction((x) => saveZone(x, r))}>
          {(r, set) => <><div className="record-fields two"><TextField label="Zone" value={r.name} onChange={(name) => set({ name })} /><DateField label="Day" value={r.date || null} onSave={(date) => set({ date: date ?? "" })} /><TextField label="Gate" value={r.gate} onChange={(gate) => set({ gate })} /><TextField label="Where passes are collected" value={r.collection} onChange={(collection) => set({ collection })} /><TextField label="Collection hours" value={r.hours} onChange={(hours) => set({ hours })} /><TextField label="Contact on site" value={r.contact} onChange={(contact) => set({ contact })} /></div><Area label="What people have to bring" value={r.requirements} onChange={(requirements) => set({ requirements })} /></>}
        </FormModal>
      ) : null}
      {category ? (
        <FormModal title={category.id ? `Edit ${category.name}` : "Add a category"} initial={category} onClose={() => setCategory(null)} onSave={(r) => changeProduction((x) => saveCategory(x, r))}>
          {(r, set) => <><TextField label="Category" value={r.name} onChange={(name) => set({ name })} /><fieldset className="checks stacked plain"><legend>May enter</legend>{zones.map((z) => <label key={z.id} className="check"><input type="checkbox" checked={r.zoneIds.includes(z.id)} onChange={(e) => set({ zoneIds: e.target.checked ? [...r.zoneIds, z.id] : r.zoneIds.filter((id) => id !== z.id) })} /> {z.name}, {formatDate(z.date)}</label>)}</fieldset></>}
        </FormModal>
      ) : null}
    </>
  );
}

function Organisations({ d }: { d: ProductionData }) {
  const { s, scope, canEdit } = d;
  const [editing, setEditing] = useState<Organisation | null>(null);
  const categories = s.categories.filter((c) => c.scope === scope).map((c) => ({ id: c.id, label: c.name }));
  const list = organisationsOf(d);
  return (
    <section className="panel" aria-label="Organisations">
      <header><div><h2>Organisations</h2><p>Each one has a category and a number of passes.</p></div>{canEdit && categories.length ? <button type="button" className="button button-small" onClick={() => setEditing({ id: "", scope, name: "", contact: "", categoryId: categories[0].id, quota: 0 })}>Add an organisation</button> : null}</header>
      {list.length ? <ul className="rows">{list.map((o) => <li key={o.id}><div><b>{o.name}</b><small>{categories.find((c) => c.id === o.categoryId)?.label}{o.contact ? ` · ${o.contact}` : ""}</small></div><span>{quotaUsed(s, o.id)} of {o.quota} approved</span>{canEdit ? <button type="button" className="text-button" aria-label={`Edit ${o.name}`} onClick={() => setEditing(o)}>Edit</button> : null}</li>)}</ul> : <p className="empty">{categories.length ? "No organisations yet." : "Add a category first."}</p>}
      {editing ? (
        <FormModal title={editing.id ? `Edit ${editing.name}` : "Add an organisation"} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeProduction((x) => saveOrganisation(x, r))}>
          {(r, set) => <div className="record-fields two"><TextField label="Organisation" value={r.name} onChange={(name) => set({ name })} /><TextField label="Contact" value={r.contact} onChange={(contact) => set({ contact })} /><SelectField label="Category" value={r.categoryId} options={categories} onChange={(categoryId) => set({ categoryId })} /><NumberField label="Number of passes" min={0} value={r.quota} onChange={(n) => set({ quota: n ?? 0 })} /></div>}
        </FormModal>
      ) : null}
    </section>
  );
}

function Provider({ d }: { d: ProductionData }) {
  const { s, scope } = d;
  const [rejecting, setRejecting] = useState<{ batchId: string; key: string; name: string } | null>(null);
  const [problem, setProblem] = useState("");
  const rows = rowsToExport(s, scope);
  const batches = s.batches.filter((b) => b.scope === scope).toReversed();
  const may = d.may(FN, scope, "share");
  const accept = (batchId: string, keys: string[]) => setProblem(changeProduction((x) => recordAnswer(x, batchId, keys, "accepted", "")));
  return (
    <>
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      <section className="panel" aria-label="Next file">
        <header><div><h2>Next file</h2><p>{rows.length ? "Only what the provider does not have yet." : "The provider already has everything that is approved."}</p></div>{may && rows.length ? <button type="button" className="button button-small button-primary" onClick={() => setProblem(changeProduction((x, act) => exportBatch(x, scope, act)))}>Make a file with {rows.length} {rows.length === 1 ? "row" : "rows"}</button> : null}</header>
        {rows.length ? <ul className="rows">{rows.map((r) => <li key={r.key}><div><b>{r.name}</b><small>{r.organisation} · {r.zone}, {formatDate(r.date)}</small></div><Badge colour={r.action === "revoke" ? "blocked" : "in-progress"}>{r.action === "revoke" ? "Remove" : "Issue"}</Badge></li>)}</ul> : null}
      </section>
      {batches.map((b) => {
        const open = b.rows.filter((r) => r.answer === "waiting");
        return (
          <section key={b.id} className="panel" aria-label={b.code}>
            <header><div><h2>{b.code}, {b.rows.length} {b.rows.length === 1 ? "row" : "rows"}</h2><p>Made <When at={b.at} /> by {personName(b.by)}</p></div>{open.length ? <Badge colour="review">{open.length} without an answer</Badge> : <Badge colour="done">Answered</Badge>}</header>
            <div className="inline-actions wrap">{may ? <button type="button" className="button button-small" onClick={() => downloadCsv(b.code, toCsv(batchCsv(b)))}>Download CSV</button> : null}{may && open.length ? <button type="button" className="button button-small" onClick={() => accept(b.id, open.map((r) => r.key))}>The provider accepted {open.length === b.rows.length ? "all" : "the rest"}</button> : null}</div>
            <ul className="rows">{b.rows.map((r) => <li key={r.key}><div><b>{r.name}</b><small>{r.action === "revoke" ? "Remove from" : "Issue for"} {r.zone}, {formatDate(r.date)}</small>{r.reason ? <small className="loss">{r.reason}</small> : null}</div>{r.answer !== "waiting" ? <Badge colour={r.answer === "accepted" ? "done" : "blocked"}>{r.answer === "accepted" ? "Accepted" : "Rejected"}</Badge> : may ? <div className="row-actions"><button type="button" className="text-button" aria-label={`Accepted: ${r.name}, ${r.zone}`} onClick={() => accept(b.id, [r.key])}>Accepted</button><button type="button" className="text-button" aria-label={`Rejected: ${r.name}, ${r.zone}`} onClick={() => setRejecting({ batchId: b.id, key: r.key, name: r.name })}>Rejected</button></div> : <Badge colour="review">Waiting</Badge>}</li>)}</ul>
          </section>
        );
      })}
      <p className="quiet">Printing, handing out and scanning happen at the provider. They will show here once a provider is connected.</p>
      {rejecting ? (
        <FormModal title={`Rejected: ${rejecting.name}`} initial={{ reason: "" }} onClose={() => setRejecting(null)} onSave={(r) => changeProduction((x) => recordAnswer(x, rejecting.batchId, [rejecting.key], "rejected", r.reason))}>
          {(r, set) => <Area label="Reason from the provider" value={r.reason} onChange={(reason) => set({ reason })} />}
        </FormModal>
      ) : null}
    </>
  );
}
