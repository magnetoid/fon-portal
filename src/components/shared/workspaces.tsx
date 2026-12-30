"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { mayOpen, workspaceHref } from "@/data/dashboard";
import { FUNCTION_SCREENS, functionsFor, MODULE_DEPARTMENT, modulesFor } from "@/data/modules";
import { AREAS } from "@/data/settings";
import { useSettings } from "@/data/settings-store";
import { FORMATS, type Episode } from "@/data/setup";
import { useScopes, useSetup } from "@/data/setup-store";
import { useShared } from "@/data/shared-store";
import { filterWork, formatDate, personName, scopeLabel, type WorkItem } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { useWorkspace } from "../workspace";
import { StatusBadge } from "../work/fields";
import { Due } from "../work/views";
import { TabRow } from "../tab-row";
import { EpisodeTabs } from "../archive/archive-screen";
import { CopySetup } from "../setup/copy-setup";

const moduleHref = (module: string) => ({ pathname: "/workspaces", query: { module } });
const FILTERS = ["All", "Festivals", "Other episodes"];

export function Workspaces() {
  const params = useSearchParams();
  const asked = params.get("module");
  const event = params.get("episode");
  const { episodeId, setEpisodeId, roleId } = useWorkspace();
  const { episodes } = useSetup();
  const known = episodes.some((e) => e.id === event && e.status === "active");
  // A link to an event also picks it in the top bar. After that the top bar decides.
  useEffect(() => { if (event && known) setEpisodeId(event); }, [event, known, setEpisodeId]);
  const { grants } = useSettings();
  const scopes = useScopes();
  const scope = scopes.some((s) => s.id === episodeId) ? episodeId : "company";
  const modules = modulesFor(grants, scope, roleId);
  if (asked && modules.includes(asked)) return <ModuleView key={asked} module={asked} modules={modules} functions={functionsFor(grants, scope, roleId).filter((f) => f.module === asked)} />;
  const open = known ? episodes.find((e) => e.id === episodeId && e.status === "active") : undefined;
  if (open) return <EventWorkspace key={open.id} episode={open} modules={modules} />;
  return <Directory modules={modules} />;
}

function Directory({ modules }: { modules: string[] }) {
  const { episodes } = useSetup();
  const { roleId } = useWorkspace();
  const [filter, setFilter] = useState(FILTERS[0]);
  const shown = episodes.filter((e) => e.status === "active" && (filter === "All" || (e.formatId === "festival") === (filter === "Festivals")));
  const full = mayOpen(roleId, "/setup");
  return (
    <div className="work setup">
      <EpisodeTabs here="open" />
      <div className="page-heading">
        <h1>Workspaces</h1>
        {full ? <Link href="/setup?view=new" className="button button-primary">New episode</Link> : null}
      </div>
      <div className="view-tabs" role="group" aria-label="Show">
        {FILTERS.map((f) => <button key={f} type="button" aria-pressed={f === filter} onClick={() => setFilter(f)}>{f}</button>)}
      </div>
      <div className="workspace-cards">{shown.map((e) => <EpisodeCard key={e.id} episode={e} full={full} />)}</div>
      {shown.length ? null : <p className="empty">No episodes here.</p>}
      <h2 className="section-title">Modules</h2>
      <div className="modules">{modules.map((m) => <Link key={m} href={moduleHref(m)}>{m} <span aria-hidden="true">›</span></Link>)}</div>
      <h2 className="section-title">Shared sections</h2>
      <div className="modules">
        {[["Cases", "/cases"], ["Calendar", "/calendar"], ["Pages & guides", "/pages"], ["Chat", "/chat"], ["My Work", "/my-work"], ["Projects & Tasks", "/projects-tasks"]].map(([label, href]) => <Link key={href} href={href}>{label} <span aria-hidden="true">›</span></Link>)}
      </div>
    </div>
  );
}

function EpisodeCard({ episode: e, full }: { episode: Episode; full: boolean }) {
  const { episodeId, setEpisodeId } = useWorkspace();
  const work = useWork();
  const today = useToday();
  const open = work.filter((i) => i.type === "task" && i.scope === e.id && i.status !== "done").length;
  const link = (href: string, label: string, main = false) => <Link href={href} className={main ? "button button-small button-primary" : "button button-small"} onClick={() => setEpisodeId(e.id)}>{label}</Link>;
  return (
    <article aria-current={e.id === episodeId ? "true" : undefined}>
      <header>{e.code}</header>
      <p className="quiet">{FORMATS.find((f) => f.id === e.formatId)?.label ?? "Format to confirm"}{e.illustrative ? " · sample" : ""}</p>
      <h2>{e.name}</h2>
      <p>{e.date ? formatDate(e.date, today) : "Date to confirm"} · {e.city || "City to confirm"} · {open} open {open === 1 ? "task" : "tasks"}</p>
      <div className="inline-actions">{link(workspaceHref(e.id), "Open workspace", true)}{link("/projects-tasks", "Projects & Tasks")}{link("/calendar", "Calendar")}{link("/pages", "Pages")}{full ? link("/setup?view=scope", "Setup") : null}{full ? <CopySetup from={e} /> : null}</div>
    </article>
  );
}

