"use client";

import { useState } from "react";
import { CHANNELS, emptyStage, FEELINGS, linkWork, moveStage, moveTouchpoint, removeStage, removeTouchpoint, saveStage, saveTouchpoint, stagesOf, startMap, type Stage, type Touchpoint } from "@/data/marketing";
import { changeMarketing, useAudience } from "@/data/marketing-store";
import { CURRENT_PERSON_ID, personName, statusLabel } from "@/data/work";
import { addWork, useWork } from "@/data/work-store";
import Link from "next/link";
import { Area } from "../artists/parts";
import { FileLink, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, OPTIONS, SelectField, TextField } from "../work/fields";
import { MarketingPage, useMarketingData } from "./parts";

export function JourneyMapScreen() {
  const d = useMarketingData("Customer journey");
  const [stage, setStage] = useState<Stage | null>(null);
  const [point, setPoint] = useState<Touchpoint | null>(null);
  const [problem, setProblem] = useState("");
  const [fixing, setFixing] = useState<Touchpoint | null>(null);
  const work = useWork();
  const journeys = useAudience().journeys.filter((j) => j.scope === d.scope);
  const tasksOf = (t: Touchpoint) => (t.workIds ?? []).flatMap((id) => work.find((w) => w.id === id) ?? []);
  /** Says what still depends on a touchpoint before it goes. */
  const remove = (t: Touchpoint) => {
    const open = tasksOf(t).filter((w) => w.status !== "done"), j = journeys.find((x) => x.id === t.journeyId);
    const left = [j && `The automated journey “${j.name}” is linked here. It goes on by itself.`, open.length && `Open tasks stay in Projects & Tasks: ${open.map((w) => w.title).join(", ")}.`].filter(Boolean).join(" ");
    if (left && !window.confirm(`Remove ${t.title}? ${left}`)) return;
    changeMarketing((s) => removeTouchpoint(s, t.id));
    setPoint(null);
  };
  const stages = stagesOf(d.s, d.scope);
  const move = (label: string, first: boolean, last: boolean, go: (step: 1 | -1) => void) => <>{first ? null : <button type="button" className="text-button" aria-label={`Move ${label} earlier`} onClick={() => go(-1)}>↑</button>}{last ? null : <button type="button" className="text-button" aria-label={`Move ${label} later`} onClick={() => go(1)}>↓</button>}</>;
  return (
    <MarketingPage d={d} title="Customer journey" note="What a visitor goes through, from the first post to the next event. This is a map for people. It sends nothing." action={d.canEdit ? <button type="button" className="button button-primary" onClick={() => setStage(emptyStage(d.scope))}>Add a stage</button> : undefined}>
      <Problem text={problem} />
      {stages.length ? (
        <div className="pipeline" tabIndex={0} role="region" aria-label="Journey map">
          {stages.map((g, i) => {
            const points = d.s.touchpoints.filter((t) => t.stageId === g.id);
            return (
              <section key={g.id} className="column" aria-label={g.name}>
                <header><h2>{g.name}</h2><span className="inline-actions">{d.canEdit ? move(g.name, !i, i === stages.length - 1, (step) => changeMarketing((s) => moveStage(s, g.id, step))) : null}</span></header>
                <p><b>Goal:</b> {g.goal || "–"}</p>
                <p><b>What gets in the way:</b> {g.friction || "–"} {g.friction ? <span className={`badge badge-${g.proof === "checked" ? "done" : ""}`}>{g.proof === "checked" ? "Checked" : "Our guess"}</span> : null}</p>
                <p><b>Feeling:</b> {FEELINGS.find((f) => f.id === String(g.feeling))?.label ?? "–"}</p>
                <p className="quiet">{g.ownerId ? personName(g.ownerId) : "No owner"}</p>
                {points.map((t, n) => <article key={t.id} className="card"><h3>{d.canEdit ? <button type="button" className="text-button" onClick={() => setPoint(t)}>{t.title}</button> : t.title}</h3><p className="quiet">{t.channel} · {personName(t.ownerId || null)}</p>{t.link ? <FileLink link={t.link}>Open the link</FileLink> : null}{t.friction ? <p>{t.friction} <span className={`badge badge-${t.proof === "checked" ? "done" : ""}`}>{t.proof === "checked" ? "Checked" : "Our guess"}</span>{t.evidence ? <small>{t.evidence}</small> : null}</p> : null}{journeys.some((j) => j.id === t.journeyId) ? <p className="quiet">Automated: <Link href={`/journeys?episode=${d.scope}`}>{journeys.find((j) => j.id === t.journeyId)!.name}</Link></p> : null}{tasksOf(t).map((w) => <p key={w.id}><Link href={`/projects-tasks?record=${encodeURIComponent(w.id)}`}>{w.title}</Link> <small>{statusLabel(w.status)}, {personName(w.ownerId)}</small></p>)}{d.canEdit ? <button type="button" className="text-button" onClick={() => setFixing(t)}>Make a task<span className="sr-only"> for {t.title}</span></button> : null}{d.canEdit ? <div className="inline-actions">{move(t.title, !n, n === points.length - 1, (step) => changeMarketing((s) => moveTouchpoint(s, t.id, step)))}</div> : null}</article>)}
                {d.canEdit ? <div className="inline-actions wrap"><button type="button" className="button button-small" onClick={() => setPoint({ id: "", stageId: g.id, title: "", channel: "Website", ownerId: CURRENT_PERSON_ID, link: "" })}>Add a touchpoint<span className="sr-only"> to {g.name}</span></button><button type="button" className="text-button" onClick={() => setStage(g)}>Edit<span className="sr-only"> {g.name}</span></button></div> : null}
              </section>
            );
          })}
        </div>
      ) : <div className="empty"><p>This event has no map yet.</p>{d.canEdit ? <button type="button" className="button" onClick={() => setProblem(changeMarketing((s) => startMap(s, d.scope)))}>Start with the six usual stages</button> : null}</div>}
      {stage ? (
        <FormModal title={stage.id ? `Edit ${stage.name}` : "Add a stage"} initial={stage} onClose={() => setStage(null)} onSave={(r) => changeMarketing((s) => saveStage(s, r))}>
          {(r, set) => (
            <>
              <TextField label="Name" value={r.name} onChange={(name) => set({ name })} />
              <Area label="What the visitor wants" rows={2} value={r.goal} onChange={(goal) => set({ goal })} />
              <Area label="What gets in the way" rows={2} value={r.friction} onChange={(friction) => set({ friction })} />
              <div className="record-fields">
                <SelectField label="How we know" value={r.proof} options={[{ id: "guess", label: "Our guess" }, { id: "checked", label: "Checked with visitors or data" }]} onChange={(v) => set({ proof: v as Stage["proof"] })} />
                <SelectField label="How it feels" value={String(r.feeling ?? "")} empty="Not known" options={FEELINGS} onChange={(v) => set({ feeling: v ? Number(v) : null })} />
                <SelectField label="Owner" value={r.ownerId} empty="No owner" options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
              </div>
              {r.id ? <button type="button" className="text-button" onClick={() => { setProblem(changeMarketing((s) => removeStage(s, r.id))); setStage(null); }}>Remove this stage</button> : null}
            </>
          )}
        </FormModal>
      ) : null}
      {point ? (
        <FormModal title={point.id ? `Edit ${point.title}` : "Add a touchpoint"} initial={point} onClose={() => setPoint(null)} onSave={(r) => changeMarketing((s) => saveTouchpoint(s, r))}>
          {(r, set) => (
            <>
              <TextField label="What the visitor does" value={r.title} onChange={(title) => set({ title })} />
              <div className="record-fields">
                <SelectField label="Stage" value={r.stageId} options={stages.map((g) => ({ id: g.id, label: g.name }))} onChange={(stageId) => set({ stageId })} />
                <SelectField label="Where" value={r.channel} options={[...CHANNELS, "At the event"].map((c) => ({ id: c, label: c }))} onChange={(channel) => set({ channel })} />
                <SelectField label="Owner" value={r.ownerId} empty="No owner" options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
              </div>
              <TextField label="Link to the page or message" type="url" value={r.link} onChange={(link) => set({ link })} />
              <Area label="What gets in the way here" rows={2} value={r.friction ?? ""} onChange={(friction) => set({ friction })} />
              <SelectField label="How we know" value={r.proof ?? "guess"} options={[{ id: "guess", label: "Our guess" }, { id: "checked", label: "Checked with visitors or data" }]} onChange={(v) => set({ proof: v as Touchpoint["proof"] })} />
              <Area label="What shows it, like the words of visitors or a figure" rows={2} value={r.evidence ?? ""} onChange={(evidence) => set({ evidence })} />
              {journeys.length ? <SelectField label="Automated journey that works here" value={r.journeyId ?? ""} empty="None" options={journeys.map((j) => ({ id: j.id, label: j.name }))} onChange={(journeyId) => set({ journeyId })} /> : null}
              {r.id ? <button type="button" className="text-button stacked" onClick={() => remove(point)}>Remove this touchpoint</button> : null}
            </>
          )}
        </FormModal>
      ) : null}
      {fixing ? (
        <FormModal title={`Make a task for ${fixing.title}`} saveLabel="Make the task" initial={{ title: "", ownerId: fixing.ownerId, due: null as string | null }} onClose={() => setFixing(null)} onSave={(r) => {
          if (!r.title.trim()) return "Write what should get better.";
          if (!r.ownerId) return "Choose who does it.";
          const id = addWork({ type: "task", title: r.title.trim(), scope: d.scope, department: "Marketing", ownerId: r.ownerId, due: r.due, brief: [`Customer journey: ${fixing.title}.`, fixing.friction, fixing.evidence].filter(Boolean).join(" ") });
          return changeMarketing((s) => linkWork(s, fixing.id, id));
        }}>
          {(r, set) => <><TextField label="What should get better" value={r.title} onChange={(title) => set({ title })} /><div className="record-fields two"><SelectField label="Who does it" value={r.ownerId} empty="Choose" options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /><DateField label="Due date" value={r.due} onSave={(due) => set({ due })} /></div></>}
        </FormModal>
      ) : null}
    </MarketingPage>
  );
}
