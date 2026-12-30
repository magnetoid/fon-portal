"use client";

import Link from "next/link";
import { useState } from "react";
import { choiceOf, choose, decisionFor, ideasFor, LEVELS, nextStep, openPart, partDone, progressOf, saveIdea, stepOf, STEPS, stepTitle, workingName, type Creative, type Idea, type Level, type PartId } from "@/data/creative";
import { changeCreative } from "@/data/creative-store";
import { assetById } from "@/data/media";
import { personName } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { assetHref, PickFile, Thumb } from "../media/parts";
import { Badge } from "../production/parts";
import { FileLink } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { SelectField, TextField } from "../work/fields";
import { CreativePage, useCreativeData } from "./parts";
import { StudioTalk } from "./studio-talk";

export function DnaScreen() {
  const d = useCreativeData("Episode DNA");
  const { s, m, scope } = d;
  const [asked, setAsked] = useState<PartId | "">("");
  const [editing, setEditing] = useState<Omit<Idea, "by" | "at"> | null>(null);
  const [choosing, setChoosing] = useState<Idea | null>(null);
  const [picture, setPicture] = useState<Idea | null>(null);
  const part = asked || nextStep(s, scope);
  const step = stepOf(part);
  const choice = choiceOf(part);
  const chosen = decisionFor(s, scope, part);
  const ideas = ideasFor(s, scope, part);
  const name = workingName(s, scope);
  const finished = (x: (typeof STEPS)[number]) => x.parts.every((id) => partDone(s, scope, id));
  return (
    <CreativePage d={d} title="Episode DNA" note={`${name ? `Working name: ${name}. ` : ""}${STEPS.filter(finished).length} of ${STEPS.length} steps are done.`}
      action={<Link href={`/guides?episode=${scope}`} className="button">Production guide</Link>}>
      <div className="notebook">
        <aside className="panel" aria-label="Steps">
          <ol className="steps">{STEPS.map((x, i) => { const note = noteOf(s, scope, x.parts); return <li key={x.title}><button type="button" aria-current={x === step ? "step" : undefined} onClick={() => setAsked(openPart(s, scope, x.parts))}><span className="step-number">{String(i + 1).padStart(2, "0")}</span> <b>{x.title}</b>{note ? <> <small>{note}</small></> : null}</button></li>; })}</ol>
        </aside>
        <StudioTalk d={d} part={part}>
          {step.parts.length > 1 ? <div className="inline-actions wrap" role="group" aria-label={step.title}>{step.parts.map((id) => <button key={id} type="button" className="button button-small" aria-pressed={id === part} onClick={() => setAsked(id)}>{stepTitle(id)}</button>)}</div> : null}
          {choice ? (
            <section aria-label={choice.title}>
              <header><div><h3>{choice.title}</h3><p>{choice.hint}</p></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => setEditing({ id: "", scope, stepId: choice.id, title: "", text: "", link: "", assetId: "" })}>Add an idea</button> : null}</header>
              {ideas.length ? <ul className="rows compare">{ideas.map((x) => {
                const a = x.assetId ? assetById(m, x.assetId) : undefined;
                const now = chosen?.ideaId === x.id;
                return (
                  <li key={x.id} className="idea">
                    {a ? <Link href={assetHref(a.id)}><Thumb v={a.versions.at(-1)} kind={a.kind} /></Link> : null}
                    <div><b>{x.title}</b>{now ? <Badge colour="done">Chosen, version {chosen!.n}</Badge> : null}<p>{x.text}</p>{now && (chosen!.title !== x.title || chosen!.text !== x.text) ? <p className="returned">Changed after it was chosen. Choose it again to use the new words.</p> : null}<small>{personName(x.by)}, <When at={x.at} /> <FileLink link={x.link}>Open the link</FileLink></small></div>
                    <span className="inline-actions wrap">{d.canApprove ? <button type="button" className="button button-small" onClick={() => setChoosing(x)}>Choose</button> : null}{d.canEdit ? <><button type="button" className="text-button" onClick={() => setEditing(x)}>Edit</button><button type="button" className="text-button" onClick={() => setPicture(x)}>{a ? "Change the picture" : "Add a picture"}</button></> : null}</span>
                  </li>
                );
              })}</ul> : <p className="quiet">No ideas yet.</p>}
            </section>
          ) : <Records s={s} scope={scope} part={part} />}
        </StudioTalk>
      </div>
      {editing ? <FormModal title={editing.id ? `Edit ${editing.title}` : `Idea for ${stepTitle(part).toLowerCase()}`} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeCreative((x, act) => saveIdea(x, r, act))}>{(r, set) => <><TextField label="Title" value={r.title} onChange={(title) => set({ title })} /><Area label="Description" rows={4} value={r.text} onChange={(t) => set({ text: t })} /><TextField label="Link, for example to Figma" placeholder="https://" value={r.link} onChange={(link) => set({ link })} /></>}</FormModal> : null}
      {choosing ? <FormModal title={`Choose ${choosing.title}`} saveLabel="Choose" initial={{ level: (chosen?.level ?? "episode") as Level, reason: "" }} onClose={() => setChoosing(null)} onSave={(r) => changeCreative((x, act) => choose(x, choosing.id, r.level, r.reason, act))}>{(r, set) => <><p>The other ideas stay here.{chosen ? " Work made for the earlier choice will be marked for a check." : ""} Nothing becomes public by choosing it.</p><SelectField label="What kind of decision" value={r.level} options={LEVELS} onChange={(level) => set({ level: level as Level })} /><Area label={chosen ? "Why it changes" : "Why, if you want"} value={r.reason} onChange={(reason) => set({ reason })} /></>}</FormModal> : null}
      {picture ? <PickFile title={`Picture for ${picture.title}`} scope={scope} pin={false} onPick={(r) => changeCreative((x, act) => saveIdea(x, { ...picture, assetId: r.assetId }, act))} onClose={() => setPicture(null)} /> : null}
    </CreativePage>
  );
}

/** What the list of steps says under a title: the choice, or that something waits for one. */
function noteOf(s: Creative, scope: string, parts: PartId[]): string {
  const titles = parts.flatMap((id) => decisionFor(s, scope, id)?.title ?? []);
  if (titles.length) return titles.join(", ");
  if (parts.some((id) => ideasFor(s, scope, id).length)) return "Ideas to compare";
  return parts.every((id) => partDone(s, scope, id)) ? "Done" : "";
}

/** Steps that end in the records of another screen, so nothing is ticked off here by hand. */
function Records({ s, scope, part }: { s: Creative; scope: string; part: PartId }) {
  const n = progressOf(s, scope);
  if (part === "outputs") return <section aria-label={stepTitle(part)}><p>{n.needed ? "Change how many pieces the episode needs in Episode outputs, above." : "Nothing is listed yet. Add the first output, and it shows in Episode outputs, above."}</p></section>;
  const [text, href, label] = {
    brief: [n.needed ? `${n.designs} of ${n.needed} pieces have a design link.` : "Choose what to make first.", `/creative-production?episode=${scope}`, "Open Creative production"],
    return: [n.needed ? `${n.results} of ${n.needed} pieces have a file handed in.` : "Choose what to make first.", `/creative-production?episode=${scope}`, "Open Creative production"],
    release: [n.issued ? `${n.issued} ${n.issued === 1 ? "version" : "versions"} of the guide issued.` : "No guide has been issued yet.", `/guides?episode=${scope}`, "Open Hosted guide"],
  }[part as "brief" | "return" | "release"];
  return <section aria-label={stepTitle(part)}><p>{text}</p><p><Link href={href} className="button button-small">{label}</Link></p></section>;
}
