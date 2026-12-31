"use client";

import Link from "next/link";
import { useState } from "react";
import { mayChange } from "@/data/me";
import { addDays, dueLabel, formatDate, isOverdue, personName, scopeLabel, STATUSES, tasksOf, weekOf, type Priority, type Status, type WorkItem, type WorkType } from "@/data/work";
import { useScopes } from "@/data/setup-store";
import { updateWork } from "@/data/work-store";
import { Icon } from "../icon";
import { DateField, OPTIONS, OwnerField, Person, PriorityMark, SelectField, StatusBadge } from "./fields";
import { TakeIt } from "./take-it";
import { WaitNote } from "./waits";
import { recordHref } from "./work-record";

type ViewProps = { items: WorkItem[]; all: WorkItem[]; type: WorkType; today: string; onAdd: (status: Status) => void };

export function Due({ item, today }: { item: Pick<WorkItem, "due" | "status">; today: string }) {
  const late = isOverdue(item, today);
  return <span className={late ? "due due-late" : "due"}>{dueLabel(item.due, today)}{late ? " · overdue" : ""}</span>;
}

const AddButton = ({ type, onClick }: { type: WorkType; onClick: () => void }) => (
  <button type="button" className="add-button" onClick={onClick}><Icon name="plus" size={13} /> Add {type}</button>
);

const RecordLink = ({ item, href }: { item: WorkItem; href?: string }) => (
  <Link href={href ?? recordHref(item.id)} scroll={!!href} className="record-link"><Icon name="page" size={14} /> {item.title}</Link>
);

