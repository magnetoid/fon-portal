"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type DragEvent } from "react";
import { addPerson, changePerson, checkPlace, inChart, leaveChart, newPerson, placeIn, setPlace, under, type People, type Person, type Place } from "@/data/people";
import { changePeople, usePeople, usePeopleAccess } from "@/data/people-store";
import { useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID, scopeLabel } from "@/data/work";
import { FormModal } from "../settings/form-modal";
import { InlineText, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { WaitsHere } from "../shared/waits-here";
import { useHiringSteps } from "./my-steps";
import { PeoplePage, TeamCard } from "./parts";
import { Avatar } from "./photo";

const DRAG = "application/x-fon-person";
const ZOOM = [50, 65, 80, 100, 120];

export function DirectoryScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const people = usePeople();
  const scopes = useScopes();
  const { roleId, episodeId } = useWorkspace();
  const steps = useHiringSteps(roleId, episodeId, "");
  const mine = useHiringSteps(roleId, episodeId, CURRENT_PERSON_ID).length;
  const may = usePeopleAccess(roleId);
  const readable = scopes.filter((s) => may("People & organisation", s.id, "read"));
  const [scope, setScope] = useState("company");
  const [adding, setAdding] = useState<Place | null>(null);
  const view = params.get("view") === "list" ? "list" : "chart";
  const selected = people.find((p) => p.id === params.get("person"));
  const canEdit = may("People & organisation", scope, "edit");
  const open = (change: { view?: string; person?: string }) => {
    const next = { view, person: selected?.id ?? "", ...change };
    router.replace(`/directory?view=${next.view}${next.person ? `&person=${encodeURIComponent(next.person)}` : ""}`, { scroll: false });
  };
  const start = (managerId: string | null, assistant = false) => setAdding({ scope, managerId, assistant });
  return (
    <PeoplePage title="People & organisation" note="Who reports to whom. Permissions are in Settings and do not change here." needs="People & organisation"
      action={canEdit ? <button type="button" className="button button-primary" onClick={() => start(null)}>Add person</button> : undefined}>
      {may("Crew & freelancers", scope, "read") || steps.length ? <WaitsHere steps={steps} mine={mine} /> : null}
      <div className="view-options">
        <div className="view-tabs" role="group" aria-label="Show">{[["chart", "Chart"], ["list", "Directory"]].map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => open({ view: id })}>{label}</button>)}</div>
        <SelectField label="Reporting in" value={scope} options={readable} onChange={setScope} />
      </div>
      <div className={selected ? "org with-person" : "org"}>
        {view === "chart" ? <Chart people={people} scope={scope} selected={selected?.id} canEdit={canEdit} /> : <List people={people} scope={scope} onSelect={(person) => open({ person })} />}
        {selected ? <Details key={`${selected.id} ${scope}`} person={selected} people={people} scope={scope} canEdit={canEdit} onAdd={start} onClose={() => open({ person: "" })} /> : null}
      </div>
      {adding ? <AddForm people={people} place={adding} onClose={() => setAdding(null)} onAdded={(person) => open({ person })} /> : null}
    </PeoplePage>
  );
}