/** One event: its open work, its latest pages, and the ways to everything else in it. */
function EventWorkspace({ episode: e, modules }: { episode: Episode; modules: string[] }) {
  const { roleId } = useWorkspace();
  const today = useToday();
  const { pages } = useShared();
  const tasks = filterWork(useWork(), { type: "task", episodeId: e.id, scopes: useScopes(), sort: "due-first" }).filter((t) => t.status !== "done");
  const latest = pages.filter((p) => p.scope === e.id).toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);
  const views = [["Projects & Tasks", "/projects-tasks"], ["Calendar", "/calendar"], ["Pages & guides", "/pages"], ["Chat", "/chat"], ["Cases", "/cases"], ...(mayOpen(roleId, "/setup") ? [["Setup", "/setup?view=scope"]] : [])];
  return (
    <div className="work setup">
      <TabRow label="Workspaces"><Link href="/workspaces">All workspaces</Link><Link href={workspaceHref(e.id)} aria-current="page">{e.name}</Link></TabRow>
      <div className="page-heading">
        <div>
          <h1>{e.name}</h1>
          <p>{[e.code, FORMATS.find((f) => f.id === e.formatId)?.label ?? "Format to confirm", e.date ? formatDate(e.date, today) : "Date to confirm", e.city || "City to confirm"].join(" · ")}{e.illustrative ? " · sample" : ""}</p>
        </div>
        <Link href={`/command-center?episode=${e.id}`} className="button button-primary">Command Center</Link>
      </div>
      <div className="modules">{views.map(([label, href]) => <Link key={href} href={href}>{label} <span aria-hidden="true">›</span></Link>)}</div>
      <TaskPanel title="Open tasks" tasks={tasks} query={{ type: "task" }} />
      <section className="panel" aria-label="Latest pages">
        <header><h2>Latest pages</h2><Link className="button" href="/pages">All pages</Link></header>
        {latest.length ? <ul className="rows">{latest.map((p) => <li key={p.id}><div><Link href={{ pathname: "/pages", query: { page: p.id } }}><b>{p.title || "Untitled page"}</b></Link></div></li>)}</ul> : <p className="empty">This event has no pages yet.</p>}
      </section>
      <h2 className="section-title">Modules</h2>
      <div className="modules">{modules.map((m) => <Link key={m} href={moduleHref(m)}>{m} <span aria-hidden="true">›</span></Link>)}</div>
    </div>
  );
}

function TaskPanel({ title, tasks, query }: { title: string; tasks: WorkItem[]; query: Record<string, string> }) {
  const scopes = useScopes();
  const today = useToday();
  return (
    <section className="panel" aria-label={title}>
      <header>
        <div><h2>{title}</h2><p>{tasks.length ? `${tasks.length} open, the earliest first.` : "Nothing is open."}</p></div>
        <Link className="button" href={{ pathname: "/projects-tasks", query }}>See all in Projects &amp; Tasks</Link>
      </header>
      <ul className="rows">
        {tasks.slice(0, 8).map((t) => (
          <li key={t.id}>
            <div><Link href={{ pathname: "/projects-tasks", query: { ...query, record: t.id } }}><b>{t.title}</b></Link><small>{scopeLabel(scopes, t.scope)} · {personName(t.ownerId)}</small></div>
            <StatusBadge status={t.status} /> <Due item={t} today={today} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ModuleView({ module, modules, functions }: { module: string; modules: string[]; functions: { area: string; name: string }[] }) {
  const { episodeId, roleId } = useWorkspace();
  const scopes = useScopes();
  const work = useWork();
  const department = MODULE_DEPARTMENT[module];
  const tasks = filterWork(work, { type: "task", episodeId, scopes, department, sort: "due-first" }).filter((t) => t.status !== "done");
  return (
    <div className="work setup">
      <TabRow label="Modules">
        <Link href="/workspaces">All workspaces</Link>
        {modules.map((m) => <Link key={m} href={moduleHref(m)} aria-current={m === module ? "page" : undefined}>{m}</Link>)}
      </TabRow>
      <h1>{module}</h1>
      <section className="panel">
        <h2>Tools</h2>
        <dl className="tools">
          {AREAS.filter((a) => functions.some((f) => f.area === a)).map((area) => (
            <div key={area}>
              <dt>{area}</dt>
              {functions.filter((f) => f.area === area).map((f) => {
                const href = FUNCTION_SCREENS[f.name];
                return <dd key={f.name}>{href && mayOpen(roleId, href.split("?")[0]) ? <Link href={href}>{f.name}</Link> : <>{f.name} <small>Not built yet</small></>}</dd>;
              })}
            </div>
          ))}
        </dl>
      </section>
      <TaskPanel title={`Open ${department} tasks`} tasks={tasks} query={{ department, type: "task" }} />
    </div>
  );
}