/** Cards can be dragged between columns. From the keyboard, change the status in the record. */
export function BoardView({ items, all, type, today, onAdd }: ViewProps) {
  const scopes = useScopes();
  const [over, setOver] = useState<Status | null>(null);
  const columns = STATUSES.filter((s) => s.id !== "blocked" || items.some((i) => i.status === "blocked"));
  return (
    <div className="board" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(190px, 1fr))` }} tabIndex={0} role="region" aria-label="Board">
      {columns.map((column) => {
        const cards = items.filter((i) => i.status === column.id);
        return (
          <section
            key={column.id}
            aria-label={column.label}
            className={over === column.id ? "column column-over" : "column"}
            onDragOver={(e) => { e.preventDefault(); setOver(column.id); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              const id = e.dataTransfer.getData("application/x-fon-work");
              if (id) updateWork(id, { status: column.id });
            }}
          >
            <header><StatusBadge status={column.id} /> <span>{cards.length}</span></header>
            {cards.map((item) => (
              <article key={item.id} className="card" draggable={mayChange(item)} onDragStart={(e) => e.dataTransfer.setData("application/x-fon-work", item.id)}>
                <h2><Link href={recordHref(item.id)} scroll={false} draggable={false}>{item.title}</Link></h2>
                <p className="quiet">{scopeLabel(scopes, item.scope)}</p>
                <Person id={item.ownerId} />
                <WaitNote item={item} all={all} today={today} />
                <p className="card-meta">
                  <span className="chip">{item.department}</span>
                  <Icon name="clock" size={14} /> <Due item={item} today={today} /> <PriorityMark priority={item.priority} />
                </p>
                {item.type === "project" ? <CardTasks tasks={tasksOf(all, item.id)} /> : null}
              </article>
            ))}
            <AddButton type={type} onClick={() => onAdd(column.id)} />
          </section>
        );
      })}
    </div>
  );
}

function CardTasks({ tasks }: { tasks: WorkItem[] }) {
  const open = tasks.filter((t) => t.status !== "done");
  if (!tasks.length) return null;
  return (
    <ul className="card-tasks">
      {open.slice(0, 2).map((t) => <li key={t.id}>{t.title}</li>)}
      <li className="quiet">{tasks.length - open.length} of {tasks.length} done</li>
    </ul>
  );
}

export function ListView({ items, type, today, onAdd }: ViewProps) {
  if (!items.length) return <AddButton type={type} onClick={() => onAdd("backlog")} />;
  return STATUSES.filter((s) => items.some((i) => i.status === s.id)).map((status) => {
    const rows = items.filter((i) => i.status === status.id);
    return (
      <section key={status.id} className="list-group" aria-label={status.label}>
        <header><StatusBadge status={status.id} /> <span>{rows.length}</span></header>
        <ul>
          {rows.map((item) => (
            <li key={item.id}>
              <RecordLink item={item} />
              <span className="quiet">{personName(item.ownerId)} · <Due item={item} today={today} /></span>
            </li>
          ))}
        </ul>
        <AddButton type={type} onClick={() => onAdd(status.id)} />
      </section>
    );
  });
}

export function TableView({ items, all, type, today }: ViewProps) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Table">
      <table className="work-table edit-table">
        <thead><tr>{["Name", "Status", "Department", "Owner", "Due", "Priority", type === "project" ? "Tasks done" : "Project"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>
          {items.map((item) => {
            const tasks = tasksOf(all, item.id), mine = mayChange(item);
            return (
              <tr key={item.id}>
                <td><RecordLink item={item} /><WaitNote item={item} all={all} today={today} /></td>
                <td>{mine ? <SelectField label={`Status of ${item.title}`} value={item.status} options={OPTIONS.status} onChange={(v) => updateWork(item.id, { status: v as Status })} /> : <StatusBadge status={item.status} />}</td>
                <td><span className="chip">{item.department}</span></td>
                <td>{mine ? <OwnerField label={`Owner of ${item.title}`} value={item.ownerId} onChange={(ownerId) => updateWork(item.id, { ownerId })} /> : <>{personName(item.ownerId)} <TakeIt item={item} /></>}</td>
                <td>{mine ? <DateField label={`Due date of ${item.title}`} value={item.due} onSave={(due) => updateWork(item.id, { due })} /> : null}{mine && !isOverdue(item, today) ? null : <Due item={item} today={today} />}</td>
                <td>{mine ? <SelectField label={`Priority of ${item.title}`} value={item.priority} options={OPTIONS.priority} onChange={(v) => updateWork(item.id, { priority: v as Priority })} /> : item.priority}</td>
                <td>{type === "project" ? `${tasks.filter((t) => t.status === "done").length} of ${tasks.length}` : all.find((p) => p.id === item.projectId)?.title ?? "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** `href` leads somewhere else than the task window, for a page that has its own record. */
export function TimelineView({ items, today, href }: Pick<ViewProps, "items" | "today"> & { href?: (id: string) => string }) {
  const [offset, setOffset] = useState(0);
  if (!today) return null;
  const week = weekOf(addDays(today, offset * 7));
  const rows = items.filter((i) => i.due && i.due >= week[0] && i.due <= week[6]);
  const undated = items.filter((i) => !i.due);
  return (
    <>
      <div className="timeline-bar">
        <h2 aria-live="polite">{formatDate(week[0], today)} – {formatDate(week[6], today)}</h2>
        <button type="button" className="toggle" onClick={() => setOffset(0)} disabled={!offset}>This week</button>
        <button type="button" className="toggle" aria-label="Previous week" onClick={() => setOffset(offset - 1)}>‹</button>
        <button type="button" className="toggle" aria-label="Next week" onClick={() => setOffset(offset + 1)}>›</button>
      </div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Timeline">
        <table className="timeline">
          <thead><tr><th scope="col">Due</th>{week.map((d) => <th key={d} scope="col" aria-current={d === today ? "date" : undefined}>{formatDate(d)}</th>)}</tr></thead>
          <tbody>
            {rows.map((item) => (
              <tr key={item.id}>
                <th scope="row"><RecordLink item={item} href={href?.(item.id)} /></th>
                {week.map((d) => <td key={d}>{d === item.due ? <StatusBadge status={item.status} /> : null}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length ? null : <p className="empty">Nothing is due this week.</p>}
      {undated.length ? (
        <section className="list-group" aria-label="No date">
          <header><b>No date</b> <span>{undated.length}</span></header>
          <ul>{undated.map((item) => <li key={item.id}><RecordLink item={item} href={href?.(item.id)} /><span className="quiet">{personName(item.ownerId)}</span></li>)}</ul>
        </section>
      ) : null}
    </>
  );
}
