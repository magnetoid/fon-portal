"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { episodeChoices } from "@/data/dashboard";
import { scopesOf } from "@/data/setup";
import { useSetup } from "@/data/setup-store";
import { CURRENT_PERSON_ID, DEPARTMENTS, filterWork, NO_OWNER, type Sort, type Status, type WorkType } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { Select } from "../select";
import { Icon, type IconName } from "../icon";
import { MonthView } from "../shared/calendar";
import { useWorkspace } from "../workspace";
import { OPTIONS, SelectField } from "./fields";
import { NewWorkForm } from "./new-work";
import { SampleNote } from "./sample-note";
import { BoardView, ListView, TableView, TimelineView } from "./views";

const VIEWS: { id: string; label: string; icon: IconName }[] = [
  { id: "board", label: "Board", icon: "board" },
  { id: "list", label: "List", icon: "list" },
  { id: "table", label: "Table", icon: "table" },
  { id: "timeline", label: "Timeline", icon: "timeline" },
  { id: "calendar", label: "Calendar", icon: "calendar" },
];
const NO_FILTERS = { department: "", status: "", ownerId: "" };

export function ProjectsTasks() {
  // A link can open this screen on one department's tasks.
  const asked = useSearchParams();
  const { episodeId } = useWorkspace();
  const all = useWork();
  const { episodes } = useSetup();
  const today = useToday();
  const [view, setView] = useState("board");
  const [type, setType] = useState<WorkType>(asked.get("type") === "task" ? "task" : "project");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState({ ...NO_FILTERS, department: DEPARTMENTS.find((d) => d === asked.get("department")) ?? "" });
  const [sort, setSort] = useState<Sort>("title");
  const [showOptions, setShowOptions] = useState(false);
  const [adding, setAdding] = useState<Status | null>(null);

  const items = filterWork(all, { type, episodeId, scopes: scopesOf(episodes), query, sort, ...filters });
  const active = Object.values(filters).filter(Boolean).length;
  const toggle = (key: "ownerId" | "status", value: string) => setFilters({ ...filters, [key]: filters[key] === value ? "" : value });
  const viewProps = { items, all, type, today, onAdd: setAdding };

  return (
    <div className="work">
      <div className="page-heading">
        <div>
          <h1>Projects &amp; Tasks</h1>
          <p>{episodeChoices(episodes).find((e) => e.id === episodeId)?.label}</p>
        </div>
        <button type="button" className="button button-primary" onClick={() => setAdding("backlog")}><Icon name="plus" size={14} /> New {type}</button>
      </div>

      <div className="view-tabs" role="group" aria-label="View">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => setView(v.id)}><Icon name={v.icon} size={16} /> {v.label}</button>
        ))}
      </div>

      <div className="toolbar">
        <Select aria-label="Show" value={type} onChange={(e) => setType(e.target.value as WorkType)}>
          <option value="project">Projects</option>
          <option value="task">Tasks</option>
        </Select>
        <button type="button" className="toggle" aria-pressed={filters.ownerId === CURRENT_PERSON_ID} onClick={() => toggle("ownerId", CURRENT_PERSON_ID)}>My work</button>
        <button type="button" className="toggle" aria-pressed={filters.status === "review"} onClick={() => toggle("status", "review")}>Awaiting review</button>
        <input type="search" aria-label="Find work" placeholder="Find work…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="button" className="toggle" aria-expanded={showOptions} onClick={() => setShowOptions(!showOptions)}>View options{active ? ` (${active})` : ""}</button>
      </div>
      {showOptions ? (
        <div className="view-options">
          <SelectField label="Department" value={filters.department} options={OPTIONS.department} empty="All" onChange={(department) => setFilters({ ...filters, department })} />
          <SelectField label="Status" value={filters.status} options={OPTIONS.status} empty="All" onChange={(status) => setFilters({ ...filters, status })} />
          <SelectField label="Owner" value={filters.ownerId} options={[{ id: NO_OWNER, label: "No owner" }, ...OPTIONS.people]} empty="All" onChange={(ownerId) => setFilters({ ...filters, ownerId })} />
          <SelectField label="Sort" value={sort} options={[{ id: "title", label: "Title" }, { id: "due-first", label: "Earliest due" }, { id: "due-last", label: "Latest due" }]} onChange={(v) => setSort(v as Sort)} />
        </div>
      ) : null}

      {!items.length && (query || active) ? (
        <p className="empty" role="status">
          No {type}s match.{" "}
          <button type="button" className="text-button" onClick={() => { setQuery(""); setFilters(NO_FILTERS); }}>Clear filters</button>
        </p>
      ) : view === "board" ? <BoardView {...viewProps} />
        : view === "list" ? <ListView {...viewProps} />
        : view === "table" ? <TableView {...viewProps} />
        : view === "calendar" ? <MonthView items={items} />
        : <TimelineView {...viewProps} />}

      <SampleNote />
      {adding ? <NewWorkForm type={type} status={adding} onClose={() => setAdding(null)} /> : null}
    </div>
  );
}
