"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { statusOf } from "@/data/artists";
import { calendarFile } from "@/data/calendar-file";
import { downloadFile } from "@/data/csv";
import { mayOpen } from "@/data/dashboard";
import type { CalendarDate } from "@/data/shared";
import { removeDate, saveShared, useShared } from "@/data/shared-store";
import { useAccess } from "@/data/settings-store";
import { mayRemove } from "@/data/me";
import { usePlaces, useScopes } from "@/data/setup-store";
import { addMonths, filterWork, formatDate, monthGrid, scopeLabel, type WorkItem } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { BookingBadge, useArtistData } from "../artists/parts";
import { FormModal } from "../settings/form-modal";
import { StateBadge } from "../cases/parts";
import { useWorkspace } from "../workspace";
import { DateField, SelectField, StatusBadge, TextField } from "../work/fields";
import { recordHref } from "../work/work-record";
import { useCalendarEntries, type Entry, type Shown } from "./calendar-entries";
import { SharedNote } from "./sample-shared";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const IN_CELL = 3;
const SHOW: { id: Shown; label: string }[] = [
  { id: "all", label: "Everything" }, { id: "dates", label: "Events, holds and milestones" }, { id: "project", label: "Project deadlines" }, { id: "task", label: "Task deadlines" }, { id: "case", label: "Case deadlines" },
  { id: "set", label: "Artist sets and holds" }, { id: "schedule", label: "Stage timetable" }, { id: "shift", label: "Crew shifts" }, { id: "post", label: "Posts and ads" }, { id: "delivery", label: "Deliveries" }, { id: "payment", label: "Payments" },
];

export function CalendarScreen() {
  const { episodeId } = useWorkspace();
  const scopes = usePlaces();
  const work = useWork();
  const today = useToday();
  const [show, setShow] = useState<Shown>("all");
  const [editing, setEditing] = useState<CalendarDate | null>(null);
  const { dates } = useShared();
  const items = (["project", "task"] as const).filter((t) => show === "all" || show === t).flatMap((type) => filterWork(work, { type, episodeId, scopes }));
  const entries = useCalendarEntries(items, show);
  return (
    <div className="work">
      <div className="page-heading">
        <h1>Calendar</h1>
        <button type="button" className="button" disabled={!entries.length} onClick={() => downloadFile("fon-calendar", "ics", "text/calendar", calendarFile(entries.map((e) => ({ ...e, place: scopeLabel(scopes, e.scope) })), location.origin, Date.now()))}>Download calendar file</button>
        <button type="button" className="button button-primary" onClick={() => setEditing({ id: crypto.randomUUID(), kind: "milestone", title: "", scope: scopes.some((s) => s.id === episodeId) ? episodeId : "company", date: today })}>Add hold or milestone</button>
      </div>
      <div className="view-options">
        <SelectField label="Show" value={show} options={SHOW} onChange={(v) => setShow(v as Shown)} />
      </div>
      <Month entries={entries} onEdit={setEditing} />
      <p className="quiet stacked">The calendar file has what is shown here, for Google, Apple or Outlook. It does not follow later changes: download and import it again, and entries with a new date move instead of appearing twice. What was deleted here stays in your calendar until you delete it there.</p>
      <SharedNote shared="Sample dates stay in this browser only. Holds and milestones you add are shared with the staff of their event, and company dates with all staff. No outside calendar is connected.">Sample dates, saved in this browser only. No outside calendar is connected.</SharedNote>
      {editing ? (
        <FormModal title={editing.title || "New date"} initial={editing} onClose={() => setEditing(null)} onSave={(d) => {
          if (!d.title.trim()) return "Enter a title.";
          if (!d.date) return "Choose a date.";
          saveShared("dates", { ...d, title: d.title.trim() });
        }}>
          {(d, set) => (
            <>
              <TextField label="Title" value={d.title} onChange={(title) => set({ title })} />
              <div className="record-fields stacked">
                <SelectField label="Kind" value={d.kind} options={[{ id: "milestone", label: "Milestone" }, { id: "hold", label: "Hold" }]} onChange={(v) => set({ kind: v as CalendarDate["kind"] })} />
                <DateField label="Date" value={d.date} onSave={(date) => set({ date: date ?? "" })} />
                <SelectField label="Episode" value={d.scope} options={scopes} onChange={(scope) => set({ scope })} />
              </div>
              {dates.some((x) => x.id === d.id) && mayRemove(editing) ? <button type="button" className="text-button stacked" onClick={() => { if (window.confirm(`Delete “${editing.title}”?`)) { removeDate(d.id); setEditing(null); } }}>Delete this date</button> : null}
            </>
          )}
        </FormModal>
      ) : null}
    </div>
  );
}

