"use client";

import Link from "next/link";
import { useState } from "react";
import { addRemark, choose, decisionFor, ideasFor, LEVELS, nextStep, saveIdea, STEPS, workingName, type Idea, type Level, type StepId } from "@/data/creative";
import { changeCreative } from "@/data/creative-store";
import { assetById } from "@/data/media";
import { personName } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { assetHref, PickFile, Thumb } from "../media/parts";
import { Badge } from "../production/parts";
import { FileLink, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { SelectField, TextField } from "../work/fields";
import { CreativePage, useCreativeData } from "./parts";

export function DnaScreen() {
  const d = useCreativeData("Episode DNA");
  const { s, m, scope } = d;
  const [asked, setAsked] = useState<StepId | "">("");
  const [editing, setEditing] = useState<Omit<Idea, "by" | "at"> | null>(null);
  const [choosing, setChoosing] = useState<Idea | null>(null);
  const [picture, setPicture] = useState<Idea | null>(null);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const step = STEPS.find((x) => x.id === (asked || nextStep(s, scope))) ?? STEPS[0];
  const chosen = decisionFor(s, scope, step.id);
  const ideas = ideasFor(s, scope, step.id);
  const remarks = s.remarks.filter((x) => x.scope === scope);
  const name = workingName(s, scope);
  const done = STEPS.filter((x) => decisionFor(s, scope, x.id)).length;
  return (
    <CreativePage d={d} title="Episode DNA" note={`${name ? `Working name: ${name}. ` : ""}${done} of ${STEPS.length} steps have a choice.`}
      action={d.canEdit ? <button type="button" className="button button-primary" onClick={() => setEditing({ id: "", scope, stepId: step.id, title: "", text: "", link: "", assetId: "" })}>Add an idea</button> : undefined}>
      <div className="notebook">
        <aside className="panel" aria-label="Steps">
          <ol className="steps">{STEPS.map((x) => { const y = decisionFor(s, scope, x.id); return <li key={x.id}><button type="button" aria-current={x === step ? "step" : undefined} onClick={() => setAsked(x.id)}><b>{x.title}</b><small>{y ? y.title : ideasFor(s, scope, x.id).length ? "Ideas to compare" : "Nothing yet"}</small></button></li>; })}</ol>
        </aside>
        <div>
          <section className="panel" aria-label={step.title}>
            <header><div><h2>{step.title}</h2><p>{step.hint}</p></div>{chosen ? <Badge colour="done">Chosen</Badge> : null}</header>
            {ideas.length ? <ul className="rows">{ideas.map((x) => {
              const a = x.assetId ? assetById(m, x.assetId) : undefined;
              const now = chosen?.ideaId === x.id;
              return (
                <li key={x.id} className="idea">
                  {a ? <Link href={assetHref(a.id)}><Thumb v={a.versions.at(-1)} kind={a.kind} /></Link> : null}
                  <div><b>{x.title}</b>{now ? <Badge colour="done">Chosen, version {chosen!.n}</Badge> : null}<p>{x.text}</p>{now && (chosen!.title !== x.title || chosen!.text !== x.text) ? <p className="returned">Changed after it was chosen. Choose it again to use the new words.</p> : null}<small>{personName(x.by)}, <When at={x.at} /> <FileLink link={x.link}>Open the link</FileLink></small></div>
                  <span className="inline-actions wrap">{d.canApprove ? <button type="button" className="button button-small" onClick={() => setChoosing(x)}>Choose</button> : null}{d.canEdit ? <><button type="button" className="text-button" onClick={() => setEditing(x)}>Edit</button><button type="button" className="text-button" onClick={() => setPicture(x)}>{a ? "Change the picture" : "Add a picture"}</button></> : null}</span>
                </li>
              );
            })}</ul> : <p className="empty">No ideas yet.</p>}
          </section>
          <section className="panel" aria-label="Conversation">
            <h2>Conversation</h2>
            <p>One conversation for all steps, so nobody has to look for it.</p>
            {remarks.length ? <ul className="rows">{remarks.map((x) => <li key={x.id}><div><b>{personName(x.by)}</b><p>{x.text}</p><small>{STEPS.find((y) => y.id === x.stepId)!.title} · <When at={x.at} /></small></div></li>)}</ul> : <p className="quiet">Nothing yet.</p>}
            {d.canEdit ? <form className="entry-row" onSubmit={(e) => { e.preventDefault(); const bad = changeCreative((x, act) => addRemark(x, scope, step.id, text, act)); setProblem(bad); if (!bad) setText(""); }}><TextField label={`About ${step.title.toLowerCase()}`} value={text} onChange={setText} /><button className="button button-small">Send</button></form> : null}
            <Problem text={problem} />
          </section>
        </div>
      </div>
      {editing ? <FormModal title={editing.id ? `Edit ${editing.title}` : `Idea for ${step.title.toLowerCase()}`} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeCreative((x, act) => saveIdea(x, r, act))}>{(r, set) => <><TextField label="Title" value={r.title} onChange={(title) => set({ title })} /><Area label="Description" rows={4} value={r.text} onChange={(t) => set({ text: t })} /><TextField label="Link, for example to Figma" placeholder="https://" value={r.link} onChange={(link) => set({ link })} /></>}</FormModal> : null}
      {choosing ? <FormModal title={`Choose ${choosing.title}`} saveLabel="Choose" initial={{ level: (chosen?.level ?? "episode") as Level, reason: "" }} onClose={() => setChoosing(null)} onSave={(r) => changeCreative((x, act) => choose(x, choosing.id, r.level, r.reason, act))}>{(r, set) => <><p>The other ideas stay here.{chosen ? " Work made for the earlier choice will be marked for a check." : ""} Nothing becomes public by choosing it.</p><SelectField label="What kind of decision" value={r.level} options={LEVELS} onChange={(level) => set({ level: level as Level })} /><Area label={chosen ? "Why it changes" : "Why, if you want"} value={r.reason} onChange={(reason) => set({ reason })} /></>}</FormModal> : null}
      {picture ? <PickFile title={`Picture for ${picture.title}`} scope={scope} pin={false} onPick={(r) => changeCreative((x, act) => saveIdea(x, { ...picture, assetId: r.assetId }, act))} onClose={() => setPicture(null)} /> : null}
    </CreativePage>
  );
}