function Chart({ people, scope, selected, canEdit }: { people: People; scope: string; selected?: string; canEdit: boolean }) {
  const [zoom, setZoom] = useState(2);
  const [closed, setClosed] = useState<string[]>([]);
  const [move, setMove] = useState<{ id: string; to: string } | null>(null);
  const [problem, setProblem] = useState("");
  const name = (id: string) => people.find((p) => p.id === id)?.name;
  function drop(event: DragEvent, to: string) {
    event.preventDefault();
    const dragged = event.dataTransfer.getData(DRAG);
    if (!dragged || dragged === to) return;
    const failed = checkPlace(people, dragged, { scope, managerId: to, assistant: false });
    setProblem(failed);
    setMove(failed ? null : { id: dragged, to });
  }
  const node = (p: Person) => {
    const reports = under(people, p.id, scope);
    const hidden = closed.includes(p.id);
    const assistant = placeIn(p, scope)!.assistant;
    return (
      <li key={p.id} className={assistant ? "assistant-node" : undefined}>
        <div className="node" data-selected={p.id === selected || undefined} draggable={canEdit} onDragStart={(e) => e.dataTransfer.setData(DRAG, p.id)}
          onDragOver={canEdit ? (e) => e.dataTransfer.types.includes(DRAG) && e.preventDefault() : undefined} onDrop={canEdit ? (e) => drop(e, p.id) : undefined}>
          {p.id === selected && canEdit ? <InlineText label="Name in the chart" value={p.name} required onSave={(next) => setProblem(changePeople((all) => changePerson(all, p.id, { name: next })))} />
            : <Link href={`/directory?person=${encodeURIComponent(p.id)}`} replace scroll={false} draggable={false} className="node-name"><Avatar person={p} /><span><b>{p.name}</b><small>{assistant ? "Assistant" : p.vacant ? "Open position" : p.title}</small></span></Link>}
          {reports.length ? <button type="button" className="text-button node-more" aria-expanded={!hidden} onClick={() => setClosed(hidden ? closed.filter((x) => x !== p.id) : [...closed, p.id])}>{hidden ? `Show ${reports.length}` : "Hide"}<span className="sr-only"> people under {p.name}</span></button> : null}
        </div>
        {reports.length && !hidden ? <ul>{reports.map(node)}</ul> : null}
      </li>
    );
  };
  const top = under(people, null, scope);
  return (
    <section className="chart" aria-label="Chart">
      <div className="chart-tools">
        <button type="button" className="button button-small" disabled={!zoom} onClick={() => setZoom(zoom - 1)}>Zoom out</button>
        <span>{ZOOM[zoom]}%</span>
        <button type="button" className="button button-small" disabled={zoom === ZOOM.length - 1} onClick={() => setZoom(zoom + 1)}>Zoom in</button>
        {canEdit ? <span className="quiet">Drag a card onto a manager, or select it and use “Reports to”.</span> : null}
      </div>
      {move ? (
        <p className="move-note" role="status">
          <span><b>{name(move.id)}</b> will report to <b>{name(move.to)}</b>. Permissions stay as they are.</span>
          <button type="button" className="button button-small button-primary" onClick={() => { setProblem(changePeople((all) => setPlace(all, move.id, { scope, managerId: move.to, assistant: false }))); setMove(null); }}>Move</button>
          <button type="button" className="text-button" onClick={() => setMove(null)}>Cancel</button>
        </p>
      ) : null}
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      {top.length ? <div className="chart-area" tabIndex={0} role="region" aria-label="Reporting lines"><ul className="tree" style={{ zoom: ZOOM[zoom] / 100 }}>{top.map(node)}</ul></div> : <p className="empty">Nobody has a place here yet.</p>}
    </section>
  );
}