/** The deadlines of the shown work, with the event dates, holds and milestones of the picked episode. */
export const MonthView = ({ items }: { items: WorkItem[] }) => <Month entries={useCalendarEntries(items, "work")} />;

const clock = ({ start, end, zone }: NonNullable<Entry["time"]>) => `${start.slice(11)}${end === start ? "" : ` to ${end.slice(11)}${end.slice(0, 10) > start.slice(0, 10) ? " next day" : ""}`} (${zone})`;
function Month({ entries, onEdit }: { entries: Entry[]; onEdit?: (date: CalendarDate) => void }) {
  const { roleId } = useWorkspace();
  const artists = useArtistData();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const today = useToday();
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState("");
  const agenda = useRef<HTMLElement>(null);
  // The list of a chosen day can be below the edge of the screen.
  useEffect(() => { if (picked) agenda.current?.scrollIntoView?.({ block: "nearest" }); }, [picked]);
  if (!today) return null;
  const month = addMonths(today, offset);
  const grid = monthGrid(month);
  // A cell has room for three, so events, holds, deadlines and artists come before the details of the day. A chosen day goes by the clock.
  const on = (day: string) => entries.filter((e) => e.date === day);
  const selected = grid.includes(picked) ? picked : grid.includes(today) && !offset ? today : month;
  const list = on(selected);
  const open = (e: Entry) =>
    e.item ? <Link href={recordHref(e.item.id)} scroll={false}>{e.title}</Link>
      : e.own ? (onEdit ? <button type="button" className="text-button" onClick={() => onEdit(e.own!)}>{e.title}</button> : <span>{e.title}</span>)
      : e.kind === "event" && !mayOpen(roleId, "/setup") ? <span>{e.title}</span> : <Link href={e.href}>{e.title}</Link>;
  return (
    <>
      <div className="timeline-bar">
        <h2 aria-live="polite">{new Date(`${month}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</h2>
        <button type="button" className="toggle" disabled={!offset} onClick={() => { setOffset(0); setPicked(""); }}>This month</button>
        <button type="button" className="toggle" aria-label="Previous month" onClick={() => setOffset(offset - 1)}>‹</button>
        <button type="button" className="toggle" aria-label="Next month" onClick={() => setOffset(offset + 1)}>›</button>
      </div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Month">
        <table className="month">
          <thead><tr>{DAYS.map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
          <tbody>
            {Array.from({ length: grid.length / 7 }, (_, w) => (
              <tr key={grid[w * 7]}>
                {grid.slice(w * 7, w * 7 + 7).map((day) => {
                  const all = on(day);
                  return (
                    <td key={day} className={day.slice(0, 7) === month.slice(0, 7) ? "" : "other-month"}>
                      <button type="button" className="day" aria-pressed={day === selected} aria-current={day === today ? "date" : undefined} aria-label={`${formatDate(day)}, ${all.length} ${all.length === 1 ? "entry" : "entries"}`} onClick={() => setPicked(day)}>{Number(day.slice(8))}</button>
                      <ul>
                        {all.slice(0, IN_CELL).map((e) => <li key={`${e.kind} ${e.id}`} className={`entry-${e.kind}`}>{open(e)}</li>)}
                        {all.length > IN_CELL ? <li><button type="button" className="text-button" onClick={() => setPicked(day)}>{all.length - IN_CELL} more</button></li> : null}
                      </ul>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section ref={agenda} className="panel agenda" aria-label="Chosen day">
        <h2>{formatDate(selected, today)}</h2>
        {list.length ? (
          <ul className="rows">
            {list.toSorted((a, b) => (a.time?.start ?? "").localeCompare(b.time?.start ?? "")).map((e) => (
              <li key={`${e.kind} ${e.id}`}>
                <div>
                  <b>{open(e)}</b>
                  <small>{[e.time ? clock(e.time) : "", e.caseItem?.party, e.note, scopeLabel(scopes, e.scope)].filter(Boolean).join(" · ")}</small>
                  {(e.kind === "schedule" || e.booking) && may("Stage scheduling", e.scope, "read") ? <small><Link href={`/schedule?episode=${encodeURIComponent(e.scope)}`}>Open stage schedule</Link></small> : null}
                </div>
                {e.item ? <StatusBadge status={e.item.status} /> : e.caseItem ? <StateBadge state={e.caseItem.state} /> : e.booking ? <BookingBadge status={statusOf(e.booking, artists.cases, today)} /> : <span className="badge">{e.badge ?? { event: "Event day", hold: "Hold", milestone: "Milestone" }[e.kind as "event"]}</span>}
              </li>
            ))}
          </ul>
        ) : <p className="empty">Nothing on this day.</p>}
      </section>
    </>
  );
}
