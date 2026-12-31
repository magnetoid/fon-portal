"use client";

import Link from "next/link";
import { useState } from "react";
import { CATEGORIES, DELIVERABLES, SCALES } from "@/data/catalogue";
import { mayChange } from "@/data/me";
import { dueChanges, holderOf, isOurs, missingDependencies, newTasks, taskId, type Pick } from "@/data/setup";
import { addDays, dueLabel, formatDate, personName, type Department } from "@/data/work";
import { addItems, moveDeadlines, useToday, useWork } from "@/data/work-store";
import { Select } from "../select";
import { OPTIONS, SelectField, TextField } from "../work/fields";
import { Modal } from "../work/modal";
import { NewWorkForm } from "../work/new-work";
import { useEpisode } from "./episode-parts";

type Choice = { include?: boolean; ownerId?: string; department?: Department };

export function TasksView() {
  const { episode: e } = useEpisode();
  const work = useWork();
  const today = useToday();
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [filters, setFilters] = useState({ category: "", scale: "3", show: "scope", query: "" });
  const [open, setOpen] = useState<"preview" | "custom" | "dates" | null>(null);
  const [note, setNote] = useState("");

  const existing = new Set(work.map((i) => i.id));
  const rows = DELIVERABLES.map((d) => {
    const holder = holderOf(e, d);
    const made = existing.has(taskId(e.id, d.id));
    const choice = choices[d.id] ?? {};
    return { d, holder, made, inScope: e.scope.includes(d.id), include: !made && (choice.include ?? (e.scope.includes(d.id) && isOurs(holder))), ownerId: choice.ownerId ?? "", department: choice.department ?? d.category.department };
  });
  const picks: Pick[] = rows.filter((r) => r.include).map((r) => ({ id: r.d.id, ownerId: r.ownerId || null, department: r.department }));
  const words = filters.query.toLowerCase().split(/\s+/).filter(Boolean);
  const seen = rows.filter((r) =>
    (filters.show === "all" || (filters.show === "scope" ? r.inScope || r.include : filters.show === "made" ? r.made : r.include)) &&
    (!filters.category || r.d.category.id === filters.category) && r.d.scale <= Number(filters.scale) &&
    words.every((w) => `${r.d.name} ${r.d.category.name} ${r.department}`.toLowerCase().includes(w)));
  const choose = (id: string, change: Choice) => { setNote(""); setChoices({ ...choices, [id]: { ...choices[id], ...change } }); };
  const free = seen.filter((r) => !r.made);
  const moves = dueChanges(work, e).filter((m) => mayChange(m.item));
  const missing = missingDependencies(work, e, picks);

  function generate(button: HTMLElement) {
    addItems(newTasks(work, e, picks));
    setNote(`${picks.length} ${picks.length === 1 ? "task" : "tasks"} created.`);
    setChoices({});
    button.closest("dialog")?.close();
  }

  return (
    <section className="panel">
      <header>
        <p className="quiet">Suggested work, days and order need your review. {e.date ? `Deadlines count back from ${formatDate(e.date, today)}.` : <>Tasks get deadlines when the event date is confirmed in <Link href="/setup?view=scope">Episode scope</Link>.</>}</p>
        <div className="inline-actions">
          <button type="button" className="button" onClick={() => setOpen("custom")}>Add your own task</button>
          <button type="button" className="button button-primary" disabled={!picks.length} onClick={() => setOpen("preview")}>Preview {picks.length} {picks.length === 1 ? "task" : "tasks"}</button>
        </div>
      </header>
      {moves.length ? <div className="save-bar" role="status"><b>The event date changed. {moves.length} {moves.length === 1 ? "deadline" : "deadlines"} can move.</b><button type="button" className="button button-small" onClick={() => setOpen("dates")}>Review deadlines</button></div> : null}
      <p role="status">{note} {note ? <Link href="/projects-tasks">Open Projects &amp; Tasks</Link> : null}</p>
      <div className="view-options">
        <SelectField label="Show" value={filters.show} options={[{ id: "scope", label: "Work in this episode" }, { id: "picked", label: "Selected" }, { id: "made", label: "Already created" }, { id: "all", label: "Everything" }]} onChange={(show) => setFilters({ ...filters, show })} />
        <SelectField label="Category" value={filters.category} empty="All" options={CATEGORIES.map((c) => ({ id: c.id, label: c.name }))} onChange={(category) => setFilters({ ...filters, category })} />
        <SelectField label="Event size, up to" value={filters.scale} options={SCALES.map((s) => ({ id: String(s.id), label: s.label }))} onChange={(scale) => setFilters({ ...filters, scale })} />
        <TextField label="Search" type="search" value={filters.query} onChange={(query) => setFilters({ ...filters, query })} />
      </div>
      {seen.length ? (
        <div className="table-scroll tall" tabIndex={0} role="region" aria-label="Tasks to generate">
          <table className="work-table entry">
            <thead>
              <tr>
                <th scope="col"><input type="checkbox" aria-label="Include all shown" disabled={!free.length} checked={free.length > 0 && free.every((r) => r.include)} onChange={(ev) => { setNote(""); setChoices({ ...choices, ...Object.fromEntries(free.map((r) => [r.d.id, { ...choices[r.d.id], include: ev.target.checked }])) }); }} /></th>
                <th scope="col">Task</th><th scope="col">Department</th><th scope="col">Person</th><th scope="col">State</th>
              </tr>
            </thead>
            <tbody>
              {seen.map(({ d, holder, made, include, ownerId, department }) => (
                <tr key={d.id}>
                  <td><input type="checkbox" aria-label={`Include ${d.name}`} disabled={made} checked={include} onChange={(ev) => choose(d.id, { include: ev.target.checked })} /></td>
                  <th scope="row"><details><summary>{d.name}</summary><ol>{d.category.steps.map((s) => <li key={s}>{s}</li>)}</ol></details></th>
                  <td>{made ? null : <Select aria-label={`Department for ${d.name}`} value={department} onChange={(ev) => choose(d.id, { department: ev.target.value as Department })}>{OPTIONS.department.map((o) => <option key={o.id}>{o.id}</option>)}</Select>}</td>
                  <td>{made ? null : <Select aria-label={`Person for ${d.name}`} value={ownerId} onChange={(ev) => choose(d.id, { ownerId: ev.target.value })}><option value="">Decide later</option>{OPTIONS.people.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</Select>}</td>
                  <td>{made ? <span className="badge badge-done">Created</span> : isOurs(holder) ? "New" : `Held by: ${holder}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="empty">{e.scope.length || filters.show !== "scope" ? "No tasks match." : <>No work is chosen for this episode. Choose it in <Link href="/setup?view=scope">Episode scope</Link>, or show everything.</>}</p>}

      {open === "custom" ? <NewWorkForm type="task" scope={e.id} onClose={() => setOpen(null)} /> : null}
      {open === "preview" ? (
        <Modal label="Preview tasks" onClose={() => setOpen(null)}>
          <h1 className="form-title">{picks.length} new {picks.length === 1 ? "task" : "tasks"} for {e.name}</h1>
          {missing.length ? <><h2>Waiting for work you have not chosen</h2><ul className="warnings">{missing.map((m) => <li key={`${m.task}${m.needs}`}>{m.task} needs “{m.needs}”.</li>)}</ul></> : null}
          <ul className="rows">
            {rows.filter((r) => r.include).map((r) => <li key={r.d.id}><div><b>{r.d.name}</b><small>{r.department} · {r.ownerId ? personName(r.ownerId) : "Person to decide"}</small></div><span>{dueLabel(e.date ? addDays(e.date, r.d.day) : null, today)}</span></li>)}
          </ul>
          <p className="quiet">They go to Projects &amp; Tasks, and to My Work for the people you chose. Tasks that already exist are not touched.</p>
          <div className="form-actions"><button type="button" className="button button-primary" onClick={(ev) => generate(ev.currentTarget)}>Create {picks.length === 1 ? "task" : "tasks"}</button></div>
        </Modal>
      ) : null}
      {open === "dates" ? (
        <Modal label="Review deadlines" onClose={() => setOpen(null)}>
          <h1 className="form-title">New deadlines</h1>
          <p className="quiet">Deadlines that somebody changed by hand, and finished tasks, stay as they are.</p>
          <ul className="rows">{moves.map((m) => <li key={m.item.id}><div><b>{m.item.title}</b></div><span>{dueLabel(m.item.due, today)} → {dueLabel(m.to, today)}</span></li>)}</ul>
          <div className="form-actions"><button type="button" className="button button-primary" onClick={(ev) => { moveDeadlines(moves); ev.currentTarget.closest("dialog")?.close(); }}>Move deadlines</button></div>
        </Modal>
      ) : null}
    </section>
  );
}
