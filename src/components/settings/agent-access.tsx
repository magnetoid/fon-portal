"use client";

import { useCallback, useEffect, useState } from "react";
import { KEY_DAYS, keyState, type AgentKey } from "@/data/agents";
import { isSignedIn } from "@/data/me";
import { personName } from "@/data/work";
import { When } from "../cases/parts";
import { Problem } from "../purchases/parts";
import { SelectField, TextField } from "../work/fields";
import { Modal } from "../work/modal";
import { useWorkspace } from "../workspace";

const STATE = { works: ["Works", "badge badge-done"], ended: ["Ended", "badge"], stopped: ["Stopped", "badge"] } as const;
const MAY = [{ id: "read", label: "Only read" }, { id: "change", label: "Read and change" }] as const;
const DOWN = "The portal does not answer right now. Try again.";

/** Keys with which agents and other AI tools work in the portal over MCP. */
export function AgentAccess() {
  const me = useWorkspace().me, on = isSignedIn();
  const [keys, setKeys] = useState<AgentKey[] | null>(null);
  const [problem, setProblem] = useState("");
  const [making, setMaking] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch("/api/agents", { cache: "no-store" }).catch(() => null);
    const found = r?.ok ? ((await r.json().catch(() => null)) as AgentKey[] | null) : null;
    setProblem(found ? "" : DOWN);
    if (found) setKeys(found);
  }, []);
  useEffect(() => { if (on) void load(); }, [on, load]);
  async function stop(k: AgentKey) {
    if (!window.confirm(`Stop the key of ${k.name}? The agent is out at once, and the key never works again.`)) return;
    const r = await fetch(`/api/agents?id=${k.id}`, { method: "DELETE" }).catch(() => null);
    if (r?.ok) return load();
    setProblem(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? DOWN);
  }
  const now = new Date().toISOString();
  return (
    <section className="panel" aria-labelledby="agent-access">
      <header>
        <div><h2 id="agent-access">Agents &amp; AI tools (MCP)</h2><p>Connect Claude, Janus or another AI tool that speaks MCP. It works in your name and never gets more rights than you have.</p></div>
        <button type="button" className="button button-primary" disabled={!on} onClick={() => setMaking(true)}>New key</button>
      </header>
      {on ? null : <p className="quiet">Keys can be made once sign-in is on. This is the sample portal.</p>}
      <Problem text={problem} />
      {keys?.length ? <ul className="rows">{keys.map((k) => {
        const state = keyState(k, now), [label, look] = STATE[state];
        return (
          <li key={k.id}>
            <div><b>{k.name}</b><small>{k.owner === me?.id ? "" : `${personName(k.owner)} · `}{k.mayChange ? "Reads and changes" : "Only reads"} · {state === "stopped" ? <>stopped <When at={k.endedAt!} /></> : <>until <When at={k.until} /></>}</small><small>{k.usedAt ? <>Last used <When at={k.usedAt} /></> : "Never used"}</small></div>
            <span className={look}>{label}</span>
            {state === "works" ? <button type="button" className="button button-small" aria-label={`Stop ${k.name}`} onClick={() => void stop(k)}>Stop</button> : null}
          </li>
        );
      })}</ul> : on && keys ? <p className="empty">No agent has access.</p> : null}
      <details className="finance-more stacked"><summary>What an agent can and cannot do</summary>
        <p><b>Every key</b> reads tasks, pages, calendar dates and the records of the modules, as far as you may see them.</p>
        <p><b>A key that may change</b> also adds tasks, comments, pages and dates, and corrects fields of records. It can propose suppliers, sponsor companies, costs and tasks from a file, and you approve them.</p>
        <p><b>No key</b> approves, publishes, shares, moves money, gives access or deletes. Chat and files stay closed. The history of a task names the agent beside the person.</p>
      </details>
      {making ? <NewKey onClose={() => { setMaking(false); void load(); }} /> : null}
    </section>
  );
}

function NewKey({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState(""), [may, setMay] = useState<(typeof MAY)[number]["id"]>("read"), [days, setDays] = useState<(typeof KEY_DAYS)[number]["id"]>("90");
  const [key, setKey] = useState(""), [problem, setProblem] = useState(""), [busy, setBusy] = useState(false), [copied, setCopied] = useState("");
  async function make() {
    if (!name.trim()) return setProblem("Enter a name for the agent.");
    setBusy(true);
    const r = await fetch("/api/agents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, mayChange: may === "change", days: Number(days) }) }).catch(() => null);
    const x = (await r?.json().catch(() => null)) as { key?: string; error?: string } | null;
    setBusy(false); setProblem(r?.ok && x?.key ? "" : x?.error ?? DOWN);
    if (r?.ok && x?.key) setKey(x.key);
  }
  const address = `${location.origin}/api/mcp`;
  const config = JSON.stringify({ mcpServers: { "fon-portal": { type: "http", url: address, headers: { Authorization: `Bearer ${key}` } } } }, null, 2);
  const copy = (what: string, text: string) => navigator.clipboard.writeText(text).then(() => setCopied(what), () => setProblem("Your browser did not copy it. Select the text and copy it yourself."));
  return (
    <Modal label="New key for an agent" onClose={onClose}>
      <div className="record">
        <h1 className="form-title">New key for an agent</h1>
        {!key ? (
          <>
            <div className="record-fields two stacked">
              <TextField label="Name of the agent" value={name} onChange={setName} />
              <SelectField label="What it may do" value={may} options={MAY} onChange={(x) => setMay(x as typeof may)} />
              <SelectField label="How long it works" value={days} options={KEY_DAYS} onChange={(x) => setDays(x as typeof days)} />
            </div>
            <p className="stacked">{may === "change" ? "It adds and changes tasks, pages, dates and records where you may. Decisions, money and access stay with people." : "It reads what you may read and changes nothing."} What it reads goes to the AI service behind the agent.</p>
            <Problem text={problem} />
            <div className="form-actions"><button type="button" className="button button-primary" disabled={busy} onClick={() => void make()}>{busy ? "One moment…" : "Make the key"}</button></div>
          </>
        ) : (
          <>
            <p>Copy it now. You will not see the key again. Whoever has it can work in your name, so keep it like a password.</p>
            <TextField label="Address" value={address} readOnly onChange={() => {}} />
            <TextField label="Key" value={key} readOnly onChange={() => {}} />
            <p className="quiet">Most tools take both as a setting. The agent sends the key as “Authorization: Bearer”. Tools that only offer a sign-in window cannot connect yet.</p>
            <Problem text={problem} />
            <div className="form-actions"><button type="button" className="button" onClick={() => void copy("config", config)}>{copied === "config" ? "Copied" : "Copy the settings"}</button><button type="button" className="button button-primary" onClick={() => void copy("key", key)}>{copied === "key" ? "Copied" : "Copy the key"}</button></div>
          </>
        )}
      </div>
    </Modal>
  );
}
