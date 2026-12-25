"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { archiveBlocks, archiveEpisode, archiveOf, bringBack, KINDS, openTasks, saveRecord, type Around, type Kind } from "@/data/archive";
import { longDate } from "@/data/website";
import { CURRENT_PERSON_ID, personName } from "@/data/work";
import { useAllCases } from "@/data/cases-store";
import { mayOpen } from "@/data/dashboard";
import { closingOf } from "@/data/finance";
import { useFinance, useSources } from "@/data/finance-store";
import { FORMATS, type Episode } from "@/data/setup";
import { useAccess } from "@/data/settings-store";
import { saveSetup, useSetup } from "@/data/setup-store";
import { useWebsite } from "@/data/website-store";
import { useAllWork, useToday } from "@/data/work-store";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { FileLink } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { CopySetup } from "../setup/copy-setup";
import { TabRow } from "../tab-row";
import { DateField, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";

const act = () => ({ by: CURRENT_PERSON_ID, at: new Date().toISOString() });
const store = (next: Episode | string) => (typeof next === "string" ? next : saveSetup("episodes", next));
const GROUPS: { kind: Kind; title: string; note: string; none: string }[] = [
  { kind: "held", title: "Past events", note: "These took place. For the ones worked on here, Finance keeps the closed report.", none: "No past events yet." },
  { kind: "never", title: "Never opened", note: "Only plans. Nobody ever visited them, so do not count them as results.", none: "No ideas here." },
];
export const EpisodeTabs = ({ here }: { here: "open" | "archive" }) => (
  <TabRow label="Episodes"><Link href="/workspaces" aria-current={here === "open" ? "page" : undefined}>Open episodes</Link><Link href="/archive" aria-current={here === "archive" ? "page" : undefined}>Archive</Link></TabRow>
);

export function ArchiveScreen() {
  const { episodes } = useSetup();
  const { roleId } = useWorkspace();
  const asked = useSearchParams().get("episode");
  const full = mayOpen(roleId, "/setup");
  const active = episodes.filter((e) => e.status === "active");
  const [doing, setDoing] = useState<Episode | null>(null);
  const [record, setRecord] = useState<Episode | "new" | null>(null);
  const [back, setBack] = useState<Episode | null>(null);
  return (
    <div className="work setup">
      <EpisodeTabs here="archive" />
      <div className="page-heading">
        <div><h1>Archive</h1><p>What happened stays apart from what was only planned.</p></div>
        {full ? <button type="button" className="button" onClick={() => setRecord("new")}>Write down an older one</button> : null}
      </div>
      {GROUPS.map((g) => {
        const list = archiveOf(episodes, g.kind);
        return (
          <section key={g.kind} aria-label={g.title}>
            <h2 className="group-title">{g.title}</h2>
            <p className="quiet group-note">{g.note}</p>
            {list.length ? list.map((e) => <Entry key={e.id} e={e} opened={e.id === asked} full={full} onEdit={() => setRecord(e)} onBack={() => setBack(e)} />) : <p className="empty">{g.none}</p>}
          </section>
        );
      })}
      {full ? (
        <section className="panel" aria-label="Move an episode here">
          <h2>Move an episode here</h2>
          <p>It keeps all its records, and leaves the daily lists and the choice of episodes.</p>
          <ul className="rows">{active.map((e) => <li key={e.id}><div><b>{e.name}</b><small>{e.code} · {e.date ? longDate(e.date) : "No date"}</small></div><button type="button" className="button button-small" onClick={() => setDoing(e)}>Archive <span className="sr-only">{e.name}</span></button></li>)}</ul>
        </section>
      ) : null}
      {doing ? <ArchiveForm e={doing} onClose={() => setDoing(null)} /> : null}
      {record ? <RecordForm old={record === "new" ? null : record} onClose={() => setRecord(null)} /> : null}
      {back ? <FormModal title={`Open ${back.name} again`} saveLabel="Open again" initial={{ why: "" }} onClose={() => setBack(null)} onSave={(r) => store(bringBack(back, r.why, act()))}>{(r, set) => <><p>It comes back to the daily lists with its open tasks. A closed report in Finance stays closed.</p><Area label="Why" rows={2} value={r.why} onChange={(why) => set({ why })} /></>}</FormModal> : null}
    </div>
  );
}

function Entry({ e, opened, full, onEdit, onBack }: { e: Episode; opened: boolean; full: boolean; onEdit: () => void; onBack: () => void }) {
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  const finance = useFinance();
  const work = useAllWork().filter((i) => i.type === "task" && i.scope === e.id);
  const a = e.archived!;
  const held = a.kind === "held";
  const own = a.from === "portal";
  const report = closingOf(finance, e.id);
  const figures = report && !report.reopened && may("Budgets, cash & settlements", e.id, "read") && may("Budgets, cash & settlements", e.id, "finance");
  return (
    <section className="panel archive-entry" aria-label={e.name}>
      <header><div><h3>{e.name}</h3><p>{e.code} · {FORMATS.find((f) => f.id === e.formatId)?.label ?? "Format not known"} · {held ? longDate(e.date!) : e.date ? `Planned for ${longDate(e.date)}` : "No date was set"}</p></div><span className={`badge badge-${held ? "done" : ""}`}>{held ? "Took place" : "Never opened"}</span></header>
      <p className="archive-note">{a.note}</p>
      <details className="stacked" open={opened || undefined}>
        <summary>Details<span className="sr-only"> of {e.name}</span></summary>
        <dl className="terms">
          <div><dt>{held ? "Venue" : "Planned venue"}</dt><dd>{[e.venue, e.city].filter(Boolean).join(", ") || "Not known"}</dd></div>
          <div><dt>{own ? "Archived" : "Written down"}</dt><dd>{personName(a.by)}, <When at={a.at} /></dd></div>
          {own ? <div><dt>Tasks</dt><dd>{work.length ? `${work.length - openTasks(work, e.id)} of ${work.length} done` : "None"}</dd></div> : <div><dt>Source</dt><dd>Older records. The portal has nothing else about it.</dd></div>}
          {a.link ? <div><dt>Material</dt><dd><FileLink link={a.link}>Open the folder</FileLink></dd></div> : null}
          {figures ? <div><dt>Figures</dt><dd><Link href={`/closing?episode=${e.id}`}>Closed report {report.n}</Link></dd></div> : null}
        </dl>
        {e.log?.length ? <><h4>Changes</h4><ul className="plain-list">{e.log.map((x) => <li key={x.at + x.text}>{x.text} <span className="quiet">{personName(x.by)}, <When at={x.at} /></span></li>)}</ul></> : null}
      </details>
      {full ? <div className="inline-actions wrap stacked">{own ? <><CopySetup from={e} /><button type="button" className="text-button" onClick={onBack}>Open again<span className="sr-only">: {e.name}</span></button></> : <button type="button" className="text-button" onClick={onEdit}>Change <span className="sr-only">{e.name}</span></button>}</div> : null}
    </section>
  );
}

function ArchiveForm({ e, onClose }: { e: Episode; onClose: () => void }) {
  const { setEpisodeId, episodeId } = useWorkspace();
  const around: Around = { episodes: useSetup().episodes, finance: useFinance(), sources: useSources(), cases: useAllCases(), work: useAllWork(), website: useWebsite(), today: useToday() };
  const [seen] = useState(() => openTasks(around.work, e.id));
  return (
    <FormModal title={`Archive ${e.name}`} saveLabel="Move to the archive" initial={{ kind: (e.date && e.date < around.today ? "held" : "never") as Kind, note: "", link: "" }} onClose={onClose}
      onSave={(r) => { const problem = store(archiveEpisode(around, e.id, { ...r, seen }, act())); if (!problem && episodeId === e.id) setEpisodeId("all"); return problem; }}>
      {(r, set) => {
        const blocks = archiveBlocks(e, r.kind, around);
        return (
          <>
            <fieldset className="deals"><legend>What happened?</legend>{KINDS.map((k) => <label key={k.id}><input type="radio" name="kind" checked={r.kind === k.id} onChange={() => set({ kind: k.id })} /> {k.label}</label>)}</fieldset>
            {blocks.length ? <div className="returned stacked"><b>First finish this</b><ul>{blocks.map((b) => <li key={b.text}>{b.text} <Link href={b.href} onClick={() => setEpisodeId(e.id)}>Open</Link></li>)}</ul></div> : null}
            <Area label={r.kind === "held" ? "What is worth remembering" : "Why it did not open"} rows={3} value={r.note} onChange={(note) => set({ note })} />
            <TextField label="Folder with the material (optional)" type="url" placeholder="https://" value={r.link} onChange={(link) => set({ link })} />
            {seen ? <p className="stacked">{seen} {seen === 1 ? "task is" : "tasks are"} still open. {seen === 1 ? "It stays" : "They stay"} in the record as open, and {seen === 1 ? "leaves" : "leave"} everybody’s list.</p> : null}
          </>
        );
      }}
    </FormModal>
  );
}

function RecordForm({ old, onClose }: { old: Episode | null; onClose: () => void }) {
  const { episodes } = useSetup();
  const today = useToday();
  const [id] = useState(() => old?.id ?? crypto.randomUUID());
  return (
    <FormModal title={old ? old.name : "Write down an older one"} initial={{ kind: (old?.archived?.kind ?? "held") as Kind, name: old?.name ?? "", code: old?.code ?? "", formatId: old?.formatId ?? "", venue: old?.venue ?? "", city: old?.city ?? "", date: old?.date ?? null, note: old?.archived?.note ?? "", link: old?.archived?.link ?? "" }}
      onClose={onClose} onSave={(r) => store(saveRecord(episodes, id, r, today, act()))}>
      {(r, set) => (
        <>
          <p>For events and ideas from before the portal. Write only what you can check.</p>
          <fieldset className="deals"><legend>What happened?</legend>{KINDS.map((k) => <label key={k.id}><input type="radio" name="kind" checked={r.kind === k.id} onChange={() => set({ kind: k.id })} /> {k.label}</label>)}</fieldset>
          <div className="record-fields two">
            <TextField label="Name" value={r.name} onChange={(name) => set({ name })} />
            <TextField label="Permanent ID" placeholder="S1/E02" value={r.code} onChange={(code) => set({ code })} />
            <DateField label={r.kind === "held" ? "Date" : "Planned date (if there was one)"} value={r.date} onSave={(date) => set({ date })} />
            <SelectField label="Format" value={r.formatId} empty="Not known" options={FORMATS} onChange={(formatId) => set({ formatId })} />
            <TextField label="Venue" value={r.venue} onChange={(venue) => set({ venue })} />
            <TextField label="City" value={r.city} onChange={(city) => set({ city })} />
          </div>
          <Area label={r.kind === "held" ? "What is known, and where it comes from" : "Why it did not open"} rows={3} value={r.note} onChange={(note) => set({ note })} />
          <TextField label="Folder with the material (optional)" type="url" placeholder="https://" value={r.link} onChange={(link) => set({ link })} />
        </>
      )}
    </FormModal>
  );
}
