"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { threadKey, TOOLS, type Place, type Tool, type Turn } from "@/data/assistant";
import { send, saveDraft, useAssistant } from "@/data/assistant-store";
import { addRemark, choiceOf, saveOutput, stepTitle, type Output, type PartId } from "@/data/creative";
import { changeCreative } from "@/data/creative-store";
import { personName } from "@/data/work";
import { Composer } from "../assistant/composer";
import { TurnView } from "../assistant/thread";
import { useWorld } from "../assistant/world";
import { When } from "../cases/parts";
import { Problem } from "../purchases/parts";
import { NumberField } from "../work/fields";
import { useWorkspace } from "../workspace";
import type { CreativeData } from "./parts";

const STUDIO_TOOLS = [{ id: "note", label: "Note to the team" }, ...TOOLS.filter((t) => t.id !== "work")];

/** The main pane: outputs, the open step, then notes of people and drafts of the assistant in one line of time. A draft becomes an idea only when somebody saves it, and a choice only when somebody chooses it. */
export function StudioTalk({ d, part, children }: { d: CreativeData; part: PartId; children: ReactNode }) {
  const { roleId } = useWorkspace();
  const { s, scope } = d;
  const world = { ...useWorld(roleId, scope), ideas: d.canEdit };
  const id = threadKey(roleId, scope, true);
  const turns = useAssistant().threads[id] ?? [];
  const [tool, setTool] = useState("note");
  const [model, setModel] = useState("normal");
  const place: Place = { scope, path: "/episode-dna", page: "Episode DNA", record: "", name: stepTitle(part), stepId: choiceOf(part)?.id };
  const again = (t: Turn) => send(id, world, t);
  function onSend(text: string, files: Turn["files"]) {
    if (tool !== "note") return send(id, world, { text, tool: tool as Tool, model, place, files });
    const bad = changeCreative((x, act) => addRemark(x, scope, part, files.length ? `${text}${text.trim() ? ` (${files.map((f) => f.name).join(", ")})` : ""}` : text, act));
    if (!bad) saveDraft(id, "");
    return bad;
  }
  const lines = [
    ...s.remarks.filter((x) => x.scope === scope).map((x) => ({ at: x.at, key: x.id, view: <li key={x.id}><b>{personName(x.by)}</b><p>{x.text}</p><small>{stepTitle(x.stepId)} · <When at={x.at} /></small></li> })),
    ...turns.map((t) => ({ at: t.at, key: t.id, view: <TurnView key={t.id} t={t} id={id} world={world} onAgain={again} /> })),
  ].toSorted((a, b) => a.at.localeCompare(b.at));
  return (
    <section className="panel studio" aria-label="Conversation">
      <Outputs key={`${scope} ${part === "outputs"}`} d={d} open={part === "outputs"} />
      <h2>What should this episode feel like?</h2>
      {children}
      {lines.length ? <ol className="assistant-lines">{lines.map((x) => x.view)}</ol> : <p className="quiet">Nothing written yet.</p>}
      {d.canEdit ? <div className="studio-write"><Composer key={id} id={id} label={`About ${stepTitle(part).toLowerCase()}`} tools={STUDIO_TOOLS} tool={tool} onTool={setTool} model={model} onModel={setModel} scope={scope} onSend={onSend} /></div> : null}
    </section>
  );
}

/** How many pieces the episode needs, next to the talk about them. The rest of each piece is edited in Creative production. */
function Outputs({ d, open }: { d: CreativeData; open: boolean }) {
  const list = d.s.outputs.filter((o) => o.scope === d.scope);
  const total = list.reduce((n, o) => n + o.quantity, 0);
  return (
    <details className="studio-outputs" open={open}>
      <summary>Episode outputs · {total} {total === 1 ? "piece" : "pieces"}</summary>
      {list.length ? <ul className="rows">{list.map((o) => <OutputRow key={o.id} o={o} canEdit={d.canEdit} />)}</ul> : <p className="quiet">Nothing listed yet.</p>}
      <Link href={`/creative-production?episode=${d.scope}`}>Add or change outputs</Link>
    </details>
  );
}
function OutputRow({ o, canEdit }: { o: Output; canEdit: boolean }) {
  const [quantity, setQuantity] = useState<number | null>(o.quantity);
  const [problem, setProblem] = useState("");
  return (
    <li><div><b>{o.title}</b><small>{[o.channel, o.size, o.format].filter(Boolean).join(" · ")}</small><Problem text={problem} /></div>
      {canEdit ? <NumberField label="How many" aria-label={`How many: ${o.title}`} min={1} max={50} value={quantity} onChange={(n) => { setQuantity(n); setProblem(changeCreative((s) => saveOutput(s, { ...o, quantity: n }))); }} /> : <span>{o.quantity}</span>}
    </li>
  );
}
