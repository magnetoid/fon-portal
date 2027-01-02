"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { threadKey, TOOLS, type Tool, type Turn } from "@/data/assistant";
import { clearThread, send, useAssistant } from "@/data/assistant-store";
import { useWorkspace } from "../workspace";
import { Composer } from "./composer";
import { JanusConversation, useJanus } from "./live";
import { TurnView } from "./thread";
import { useFigureLines } from "../reports/ask";
import { usePlace, useWorld } from "./world";
import { newDraft, WorkMode } from "./work-mode";
import { saveWorkDraft } from "@/data/work-mode-store";

/** Beside the page, never over a dialog. The page stays usable, and the conversation stays when the page changes. */
export default function AssistantPanel({ onClose }: { onClose: () => void }) {
  const { roleId, episodeId } = useWorkspace();
  const records = useWorld(roleId, episodeId);
  const place = usePlace(records, episodeId);
  const world = { ...records, figures: useFigureLines(roleId, place.scope) };
  const id = threadKey(roleId, episodeId);
  const turns = useAssistant().threads[id] ?? [];
  const [tool, setTool] = useState<Tool>("work");
  const [model, setModel] = useState("normal");
  const [mode, setMode] = useState<"copilot" | "work">("copilot");
  const [draftId, setDraftId] = useState("");
  const janus = useJanus(), [talk, setTalk] = useState("");
  const draftScope = place.scope === "all" ? "company" : place.scope;
  const field = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLOListElement>(null);
  useEffect(() => { field.current?.focus(); }, []);
  // The newest question goes to the top, so its answer is in view.
  useEffect(() => { const li = end.current?.children[(turns.length - 1) * 2] as HTMLElement | undefined; if (li) li.closest(".assistant-talk")!.scrollTop = li.offsetTop; }, [turns.length]);
  const ask = (text: string, use: Tool = tool, files: Turn["files"] = []) => { const bad = send(id, world, { text, tool: use, model, place, files }); field.current?.focus(); return bad; };
  const about = place.name || place.page || "this page";
  const quick = place.record ? [`What is blocking ${place.name.replace(/, C-\d+$/, "")}?`] : ["What should I do next?", "What is due today?", "Open the last edition’s profile"];
  return (
    <aside className="work assistant-panel" aria-label="Assistant" onKeyDown={(e) => { if (e.key === "Escape" && !(e.target as Element).closest("dialog")) onClose(); }}>
      <header><h2>Assistant</h2><span className="inline-actions"><Link className="button button-small" href={janus.live && talk ? `/janus?talk=${talk}` : "/janus"} onClick={onClose}>Open Janus</Link>{janus.live && talk && mode === "copilot" ? <button type="button" className="text-button" aria-label="New conversation" onClick={() => setTalk("")}>New</button> : null}{!janus.live && turns.length && mode === "copilot" ? <button type="button" className="text-button" onClick={() => { if (window.confirm("Remove this conversation? Tasks and pages you confirmed stay.")) clearThread(id); }}>Clear</button> : null}<button type="button" className="button button-small" onClick={onClose}>Close</button></span></header>
      <div className="view-tabs" role="group" aria-label="Mode">
        <button type="button" aria-pressed={mode === "copilot"} onClick={() => setMode("copilot")}>Copilot</button>
        <button type="button" aria-pressed={mode === "work"} onClick={() => setMode("work")}>Work</button>
      </div>
      {mode === "work" ? <WorkMode openId={draftId} onOpen={setDraftId} scope={draftScope} scopes={world.scopes} /> : janus.loading ? <p className="quiet">One moment…</p> : janus.live ? <JanusConversation talk={talk} label="Ask Janus…" hello={`Ask about ${about}`} place={{ scope: place.scope, page: place.page.slice(0, 200), record: place.record, name: place.name.slice(0, 200) }} onStart={setTalk} /> : <>
      <div className="assistant-talk">
        {turns.length ? null : (
          <div className="assistant-start">
            <b>Ask about {about}</b>
            <p>I find what waits, who has it and where to change it. I add or change something only after you confirm.</p>
            <div className="inline-actions wrap">{quick.map((q) => <button key={q} type="button" className="button button-small" onClick={() => ask(q, "work")}>{q}</button>)}<Link className="button button-small" href="/my-work">My Work</Link></div>
          </div>
        )}
        <ol ref={end} aria-live="polite" className="assistant-lines">{turns.map((t) => <TurnView key={t.id} t={t} id={id} world={world} onAgain={(x) => send(id, world, x)} onWork={(from) => { const d = newDraft(draftScope, from); saveWorkDraft(d); setDraftId(d.id); setMode("work"); }} />)}</ol>
      </div>
      <Composer id={id} label="Ask about this workspace…" tools={TOOLS} tool={tool} onTool={(t) => setTool(t as Tool)} model={model} onModel={setModel} scope={place.scope === "all" ? "company" : place.scope} field={field} onSend={(text, files) => ask(text, tool, files)} />
      </>}
      <p className="quiet">{janus.live ? "Janus reads what you may read. Only you see this conversation." : "Answers come from portal records. No AI model is connected, and nothing leaves this browser."}</p>
    </aside>
  );
}
