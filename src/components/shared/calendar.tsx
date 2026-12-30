"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { STATUS, statusOf, type Booking } from "@/data/artists";
import { itemState } from "@/data/cases";
import { useCases } from "@/data/cases-store";
import { mayOpen } from "@/data/dashboard";
import type { CalendarDate } from "@/data/shared";
import { removeDate, saveShared, useShared } from "@/data/shared-store";
import { useAccess } from "@/data/settings-store";
import { mayRemove } from "@/data/me";
import { usePlaces, useScopes, useSetup } from "@/data/setup-store";
import { addMonths, filterWork, formatDate, inEpisode, monthGrid, scopeLabel, type WorkItem } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { BookingBadge, bookingHref, useArtistData } from "../artists/parts";
import { FormModal } from "../settings/form-modal";
import { caseHref, StateBadge } from "../cases/parts";
import { useWorkspace } from "../workspace";
import { DateField, SelectField, StatusBadge, TextField } from "../work/fields";
import { recordHref } from "../work/work-record";
import { SharedNote } from "./sample-shared";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const IN_CELL = 3;
type Entry = { id: string; date: string; title: string; kind: "event" | "hold" | "milestone" | "work" | "case" | "set"; item?: WorkItem; caseItem?: { caseId: string; party: string; state: ReturnType<typeof itemState> }; own?: CalendarDate; booking?: Booking; scope: string };

export function CalendarScreen() {
  const { episodeId } = useWorkspace();
  const scopes = usePlaces();
  const work = useWork();
  const today = useToday();
  const [show, setShow] = useState("all");
  const [editing, setEditing] = useState<CalendarDate | null>(null);
  const { dates } = useShared();
  const items = ["dates", "case", "set"].includes(show) ? [] : (["project", "task"] as const).filter((t) => show === "all" || show === t).flatMap((type) => filterWork(work, { type, episodeId, scopes }));
  return (
    <div className="work">
      <div className="page-heading">
        <h1>Calendar</h1>
        <button type="button" className="button button-primary" onClick={() => setEditing({ id: crypto.randomUUID(), kind: "milestone", title: "", scope: scopes.some((s) => s.id === episodeId) ? episodeId : "company", date: today })}>Add hold or milestone</button>
      </div>
      <div className="view-options">
        <SelectField label="Show" value={show} options={[{ id: "all", label: "Everything" }, { id: "dates", label: "Events, holds and milestones" }, { id: "project", label: "Project deadlines" }, { id: "task", label: "Task deadlines" }, { id: "case", label: "Case deadlines" }, { id: "set", label: "Artist sets and holds" }]} onChange={setShow} />
      </div>
      <MonthView items={items} showCases={show === "all" || show === "case"} showSets={show === "all" || show === "set"} onEdit={setEditing} />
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

/** One month of deadlines, with the event dates, holds and milestones of the picked episode. */
export function MonthView({ items, showCases = false, showSets = false, onEdit }: { items: WorkItem[]; showCases?: boolean; showSets?: boolean; onEdit?: (date: CalendarDate) => void }) {
  const { episodeId, roleId } = useWorkspace();
  const { episodes } = useSetup();
  const cases = useCases(roleId);
  const { dates } = useShared();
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
  const entries: Entry[] = [
    ...episodes.filter((e) => (e.status === "active" || e.archived?.kind === "held") && e.date && inEpisode({ scope: e.id }, episodeId)).map((e): Entry => ({ id: e.id, date: e.date!, title: e.name, kind: "event", scope: e.id })),
    ...dates.filter((d) => inEpisode(d, episodeId)).map((d): Entry => ({ id: d.id, date: d.date, title: d.title, kind: d.kind, own: d, scope: d.scope })),
    ...items.filter((i) => i.due).map((i): Entry => ({ id: i.id, date: i.due!, title: i.title, kind: "work", item: i, scope: i.scope })),
    // Accepted and waived items have no deadline left.
    ...(showCases ? cases : []).filter((c) => !c.outcome && inEpisode(c, episodeId)).flatMap((c) => c.items.filter((i) => i.due && !["accepted", "waived"].includes(itemState(i))).map((i): Entry => ({ id: i.id, date: i.due!, title: i.title, kind: "case", scope: c.scope, caseItem: { caseId: c.id, party: c.party, state: itemState(i) } }))),
    // A set after midnight still belongs to the day it starts.
    ...(showSets ? artists.s.bookings : []).filter((b) => b.slot.start && inEpisode(b, episodeId) && may("Bookings", b.scope, "read")).flatMap((b): Entry[] => {
      const status = statusOf(b, artists.cases, today);
      return ["hold", "contracting", "confirmed"].includes(status) ? [{ id: b.id, date: b.slot.start.slice(0, 10), title: status === "confirmed" ? b.artist : `${STATUS[status]}: ${b.artist}`, kind: status === "hold" ? "hold" : "set", booking: b, scope: b.scope }] : [];
    }),
  ];
  const on = (day: string) => entries.filter((e) => e.date === day);
  const selected = grid.includes(picked) ? picked : grid.includes(today) && !offset ? today : month;
  const list = on(selected);
  const open = (e: Entry) =>
    e.item ? <Link href={recordHref(e.item.id)} scroll={false}>{e.title}</Link>
      : e.caseItem ? <Link href={caseHref(e.caseItem.caseId)}>{e.title}</Link>
      : e.booking ? <Link href={bookingHref(e.booking.id)}>{e.title}</Link>
      : e.own && onEdit ? <button type="button" className="text-button" onClick={() => onEdit(e.own!)}>{e.title}</button>
      : e.kind === "event" && mayOpen(roleId, "/setup") ? <Link href="/setup?view=scope">{e.title}</Link> : <span>{e.title}</span>;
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
                        {all.slice(0, IN_CELL).map((e) => <li key={e.id} className={`entry-${e.kind}`}>{open(e)}</li>)}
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
            {list.map((e) => <li key={e.id}><div><b>{open(e)}</b><small>{e.caseItem ? `${e.caseItem.party} · ` : ""}{scopeLabel(scopes, e.scope)}</small></div>{e.item ? <StatusBadge status={e.item.status} /> : e.caseItem ? <StateBadge state={e.caseItem.state} /> : e.booking ? <BookingBadge status={statusOf(e.booking, artists.cases, today)} /> : <span className="badge">{{ case: "", set: "", event: "Event day", hold: "Hold", milestone: "Milestone", work: "" }[e.kind]}</span>}</li>)}
          </ul>
        ) : <p className="empty">Nothing on this day.</p>}
      </section>
    </>
  );
}
