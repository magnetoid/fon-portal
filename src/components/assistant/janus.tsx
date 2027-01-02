"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TOOLS, type Tool, type Turn } from "@/data/assistant";
import { saveDraft, send, useAssistant } from "@/data/assistant-store";
import { DRAFT_TALK, removeTalk, startTalk, talkKey, touchTalk, useTalks } from "@/data/janus-store";
import { functionsFor } from "@/data/modules";
import { AREAS } from "@/data/settings";
import { useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { Problem } from "../purchases/parts";
import { useFigureLines } from "../reports/ask";
import { askPortal } from "../settings/google-access";
import { When } from "../shared/activity";
import { useWorkspace } from "../workspace";
import { Composer } from "./composer";
import { JanusConversation, useJanus } from "./live";
import { TurnView } from "./thread";
import { usePlace, useWorld } from "./world";

const href = (id: string) => `/janus?talk=${encodeURIComponent(id)}`;
const QUICK = ["What should I do next?", "What is due today?", "Open the last edition’s profile"];

/** A whole page to talk with Janus. Where Janus is not connected, the portal's own rules answer, and the page says so. */
export function JanusScreen() {
  const janus = useJanus();
  if (janus.loading) return <div className="work"><div className="page-heading"><div><h1>Janus</h1><p>One moment…</p></div></div></div>;
  return janus.live ? <LivePage janus={janus} /> : <RulesPage why={janus.problem || (janus.state?.ready && !janus.state.on ? "Janus is switched off in Settings, AI & MCP." : "")} />;
}

/** What this role or person can open, as the sidebar of both pages shows it. */
function Reach({ roleId, scope }: { roleId: string; scope: string }) {
  const { grants } = useSettings(), reach = functionsFor(grants, scope, roleId);
  return <dl>{AREAS.filter((a) => reach.some((f) => f.area === a)).map((a) => <div key={a}><dt>{a}</dt><dd>{reach.filter((f) => f.area === a).map((f) => f.name).join(", ")}</dd></div>)}</dl>;
}
const millions = (n: number) => (n / 1_000_000).toLocaleString("en-GB", { maximumFractionDigits: 1 });

function LivePage({ janus: { state, talks, load } }: { janus: ReturnType<typeof useJanus> }) {
  const { roleId, episodeId } = useWorkspace();
  const router = useRouter();
  const talk = useSearchParams().get("talk") ?? "", open = talks.find((t) => t.id === talk);
  const scopes = useScopes(), scope = episodeId === "global" ? "company" : episodeId;
  const [problem, setProblem] = useState("");
  async function remove() {
    if (!window.confirm("Delete this conversation? What you saved from it stays.")) return;
    const r = await askPortal(`/api/janus?talk=${talk}`, "DELETE");
    setProblem("problem" in r ? r.problem : "");
    if ("data" in r) { await load(); router.push("/janus"); }
  }
  return (
    <div className="work">
      <div className="page-heading"><div><h1>Janus</h1><p><span className="badge badge-done">Connected</span> Ask in your own words, in any language.</p></div></div>
      <Problem text={problem} />
      <div className="chat janus">
        <nav aria-label="Conversations with Janus">
          <Link className="button button-small" href="/janus">New conversation</Link>
          <h2>Conversations</h2>
          {talks.map((t) => <Link key={t.id} href={href(t.id)} aria-current={t.id === talk ? "page" : undefined}>{t.title}</Link>)}
          {talks.length ? null : <p className="quiet">None yet</p>}
        </nav>
        <section className="conversation" aria-label={open?.title ?? "New conversation"}>
          <header><h2>{open?.title ?? "New conversation"}</h2>{open ? <button type="button" className="text-button" onClick={() => void remove()}>Delete</button> : null}</header>
          <JanusConversation talk={talk} label="Message Janus…" hello="What do you want to work on?" place={{ scope: episodeId === "global" ? "all" : episodeId, page: "", record: "", name: "" }} onStart={(id) => { router.replace(href(id)); void load(); }} onAnswer={() => void load()} />
        </section>
        <aside aria-label="What Janus may use">
          <h2>What Janus may use</h2>
          <p>Only what you may open yourself, in {scopes.find((s) => s.id === scope)?.label ?? "Company"} and your other events. It saves nothing without you.</p>
          <Reach roleId={roleId} scope={scope} />
          <p className="quiet">Only you can read your conversations. What Janus reads goes to the AI service behind it.</p>
          {state ? <p className="quiet">This month everybody together used {millions(state.used)} of {millions(state.monthTokens)} million tokens.</p> : null}
        </aside>
      </div>
    </div>
  );
}

function RulesPage({ why }: { why: string }) {
  const { roleId, episodeId } = useWorkspace();
  const router = useRouter();
  const asked = useSearchParams().get("talk");
  const talks = useTalks().filter((t) => t.roleId === roleId);
  const talk = talks.find((t) => t.id === asked);
  const key = talkKey(talk?.id ?? DRAFT_TALK);
  const records = useWorld(roleId, episodeId);
  const place = usePlace(records, episodeId);
  const world = { ...records, figures: useFigureLines(roleId, place.scope) };
  const turns = useAssistant().threads[key] ?? [];
  const [tool, setTool] = useState<Tool>("work");
  const [model, setModel] = useState("normal");
  const field = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const lines = useRef<HTMLOListElement>(null);
  useEffect(() => { field.current?.focus(); }, [key]);
  useEffect(() => { const li = lines.current?.children[(turns.length - 1) * 2] as HTMLElement | undefined; if (box.current && li) box.current.scrollTop = li.offsetTop; }, [turns.length, key]);

  function ask(text: string, use: Tool = tool, files: Turn["files"] = []): string {
    const id = talk?.id ?? crypto.randomUUID();
    const bad = send(talkKey(id), world, { text, tool: use, model, place, files });
    if (bad) return bad;
    if (talk) touchTalk(id);
    else { startTalk(id, roleId, text); saveDraft(talkKey(DRAFT_TALK), ""); router.push(href(id)); }
    return "";
  }
  const scope = place.scope === "all" ? "company" : place.scope;
  return (
    <div className="work">
      <div className="page-heading"><div><h1>Janus</h1><p><span className="badge badge-review">Not connected</span> {why || "For now the portal answers from its own records."}</p></div></div>
      <div className="chat janus">
        <nav aria-label="Conversations with Janus">
          <Link className="button button-small" href="/janus">New conversation</Link>
          <h2>Conversations</h2>
          {talks.map((t) => <Link key={t.id} href={href(t.id)} aria-current={t.id === talk?.id ? "page" : undefined}>{t.title}</Link>)}
          {talks.length ? null : <p className="quiet">None yet</p>}
        </nav>
        <section className="conversation" aria-label={talk?.title ?? "New conversation"}>
          <header><h2>{talk?.title ?? "New conversation"}</h2>{talk ? <button type="button" className="text-button" onClick={() => { if (window.confirm("Delete this conversation? Tasks and pages you confirmed stay.")) { removeTalk(talk.id); router.push("/janus"); } }}>Delete</button> : null}</header>
          <div className="janus-talk" ref={box}>
            {turns.length ? null : (
              <div className="assistant-start">
                <b>What do you want to work on?</b>
                <p>Ask about tasks, events, figures and company knowledge, or attach a file from the library. Nothing changes before you confirm it.</p>
                <div className="inline-actions wrap">{QUICK.map((q) => <button key={q} type="button" className="button button-small" onClick={() => ask(q, "work")}>{q}</button>)}</div>
              </div>
            )}
            <ol ref={lines} aria-live="polite" className="assistant-lines">{turns.map((t) => <TurnView key={t.id} t={t} id={key} world={world} onAgain={(x) => send(key, world, x)} />)}</ol>
          </div>
          <Composer key={key} id={key} label="Message Janus…" tools={TOOLS} tool={tool} onTool={(t) => setTool(t as Tool)} model={model} onModel={setModel} scope={scope} field={field} onSend={(text, files) => ask(text, tool, files)} />
        </section>
        <aside aria-label="What Janus may use">
          <h2>What Janus may use</h2>
          <p>The same records and files as the role you preview, in {world.scopes.find((s) => s.id === scope)?.label ?? "Company"}. Never more.</p>
          <Reach roleId={roleId} scope={scope} />
          {talk ? <p className="quiet">Last message <When at={talk.at} /></p> : null}
          <p className="quiet">Conversations are saved in this browser only.</p>
        </aside>
      </div>
    </div>
  );
}
