"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import type { Case } from "@/data/cases";
import { useCases } from "@/data/cases-store";
import { downloadCsv, toCsv } from "@/data/csv";
import { candidateOf, crewCases, decideHours, enterHours, hoursRows, newShiftId, readiness, removeShift, saveShift, workedHours, workerOn, type Hiring, type Hours, type HoursInput, type Shift } from "@/data/hiring";
import { changeHiring, useHiring, usePeopleAccess } from "@/data/people-store";
import { useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { formatDate, inEpisode, scopeLabel } from "@/data/work";
import { caseHref } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { NumberField, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { HiringView, NewRoleButton } from "./hiring";
import { PeoplePage } from "./parts";

const TABS = [{ id: "roster", label: "Roster" }, { id: "coverage", label: "Coverage" }, { id: "hours", label: "Hours" }, { id: "contacts", label: "Contacts" }, { id: "hiring", label: "Hiring" }];
const clock = (local: string) => local.slice(11);
const span = (s: Pick<Shift, "start" | "end">) => `${clock(s.start)}–${clock(s.end)}${s.end.slice(0, 10) > s.start.slice(0, 10) ? " next day" : ""}`;

export function CrewScreen() {
  const params = useSearchParams();
  const { roleId, episodeId } = useWorkspace();
  const may = usePeopleAccess(roleId);
  const h = useHiring();
  const cases = useCases(roleId);
  const tab = TABS.find((t) => t.id === params.get("view"))?.id ?? "roster";
  const shifts = h.shifts.filter((s) => inEpisode(s, episodeId) && may("Crew & freelancers", s.scope, "read")).toSorted((a, b) => a.start.localeCompare(b.start));
  const props = { h, cases, shifts };
  return (
    <PeoplePage title="Crew & freelancers" note="Open roles, people on shift and their hours." needs="Crew & freelancers" action={<NewRoleButton />}>
      <nav className="setup-nav crew-nav" aria-label="Crew">{TABS.map((t) => <Link key={t.id} href={`/crew?view=${t.id}`} aria-current={t.id === tab ? "page" : undefined}>{t.label}</Link>)}</nav>
      {tab === "roster" ? <Roster {...props} /> : tab === "coverage" ? <Coverage {...props} /> : tab === "hours" ? <HoursView {...props} /> : tab === "contacts" ? <Contacts h={h} cases={cases} /> : <HiringView roleParam={params.get("role") ?? ""} applicationParam={params.get("application") ?? ""} />}
    </PeoplePage>
  );
}
type Props = { h: Hiring; cases: Case[]; shifts: Shift[] };

function useTeams() {
  const { teams } = useSettings();
  return { options: teams.map((t) => ({ id: t.id, label: t.name })), name: (id: string) => teams.find((t) => t.id === id)?.name ?? "–" };
}

function Roster({ h, cases, shifts }: Props) {
  const { roleId, episodeId } = useWorkspace();
  const may = usePeopleAccess(roleId);
  const scopes = useScopes();
  const teams = useTeams();
  const { defaults } = useSettings();
  const [team, setTeam] = useState("");
  const [site, setSite] = useState("");
  const [day, setDay] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Shift | null>(null);
  const editable = scopes.filter((s) => s.id !== "company" && may("Crew & freelancers", s.id, "edit"));
  const sites = [...new Set(shifts.map((s) => s.worksite).filter(Boolean))].map((s) => ({ id: s, label: s }));
  const shown = shifts.filter((s) => (!team || s.teamId === team) && (!site || s.worksite === site) && (!day || (s.start.slice(0, 10) <= day && s.end.slice(0, 10) >= day)) && (!open || !workerOn(s, cases)));
  const first = editable.find((s) => s.id === episodeId) ?? editable.at(-1);
  return (
    <>
      <div className="view-options">
        <SelectField label="Team" value={team} empty="All teams" options={teams.options} onChange={setTeam} />
        <SelectField label="Worksite" value={site} empty="All worksites" options={sites} onChange={setSite} />
        <TextField label="Day" type="date" value={day} onChange={setDay} />
        <label className="check"><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} /> Without a person</label>
        {first ? <button type="button" className="button push" onClick={() => setEditing({ id: newShiftId(h), scope: first.id, role: "", teamId: "production", worksite: "", start: "", end: "", zone: defaults.timeZone, caseId: null })}>Add shift</button> : null}
      </div>
      {shown.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Roster">
          <table className="work-table entry">
            <thead><tr>{["Role", "Person", "Day", "Local time", "Worksite", "Ready"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
            <tbody>{shown.map((s) => {
              const worker = workerOn(s, cases);
              const missing = worker ? readiness(worker, h).filter((r) => !r.done && r.label !== "Access").map((r) => r.label) : [];
              return (
                <tr key={s.id}>
                  <th scope="row">{editable.some((x) => x.id === s.scope) ? <button type="button" className="text-button" onClick={() => setEditing(s)}>{s.role}</button> : s.role}<small>{teams.name(s.teamId)} · {scopeLabel(scopes, s.scope)}</small></th>
                  <td>{worker ? <Link href={caseHref(worker.id)}>{worker.party}</Link> : <span className="badge badge-blocked">Nobody yet</span>}</td>
                  <td>{formatDate(s.start.slice(0, 10))} {s.start.slice(0, 4)}</td><td>{span(s)}</td><td>{s.worksite || "–"}</td>
                  <td>{worker ? (missing.length ? <>Missing<small>{missing.join(", ")}</small></> : <span className="badge badge-done">Ready</span>) : "–"}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      ) : <p className="empty">No shifts match.</p>}
      {editing ? <ShiftForm h={h} cases={cases} shift={editing} scopes={editable} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

function ShiftForm({ h, cases, shift, scopes, onClose }: { h: Hiring; cases: Case[]; shift: Shift; scopes: { id: string; label: string }[]; onClose: () => void }) {
  const teams = useTeams();
  const known = h.shifts.some((s) => s.id === shift.id);
  const workers = (scope: string) => crewCases(cases, scope).filter((c) => !c.outcome || c.id === shift.caseId).map((c) => ({ id: c.id, label: c.contact ? `${c.party}, ${c.contact}` : c.party }));
  const [problem, setProblem] = useState("");
  return (
    <FormModal title={known ? "Shift" : "New shift"} initial={shift} saveLabel="Save shift" onClose={onClose} onSave={(s) => changeHiring((now, _act, all) => saveShift(now, all, known ? s : { ...s, id: newShiftId(now) }))}>
      {(s, set) => (
        <>
          <TextField label="Role" value={s.role} onChange={(role) => set({ role })} />
          <div className="record-fields two stacked">
            <SelectField label="Episode" value={s.scope} options={scopes} onChange={(scope) => set({ scope, caseId: null })} />
            <SelectField label="Team" value={s.teamId} options={teams.options} onChange={(teamId) => set({ teamId })} />
            <TextField label="Starts, local time" type="datetime-local" value={s.start} onChange={(start) => set({ start, end: s.end || start })} />
            <TextField label="Ends, local time" type="datetime-local" value={s.end} onChange={(end) => set({ end })} />
            <TextField label="Worksite" value={s.worksite} onChange={(worksite) => set({ worksite })} />
            <SelectField label="Person" value={s.caseId ?? ""} empty="Nobody yet" options={workers(s.scope)} onChange={(caseId) => set({ caseId: caseId || null })} />
          </div>
          <p className="quiet stacked">Times are in {s.zone}. Only people with an accepted offer or a contract in this episode are listed.</p>
          {known ? <button type="button" className="text-button stacked" onClick={() => { const failed = window.confirm("Remove this shift?") ? changeHiring((now) => removeShift(now, s.id)) : null; if (failed === null) return; if (failed) setProblem(failed); else onClose(); }}>Remove shift</button> : null}
          {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        </>
      )}
    </FormModal>
  );
}

function Coverage({ cases, shifts }: Props) {
  const scopes = useScopes();
  const groups = Object.values(Object.groupBy(shifts, (s) => `${s.start.slice(0, 10)}|${s.scope}|${s.role}`)).map((list) => ({ s: list![0], needed: list!.length, filled: list!.filter((s) => workerOn(s, cases)).length }));
  const missing = groups.reduce((n, g) => n + g.needed - g.filled, 0);
  if (!groups.length) return <p className="empty">No shifts yet.</p>;
  return (
    <>
      <p>{missing ? `${missing} of ${shifts.length} shifts have nobody yet.` : "Every shift has a person."}</p>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Coverage">
        <table className="work-table entry">
          <thead><tr>{["Day", "Role", "Covered"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
          <tbody>{groups.map(({ s, needed, filled }) => (
            <tr key={s.id}><th scope="row">{formatDate(s.start.slice(0, 10))} {s.start.slice(0, 4)}<small>{scopeLabel(scopes, s.scope)}</small></th><td>{s.role}</td>
              <td><span className="progress"><progress aria-label="Shifts with a person" value={filled} max={needed} /><span>{filled} of {needed}</span></span></td></tr>
          ))}</tbody>
        </table>
      </div>
    </>
  );
}

const HOURS_BADGE: Record<Hours["state"], [string, string]> = { submitted: ["review", "To approve"], approved: ["done", "Approved"], returned: ["blocked", "Returned"] };
function HoursView({ h, cases, shifts }: Props) {
  const { roleId, episodeId } = useWorkspace();
  const may = usePeopleAccess(roleId);
  const [editing, setEditing] = useState<Shift | null>(null);
  const [returning, setReturning] = useState<Hours | null>(null);
  const [problem, setProblem] = useState("");
  const rows = shifts.filter((s) => workerOn(s, cases) || h.hours.some((x) => x.shiftId === s.id));
  const scopes = useScopes();
  const visible = episodeId === "all" ? scopes.map((s) => s.id) : [episodeId];
  // The file has fees, so it needs the financial right in every episode it covers.
  const mayExport = visible.every((s) => may("Crew & freelancers", s, "finance"));
  const approved = h.hours.some((x) => x.state === "approved" && shifts.some((s) => s.id === x.shiftId));
  const start = (s: Shift): HoursInput => { const x = h.hours.find((y) => y.shiftId === s.id); return x ? { start: x.start, end: x.end, pause: x.pause, expenses: x.expenses, receipt: x.receipt, note: x.note } : { start: s.start, end: s.end, pause: 0, expenses: 0, receipt: "", note: "" }; };
  return (
    <>
      <div className="view-options">
        <p className="quiet">One record for each shift. A correction replaces it, so nobody is paid twice.</p>
        {mayExport ? <button type="button" className="button push" disabled={!approved} onClick={() => downloadCsv("approved-hours", toCsv(hoursRows(h, cases, episodeId)))}>Download approved hours</button> : null}
      </div>
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      {rows.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Hours">
          <table className="work-table entry">
            <thead><tr>{["Person", "Shift", "Worked", "Expenses", "State", "Actions"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
            <tbody>{rows.map((s) => {
              const x = h.hours.find((y) => y.shiftId === s.id);
              const person = cases.find((c) => c.id === (x?.caseId ?? s.caseId))?.party ?? "Unknown person";
              return (
                <tr key={s.id}>
                  <th scope="row">{person}<small>{s.role}</small></th><td>{formatDate(s.start.slice(0, 10))}, {span(s)}</td>
                  <td>{x ? <>{workedHours(x, s.zone)} h<small>{span(x)}{x.pause ? `, ${x.pause} min break` : ""}</small></> : "–"}</td>
                  <td>{x?.expenses ? <a href={x.receipt} target="_blank" rel="noreferrer">€{x.expenses}</a> : "–"}</td>
                  <td>{x ? <><span className={`badge badge-${HOURS_BADGE[x.state][0]}`}>{HOURS_BADGE[x.state][1]}</span>{x.reason ? <small>{x.reason}</small> : null}</> : "Not entered"}</td>
                  <td><div className="row-actions">
                    {x?.state !== "approved" && may("Crew & freelancers", s.scope, "edit") && workerOn(s, cases) ? <button type="button" className="text-button" onClick={() => setEditing(s)}>{x ? "Correct" : "Enter hours"}</button> : null}
                    {x?.state === "submitted" && may("Crew & freelancers", s.scope, "approve") ? <button type="button" className="text-button" onClick={() => setProblem(changeHiring((now) => decideHours(now, s.id, x.version, "approved", "")))}>Approve</button> : null}
                    {x && x.state !== "returned" && may("Crew & freelancers", s.scope, "approve") ? <button type="button" className="text-button" onClick={() => setReturning(x)}>Return</button> : null}
                  </div></td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      ) : <p className="empty">Nobody is on a shift yet.</p>}
      {editing ? (
        <FormModal title="Worked hours" initial={start(editing)} saveLabel="Send for approval" onClose={() => setEditing(null)} onSave={(input) => changeHiring((now, act, all) => enterHours(now, all, editing.id, input, act))}>
          {(r, set) => (
            <div className="record-fields two">
              <TextField label="Started, local time" type="datetime-local" value={r.start} onChange={(v) => set({ start: v })} />
              <TextField label="Ended, local time" type="datetime-local" value={r.end} onChange={(end) => set({ end })} />
              <NumberField label="Breaks, minutes" min={0} value={r.pause} onChange={(pause) => set({ pause: pause ?? 0 })} />
              <NumberField label="Expenses, EUR" min={0} step="0.01" value={r.expenses} onChange={(expenses) => set({ expenses: expenses ?? 0 })} />
              <TextField label="Link to the receipt" placeholder="https://" value={r.receipt} onChange={(receipt) => set({ receipt })} />
              <TextField label="Note" value={r.note} onChange={(note) => set({ note })} />
            </div>
          )}
        </FormModal>
      ) : null}
      {returning ? (
        <FormModal title="Return these hours" initial={{ reason: "" }} saveLabel="Return" onClose={() => setReturning(null)} onSave={(r) => changeHiring((now) => decideHours(now, returning.shiftId, returning.version, "returned", r.reason))}>
          {(r, set) => <TextField label="What needs to change" value={r.reason} onChange={(reason) => set({ reason })} />}
        </FormModal>
      ) : null}
    </>
  );
}

function Contacts({ h, cases }: { h: Hiring; cases: Case[] }) {
  const { episodeId } = useWorkspace();
  const scopes = useScopes();
  const rows = crewCases(cases).filter((c) => !c.outcome && inEpisode(c, episodeId)).map((c) => { const a = h.applications.find((x) => x.caseId === c.id && x.stage === "hired"); return { c, person: a && candidateOf(h, a) }; });
  if (!rows.length) return <p className="empty">Nobody has an agreement here yet.</p>;
  return (
    <ul className="rows">{rows.map(({ c, person }) => (
      <li key={c.id}><div><Link href={caseHref(c.id)}><b>{c.party}</b></Link><small>{c.contact ? `${c.contact} · ` : ""}{scopeLabel(scopes, c.scope)}</small></div>
        {person ? <><a href={`mailto:${person.email}`}>{person.email}</a>{person.phone ? <span>{person.phone}</span> : null}</> : <span className="quiet">No contact details here</span>}</li>
    ))}</ul>
  );
}
