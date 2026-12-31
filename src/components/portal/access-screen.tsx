"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { mayUseCase } from "@/data/cases-store";
import { arrivalList, arrivalOf, CASE_OF, contactOf, endAccess, invite, inviteAgain, planOf, PORTAL_ROLES, recordOf, recordsFor, roleLabel, SECTIONS, setSections, STATE_LABEL, stateOf, writeArrival, type Access, type InviteInput, type Role, type Section, type State } from "@/data/portal";
import { isSignedIn } from "@/data/me";
import { isSharedId } from "@/data/numbering";
import { changePortal, resetPortal, usePortalData } from "@/data/portal-store";
import type { Right } from "@/data/settings";
import { useAccess, useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, personName, scopeLabel, type Scope } from "@/data/work";
import { useToday } from "@/data/work-store";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { dateText, FileLink, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { SelectField, TextField } from "../work/fields";
import { LinkDialog } from "./link-dialog";
import { useWorkspace } from "../workspace";

const COLOUR: Record<State, string> = { invited: "review", expired: "blocked", active: "done", ended: "" };
const STATES = (Object.keys(STATE_LABEL) as State[]).map((id) => ({ id, label: STATE_LABEL[id] }));
type Data = ReturnType<typeof usePortalData>;
type Form = { kind: "new" } | { kind: "end" | "parts" | "link"; access: Access } | null;

export function AccessScreen() {
  const query = useSearchParams();
  const { roleId, episodeId, setRoleId, setGuestId } = useWorkspace();
  const { grants } = useSettings();
  const scopes = useScopes();
  const today = useToday();
  const d = usePortalData();
  const [role, setRole] = useState("");
  const [state, setState] = useState("");
  const [text, setText] = useState("");
  const [form, setForm] = useState<Form>(null);
  const [problem, setProblem] = useState("");
  const asked = query.get("episode") ?? "";
  // A link from My Work points to one episode, also when the top bar shows another one.
  const shown = scopes.some((s) => s.id === asked) ? asked : episodeId;
  const may = (a: { role: Role; scope: Scope }, right: Right) => mayUseCase(grants, roleId, { typeId: CASE_OF[a.role], scope: a.scope }, right);
  const rows = d.portal.accesses.filter((a) => inEpisode(a, shown) && may(a, "read"))
    .map((a) => ({ a, contact: contactOf(d.portal, a), record: recordOf(d, a), state: stateOf(a, today) }))
    .filter((r) => (!role || r.a.role === role) && (state ? r.state === state : r.state !== "ended") && `${r.contact.name} ${r.contact.email} ${r.record?.title ?? ""}`.toLowerCase().includes(text.trim().toLowerCase()))
    .sort((x, y) => x.contact.name.localeCompare(y.contact.name));
  const mayInvite = scopes.some((s) => PORTAL_ROLES.some((r) => may({ role: r.id, scope: s.id }, "edit")));
  const events = scopes.filter((s) => s.id !== "company" && inEpisode({ scope: s.id }, shown) && (arrivalOf(d.portal, s.id) || planOf(d.cases, s.id) || arrivalList(d, s.id).length));
  return (
    <div className="work">
      <div className="page-heading">
        <div><h1>Outside access</h1><p>Who outside FoN may open a portal, and what they see there.</p></div>
        {mayInvite ? <button type="button" className="button button-primary" onClick={() => setForm({ kind: "new" })}>Invite a person</button> : null}
      </div>
      <div className="view-options">
        <SelectField label="Role" value={role} empty="Everyone" options={PORTAL_ROLES} onChange={setRole} />
        <SelectField label="State" value={state} empty="With access" options={STATES} onChange={setState} />
        <TextField label="Search" type="search" placeholder="Name, email or work" value={text} onChange={setText} />
      </div>
      <Problem text={problem} />
      {rows.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="People with access">
          <table className="work-table entry">
            <thead><tr>{["Person", "Sees", "State", "Actions"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{rows.map(({ a, contact, record, state: now }) => {
              const last = a.invitations.at(-1)!;
              const edit = may(a, "edit");
              return (
                <tr key={a.id}>
                  <th scope="row">{contact.name}<small>{contact.email}</small></th>
                  <td>{record?.title ?? "The work no longer exists"}<small>{roleLabel(a.role)} · {scopeLabel(scopes, a.scope)}</small>{a.sections.length ? <small>Only {SECTIONS.filter((s) => a.sections.includes(s.id)).map((s) => s.label.toLowerCase()).join("; ")}</small> : null}</td>
                  <td>
                    <span className={`badge badge-${COLOUR[now]}`}>{STATE_LABEL[now]}</span>
                    <small>{a.ended ? a.ended.reason : a.activated ? <>Since <When at={a.activated} /></> : `Invitation ${last.n}, until ${dateText(last.until)}`}</small>
                    {!a.ended && record?.closed ? <small className="due-late">The work is finished</small> : null}
                  </td>
                  <td>{a.ended ? "–" : (
                    <div className="row-actions">
                      <Link href={`/portal?open=${a.id}${now === "active" ? "" : `&invitation=${last.n}`}`} onClick={() => { setRoleId(a.role); setGuestId(a.contactId); }}>{now === "active" ? "See their portal" : "See the invitation"}</Link>
                      {edit && now !== "expired" && isSignedIn() && isSharedId(a.id) ? <button type="button" className="text-button" onClick={() => setForm({ kind: "link", access: a })}>{now === "active" ? "New password link" : "Get the link"}</button> : null}
                      {edit && now !== "active" ? <button type="button" className="text-button" onClick={() => setProblem(changePortal(d, (x, act) => inviteAgain(x.portal, a.id, today, act)))}>New invitation</button> : null}
                      {edit && a.role === "artist" ? <button type="button" className="text-button" onClick={() => setForm({ kind: "parts", access: a })}>Choose parts</button> : null}
                      {edit ? <button type="button" className="text-button" onClick={() => setForm({ kind: "end", access: a })}>End access</button> : null}
                    </div>
                  )}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      ) : <p className="empty">Nobody matches.</p>}
      {events.map((e) => <ArrivalPanel key={e.id} d={d} scope={e.id} label={e.label} />)}
      {form?.kind === "new" ? <InviteForm d={d} scope={shown} today={today} may={may} onClose={() => setForm(null)} /> : null}
      {form?.kind === "link" ? <LinkDialog access={form.access} name={contactOf(d.portal, form.access).name} onClose={() => setForm(null)} /> : null}
      {form?.kind === "end" ? (
        <FormModal title={`End access for ${contactOf(d.portal, form.access).name}`} saveLabel="End access" initial={{ reason: "" }} onClose={() => setForm(null)} onSave={(r) => changePortal(d, (x, act) => endAccess(x.portal, form.access.id, r.reason, act))}>
          {(r, set) => <><p>They can no longer open this work, also not from an old link. What they sent stays in the record. Their other access stays.</p><Area label="Why it ends" value={r.reason} onChange={(reason) => set({ reason })} /></>}
        </FormModal>
      ) : null}
      {form?.kind === "parts" ? (
        <FormModal title={`What ${contactOf(d.portal, form.access).name} sees`} initial={{ sections: form.access.sections }} onClose={() => setForm(null)} onSave={(r) => changePortal(d, (x) => setSections(x.portal, form.access.id, r.sections))}>
          {(r, set) => <Parts value={r.sections} onChange={(sections) => set({ sections })} />}
        </FormModal>
      ) : null}
      <p className="sample-note">
        {isSignedIn() ? "No email is sent yet. Get the link of each invitation and send it yourself. People without a link are samples in this browser only." : "Sample people with invented names, saved in this browser only. No email is sent, and the preview protects nothing until there is a login."}{" "}
        <button type="button" className="text-button" onClick={() => window.confirm("Remove your changes to outside access and bring back the samples?") && resetPortal()}>Reset outside access</button>
      </p>
    </div>
  );
}

function Parts({ value, onChange }: { value: Section[]; onChange: (v: Section[]) => void }) {
  return (
    <fieldset className="cost"><legend>Parts they see. Choose none to show everything.</legend>
      {SECTIONS.map((s) => <label key={s.id} className="check"><input type="checkbox" checked={value.includes(s.id)} onChange={(e) => onChange(e.target.checked ? [...value, s.id] : value.filter((x) => x !== s.id))} /> {s.label}</label>)}
    </fieldset>
  );
}

function InviteForm({ d, scope, today, may, onClose }: { d: Data; scope: string; today: string; may: (a: { role: Role; scope: Scope }, right: Right) => boolean; onClose: () => void }) {
  const scopes = useScopes();
  const roles = (s: string) => PORTAL_ROLES.filter((r) => may({ role: r.id, scope: s }, "edit"));
  const places = scopes.filter((s) => roles(s.id).length);
  const first = places.find((s) => s.id === scope) ?? places[0];
  const initial: InviteInput = { name: "", email: "", role: roles(first.id)[0].id, scope: first.id, ref: "", sections: [] };
  return (
    <FormModal title="Invite a person" saveLabel="Create the invitation" initial={initial} onClose={onClose} onSave={(r) => changePortal(d, (x, act) => invite(x, r, today, act))}>
      {(r, set) => {
        const records = recordsFor(d, r.role, r.scope);
        const pick = (ref: string) => { const x = records.find((y) => y.id === ref); set({ ref, name: x?.name ?? "", email: x?.email ?? "" }); };
        return (
          <>
            <div className="record-fields two">
              <SelectField label="Episode" value={r.scope} options={places} onChange={(s) => set({ scope: s, ref: "", role: roles(s).some((x) => x.id === r.role) ? r.role : roles(s)[0].id })} />
              <SelectField label="Role" value={r.role} options={roles(r.scope)} onChange={(x) => set({ role: x as Role, ref: "", sections: [] })} />
              <SelectField label="What they see" value={r.ref} empty={records.length ? "Choose" : "Nothing open here"} options={records} onChange={pick} />
              <TextField label="Name" value={r.name} onChange={(name) => set({ name })} />
              <TextField label="Email" type="email" value={r.email} readOnly={r.role === "candidate"} onChange={(email) => set({ email })} />
            </div>
            {r.role === "artist" ? <Parts value={r.sections} onChange={(sections) => set({ sections })} /> : null}
            <p className="quiet stacked">The invitation works once, for 7 days. The same email is the same person and gets one more place to switch to.</p>
          </>
        );
      }}
    </FormModal>
  );
}

function ArrivalPanel({ d, scope, label }: { d: Data; scope: Scope; label: string }) {
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  const [writing, setWriting] = useState(false);
  const last = arrivalOf(d.portal, scope);
  const plan = planOf(d.cases, scope);
  const list = arrivalList(d, scope);
  const moved = !!last && last.plan !== (plan?.key ?? "");
  if (!may("Readiness & documents", scope, "read")) return null;
  return (
    <section className="panel setup-gap" aria-label={`Arrival, ${label}`}>
      <h2>How to arrive at {label}</h2>
      {last ? <><p className="day-sheet">{last.text}</p><p className="quiet stacked">Version {last.n}, {personName(last.by)}, <When at={last.at} /></p></> : <p className="quiet stacked">Nothing written yet.</p>}
      <p className="stacked">{plan ? <><b>Venue plan, version {plan.n}.</b> {plan.text} <FileLink link={plan.link}>Open the plan</FileLink></> : "The Local Hero has no accepted venue plan yet."}</p>
      {moved ? <p className="returned">The venue plan changed after this text. Everybody was asked to confirm again. Check that the text is still right.</p> : null}
      {last && list.length ? <ul className="rows">{list.map((x) => <li key={x.access.id}><div><b>{x.contact.name}</b><small>{roleLabel(x.access.role)}</small></div>{x.at ? <span className="badge badge-done">Confirmed</span> : <span className="badge badge-review">Not confirmed</span>}</li>)}</ul> : null}
      {may("Readiness & documents", scope, "edit") ? <div className="inline-actions wrap"><button type="button" className="button button-small" onClick={() => setWriting(true)}>{last ? "Change the instructions" : "Write the instructions"}</button></div> : null}
      {writing ? (
        <FormModal title={`How to arrive at ${label}`} saveLabel={`Issue version ${(last?.n ?? 0) + 1}`} initial={{ text: last?.text ?? "" }} onClose={() => setWriting(false)} onSave={(r) => changePortal(d, (x, act) => writeArrival(x, scope, last?.n ?? 0, r.text, act))}>
          {(r, set) => <><Area label="Entrance, desk, vehicles and who to call" rows={5} value={r.text} onChange={(text) => set({ text })} /><p className="quiet stacked">Crew, suppliers, artists and the Local Hero confirm every new version. The accepted venue plan is added by itself.</p></>}
        </FormModal>
      ) : null}
    </section>
  );
}
