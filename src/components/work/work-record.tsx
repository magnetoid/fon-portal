"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { linkText } from "@/data/files";
import { rememberRecord } from "@/data/last-opened-store";
import { mayChange, NOT_YOURS } from "@/data/me";
import { safeLink, scopeLabel, tasksOf, type Department, type Priority, type Status, type WorkItem } from "@/data/work";
import { addWork, moveWork, updateWork, useWork } from "@/data/work-store";
import { useScopes } from "@/data/setup-store";
import { Icon } from "../icon";
import { TaskFiles } from "../media/in-place";
import { Comments } from "./comments";
import { DateField, InlineText, OPTIONS, OwnerField, SelectField, StatusBadge } from "./fields";
import { UploadButton } from "./file-field";
import { History } from "./history";
import { Modal } from "./modal";
import { TakeIt } from "./take-it";
import { Waits } from "./waits";

export const recordHref = (id: string) => ({ query: { record: id } });

/** Shows the record named in the address, over whichever screen is open. */
export function WorkRecord() {
  const id = useSearchParams().get("record");
  const pathname = usePathname();
  const router = useRouter();
  const items = useWork();
  const item = items.find((i) => i.id === id);
  const found = item?.id;
  useEffect(() => { if (found) rememberRecord("work", found); }, [found]);
  if (!id) return null;
  return (
    <Modal label={item?.title ?? "Record not available"} onClose={() => router.push(pathname, { scroll: false })}>
      {item ? <Record key={item.id} item={item} items={items} /> : (
        <div className="notice">
          <h1>Record not available</h1>
          <p>It may have been removed, or this link belongs to another browser.</p>
        </div>
      )}
    </Modal>
  );
}

function Record({ item, items }: { item: WorkItem; items: WorkItem[] }) {
  const scopes = useScopes();
  const project = items.find((i) => i.id === item.projectId);
  const [oldTitle, setOldTitle] = useState("");
  const mine = mayChange(item);
  const change = (patch: Parameters<typeof updateWork>[1]) => updateWork(item.id, patch);
  return (
    <article className="record">
      <p className="record-path">
        {project ? <Link href={recordHref(project.id)} scroll={false}>{project.title}</Link> : "Project"} / {scopeLabel(scopes, item.scope)}
      </p>
      <h1 className="sr-only">{item.title}</h1>
      {mine ? null : <p className="quiet">{NOT_YOURS} You can add a comment.</p>}
      <TakeIt item={item} />
      <fieldset className="bare" disabled={!mine}>
      <div className="record-title"><InlineText label="Title" required value={item.title} onSave={(title) => { setOldTitle(item.title); change({ title }); }} /></div>
      {oldTitle ? <p role="status" className="quiet">Title changed. <button type="button" className="text-button" onClick={() => { change({ title: oldTitle }); setOldTitle(""); }}>Undo</button></p> : null}
      <div className="record-fields">
        <SelectField label="Status" value={item.status} options={OPTIONS.status} onChange={(v) => change({ status: v as Status })} />
        <OwnerField value={item.ownerId} onChange={(ownerId) => change({ ownerId })} />
        <SelectField label="Priority" value={item.priority} options={OPTIONS.priority} onChange={(v) => change({ priority: v as Priority })} />
        <DateField label="Due date" value={item.due} onSave={(due) => change({ due })} />
        <SelectField label="Department" value={item.department} options={OPTIONS.department} onChange={(v) => change({ department: v as Department })} />
        {project ? null : <SelectField label="Episode" value={item.scope} options={scopes} onChange={(scope) => moveWork(item.id, scope)} />}
      </div>
      <section className="record-section">
        <h2>Brief</h2>
        <InlineText label="Brief" multiline value={item.brief} placeholder="Write a brief…" onSave={(brief) => change({ brief })} />
      </section>
      </fieldset>
      {item.type === "project" ? <ActionItems project={item} tasks={tasksOf(items, item.id)} /> : null}
      {item.type === "task" ? <Waits item={item} all={items} mine={mine} /> : null}
      <TaskFiles item={item} />
      <fieldset className="bare" disabled={!mine}><Documents item={item} /></fieldset>
      <Comments item={item} linked />
      <History item={item} />
    </article>
  );
}

function ActionItems({ project, tasks }: { project: WorkItem; tasks: WorkItem[] }) {
  const [title, setTitle] = useState("");
  const done = tasks.filter((t) => t.status === "done").length;
  function add(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    addWork({ type: "task", title: title.trim(), projectId: project.id, scope: project.scope, department: project.department });
    setTitle("");
  }
  return (
    <section className="record-section">
      <h2>Action items</h2>
      {tasks.length ? (
        <>
          <div className="progress">
            <progress aria-label="Tasks done" value={done} max={tasks.length} />
            <span>{done} of {tasks.length} done</span>
          </div>
          <ul className="action-items">
            {tasks.map((t) => (
              <li key={t.id}>
                <Link href={recordHref(t.id)} scroll={false}><Icon name="page" size={14} /> {t.title}</Link>
                <StatusBadge status={t.status} />
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <form className="add-line" onSubmit={add}>
        <input aria-label="New task" placeholder="Add a task…" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="button button-small" disabled={!title.trim()}>Add task</button>
      </form>
    </section>
  );
}

function Documents({ item }: { item: WorkItem }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const now = useRef(item);
  // Somebody may add another link while a file is on its way.
  now.current = item;
  function add(typed: string) {
    const link = safeLink(typed), { id, links } = now.current;
    if (!link) return setError("Paste a full link that starts with https://");
    if (!links.includes(link)) updateWork(id, { links: [...links, link] });
    setText("");
    setError("");
  }
  return (
    <section className="record-section">
      <h2>Documents</h2>
      {item.links.length ? (
        <ul className="action-items">
          {item.links.map((link) => (
            <li key={link}>
              <a href={link} target="_blank" rel="noopener noreferrer">{linkText(link)}</a>
              <button type="button" className="text-button" aria-label={`Remove ${linkText(link)}`} onClick={() => updateWork(item.id, { links: item.links.filter((l) => l !== link) })}>Remove</button>
            </li>
          ))}
        </ul>
      ) : null}
      <form className="add-line" onSubmit={(e) => { e.preventDefault(); add(text); }} noValidate>
        <input aria-label="Document link" aria-invalid={!!error} placeholder="Paste a file or Figma link…" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="button button-small" disabled={!text.trim()}>Add link</button>
      </form>
      <UploadButton onLink={add} />
      {error ? <p role="alert" className="field-error">{error}</p> : null}
    </section>
  );
}