function List({ people, scope, onSelect }: { people: People; scope: string; onSelect: (id: string) => void }) {
  const { teams } = useSettings();
  const [query, setQuery] = useState("");
  const [teamId, setTeamId] = useState("");
  const team = (id: string) => teams.find((t) => t.id === id)?.name ?? "";
  const shown = inChart(people, scope).filter((p) => (!teamId || p.teamId === teamId) && `${p.name} ${p.title} ${team(p.teamId)}`.toLowerCase().includes(query.trim().toLowerCase())).toSorted((a, b) => a.name.localeCompare(b.name));
  return (
    <section aria-label="Directory">
      <div className="view-options">
        <TextField label="Search" type="search" placeholder="Name, title or team" value={query} onChange={setQuery} />
        <SelectField label="Team" value={teamId} empty="All teams" options={teams.map((t) => ({ id: t.id, label: t.name }))} onChange={setTeamId} />
      </div>
      {shown.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="People">
          <table className="work-table entry">
            <thead><tr>{["Name", "Team", "Reports to", "Time zone"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{shown.map((p) => {
              const place = placeIn(p, scope)!;
              return <tr key={p.id}><th scope="row"><button type="button" className="text-button" onClick={() => onSelect(p.id)}>{p.name}</button><small>{p.vacant ? "Open position" : p.title}</small></th><td>{team(p.teamId) || "–"}</td><td>{people.find((x) => x.id === place.managerId)?.name ?? "–"}{place.assistant ? <small>Assistant</small> : null}</td><td>{p.zone || "–"}</td></tr>;
            })}</tbody>
          </table>
        </div>
      ) : <p className="empty">Nobody matches.</p>}
    </section>
  );
}

function Details({ person, people, scope, canEdit, onAdd, onClose }: { person: Person; people: People; scope: string; canEdit: boolean; onAdd: (managerId: string, assistant?: boolean) => void; onClose: () => void }) {
  const { teams } = useSettings();
  const scopes = useScopes();
  const [problem, setProblem] = useState("");
  const place = placeIn(person, scope);
  const run = (change: (all: People) => People | string) => setProblem(changePeople(change));
  const others = person.places.filter((x) => x.scope !== scope);
  const teamOptions = teams.map((t) => ({ id: t.id, label: t.name }));
  return (
    <aside className="panel person-panel" aria-label={person.name}>
      <button type="button" className="text-button" onClick={onClose}>Close</button>
      <TeamCard person={person} team={teams.find((t) => t.id === person.teamId)?.name ?? ""} />
      <h3>{scopeLabel(scopes, scope)}</h3>
      {place ? (
        <fieldset className="plain" disabled={!canEdit}>
          <SelectField label="Reports to" value={place.managerId ?? ""} empty="Nobody, top of the chart" options={inChart(people, scope).filter((p) => p.id !== person.id).map((p) => ({ id: p.id, label: p.name }))} onChange={(id) => run((all) => setPlace(all, person.id, { ...place, managerId: id || null, assistant: id ? place.assistant : false }))} />
          <label className="check"><input type="checkbox" checked={place.assistant} onChange={(e) => run((all) => setPlace(all, person.id, { ...place, assistant: e.target.checked }))} /> Assistant, leads nobody</label>
          <SelectField label="Team" value={person.teamId} empty="No team" options={teamOptions} onChange={(teamId) => run((all) => changePerson(all, person.id, { teamId }))} />
          <TextField label="Title" value={person.title} onChange={(title) => run((all) => all.map((p) => (p.id === person.id ? { ...p, title } : p)))} />
          <label className="check"><input type="checkbox" checked={person.vacant} onChange={(e) => run((all) => changePerson(all, person.id, { vacant: e.target.checked }))} /> Open position, nobody holds it</label>
        </fieldset>
      ) : <p className="quiet">Has no place here.</p>}
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      {canEdit ? (
        <div className="inline-actions">
          {place ? (
            <>
              {place.assistant ? null : <><button type="button" className="button button-small" onClick={() => onAdd(person.id)}>Add under</button><button type="button" className="button button-small" onClick={() => onAdd(person.id, true)}>Add assistant</button></>}
              <button type="button" className="text-button" onClick={() => run((all) => leaveChart(all, person.id, scope))}>Remove from this chart</button>
            </>
          ) : <button type="button" className="button button-small" onClick={() => run((all) => setPlace(all, person.id, { scope, managerId: null, assistant: false }))}>Add to {scopeLabel(scopes, scope)}</button>}
        </div>
      ) : null}
      <h3>Also in</h3>
      {others.length ? <ul className="rows">{others.map((x) => <li key={x.scope}><div><b>{scopeLabel(scopes, x.scope)}</b><small>{x.managerId ? `Reports to ${people.find((p) => p.id === x.managerId)?.name ?? "somebody removed"}` : "Top of the chart"}</small></div></li>)}</ul> : <p className="quiet">No other place.</p>}
    </aside>
  );
}

function AddForm({ people, place, onAdded, onClose }: { people: People; place: Place; onAdded: (id: string) => void; onClose: () => void }) {
  const { teams } = useSettings();
  const lead = people.find((p) => p.id === place.managerId);
  return (
    <FormModal title={place.assistant ? "New assistant" : "New person"} saveLabel="Add" initial={{ ...newPerson(""), teamId: lead?.teamId ?? "", managerId: place.managerId ?? "" }} onClose={onClose} onSave={({ managerId, ...input }) => {
      const id = crypto.randomUUID();
      const failed = changePeople((all) => addPerson(all, { ...input, id }, { ...place, managerId: managerId || null }));
      if (failed) return failed;
      onAdded(id);
    }}>
      {(r, set) => (
        <>
          <TextField label={r.vacant ? "Position" : "Name"} value={r.name} onChange={(name) => set({ name })} />
          <label className="check"><input type="checkbox" checked={r.vacant} onChange={(e) => set({ vacant: e.target.checked })} /> Open position, nobody holds it yet</label>
          <div className="record-fields stacked">
            <TextField label="Title" value={r.title} onChange={(title) => set({ title })} />
            <SelectField label="Team" value={r.teamId} empty="No team" options={teams.map((t) => ({ id: t.id, label: t.name }))} onChange={(teamId) => set({ teamId })} />
            <SelectField label={place.assistant ? "Helps" : "Reports to"} value={r.managerId} empty="Nobody, top of the chart" options={inChart(people, place.scope).map((p) => ({ id: p.id, label: p.name }))} onChange={(managerId) => set({ managerId })} />
          </div>
          <p className="quiet stacked">This adds a card to the chart. An account and its permissions are made in Settings.</p>
        </>
      )}
    </FormModal>
  );
}
