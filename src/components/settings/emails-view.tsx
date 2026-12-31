"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DEFAULT_RULES, fillIn, messageStatus, testValues, unknownVariables, WORKFLOWS, type EmailRule } from "@/data/settings";
import { retryMessage, runOutbox } from "@/data/outbox-store";
import { queueTest, saveRecord, useSettings } from "@/data/settings-store";
import { SelectField, TextField } from "../work/fields";
import { FormModal } from "./form-modal";

const workflows = WORKFLOWS.map((w) => ({ id: w, label: w }));
const minutes = (value: string) => (value === "" ? null : Number(value));
const badMinutes = (n: number | null) => n !== null && (!Number.isInteger(n) || n < 0);

export function EmailsView() {
  const { rules, defaults } = useSettings();
  const [workflow, setWorkflow] = useState("");
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const editing = rules.find((r) => r.id === editingId);
  const found = rules.filter((r) => (!workflow || r.workflow === workflow) && r.trigger.toLowerCase().includes(query.trim().toLowerCase()));

  function save(rule: EmailRule): string | void {
    const unknown = unknownVariables(rule.subject + rule.body);
    if (!rule.subject.trim() || !rule.body.trim()) return "Enter a subject and a message.";
    if (unknown.length) return `This name is not known: {{${unknown[0]}}}`;
    if (badMinutes(rule.delay) || badMinutes(rule.followUp)) return "Minutes must be a whole number, 0 or more.";
    saveRecord("rules", { ...rule, version: rule.version + 1 });
  }

  return (
    <section className="panel">
      <header>
        <div><h2>Lifecycle emails</h2><p>{rules.length} messages that follow a step in the work. These are not marketing campaigns, and nothing is sent.</p></div>
        <Link href={{ query: { view: "outbox" } }} className="button">View outbox</Link>
      </header>
      <div className="view-options">
        <SelectField label="Workflow" value={workflow} empty="All workflows" options={workflows} onChange={setWorkflow} />
        <TextField label="Search" type="search" value={query} onChange={setQuery} />
      </div>
      <p role="status" className="quiet">{note}</p>
      {WORKFLOWS.filter((w) => found.some((r) => r.workflow === w)).map((w) => (
        <section key={w} aria-label={w}>
          <h3>{w}</h3>
          <ul className="rows">
            {found.filter((r) => r.workflow === w).map((r) => (
              <li key={r.id}>
                <div><b>{r.trigger}</b><small>To the {r.recipient === "staff" ? "staff owner" : "outside contact"} · version {r.version}</small></div>
                <label className="check"><input type="checkbox" aria-label={`${r.trigger} is on`} checked={r.enabled} onChange={(e) => saveRecord("rules", { ...r, enabled: e.target.checked })} /> {r.enabled ? "On" : "Off"}</label>
                <button type="button" className="button button-small" aria-label={`Edit ${r.trigger}`} onClick={() => setEditingId(r.id)}>Edit</button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {found.length ? null : <p className="empty">No messages match.</p>}
      {editing ? (
        <FormModal title={editing.trigger} initial={editing} saveLabel="Save message" onClose={() => setEditingId(null)} onSave={save}>
          {(rule, set) => (
            <>
              <div className="record-fields">
                <SelectField label="Recipient" value={rule.recipient} options={[{ id: "staff", label: "Staff owner" }, { id: "external", label: "Outside contact" }]} onChange={(v) => set({ recipient: v as EmailRule["recipient"] })} />
                <TextField label="Delay (minutes)" type="number" min={0} placeholder={`Default: ${defaults.delay}`} value={rule.delay ?? ""} onChange={(v) => set({ delay: minutes(v) })} />
                <TextField label="One reminder after (minutes)" type="number" min={0} placeholder="No reminder" value={rule.followUp ?? ""} onChange={(v) => set({ followUp: minutes(v) })} />
              </div>
              <div className="stacked"><TextField label="Subject" value={rule.subject} onChange={(subject) => set({ subject })} /></div>
              <label className="field stacked"><span>Message</span><textarea rows={7} value={rule.body} onChange={(e) => set({ body: e.target.value })} /></label>
              <p className="quiet">You can use {"{{recipient}}, {{trigger}}, {{record}}, {{episode}} and {{organisation}}"}.</p>
              <section className="email-preview" aria-label="Preview">
                <small>Preview with sample names · from {defaults.sender || "no sender address yet"}</small>
                <b>{fillIn(rule.subject, testValues(rule, defaults))}</b>
                <p>{fillIn(rule.body, testValues(rule, defaults))}</p>
              </section>
              <div className="inline-actions">
                <button type="button" className="text-button" onClick={() => { const d = DEFAULT_RULES.find((r) => r.id === rule.id)!; set({ subject: d.subject, body: d.body, recipient: d.recipient, delay: null, followUp: null }); }}>Bring back the original</button>
                <button type="button" className="text-button" disabled={!defaults.queue || JSON.stringify(rule) !== JSON.stringify(editing)} onClick={() => { queueTest(rule); setNote(`A test of “${rule.trigger}” is in the outbox.`); setEditingId(null); }}>Put a test in the outbox</button>
              </div>
              {defaults.queue ? null : <p className="quiet">The outbox is switched off in Workspace defaults.</p>}
            </>
          )}
        </FormModal>
      ) : null}
    </section>
  );
}

const STATUSES = ["Scheduled", "Due", "Simulated", "Blocked", "Skipped"] as const;

export function OutboxView() {
  const { messages, defaults } = useSettings();
  const [status, setStatus] = useState("");
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 15_000);
    return () => clearInterval(timer);
  }, [messages]);
  const withStatus = messages.map((m) => ({ ...m, status: messageStatus(m, now) }));
  const count = (s: string) => withStatus.filter((m) => m.status === s).length;
  const found = withStatus.filter((m) => !status || m.status === status).reverse();
  return (
    <section className="panel">
      <header>
        <div><h2>Local outbox</h2><p>Steps in cases and hiring that you take in this browser write their message here once. It shows what would happen to each one. Nothing leaves this browser.</p></div>
        <button type="button" className="button button-primary" disabled={!count("Due")} onClick={runOutbox}>Simulate due messages</button>
      </header>
      <dl className="counts">{STATUSES.map((s) => <div key={s}><dt>{s}</dt><dd>{count(s)}</dd></div>)}</dl>
      <div className="view-options"><SelectField label="Status" value={status} empty="All" options={STATUSES.map((s) => ({ id: s, label: s }))} onChange={setStatus} /></div>
      <ul className="rows">
        {found.map((m) => (
          <li key={m.id}>
            <div><b>{m.subject}</b><small>Due {new Date(m.dueAt).toLocaleString(defaults.format, { dateStyle: "medium", timeStyle: "short", timeZone: defaults.timeZone })}{m.reason ? ` · ${m.reason}` : ""}</small>
              {m.to ? <small>To {m.to}{m.ruleVersion ? ` · from version ${m.ruleVersion} of the message` : ""}</small> : null}
              {m.tries?.length ? <details><summary>{m.tries.length === 1 ? "1 earlier attempt" : `${m.tries.length} earlier attempts`}</summary><ul className="rows">{m.tries.map((t) => <li key={t.at}><small>{new Date(t.at).toLocaleString(defaults.format, { dateStyle: "medium", timeStyle: "short", timeZone: defaults.timeZone })} · {t.reason}</small></li>)}</ul></details> : null}</div>
            <span className="badge">{m.status}</span>
            {m.status === "Blocked" ? <button type="button" className="button button-small" aria-label={`Try again: ${m.subject}`} onClick={() => retryMessage(m.id)}>Try again</button> : null}
          </li>
        ))}
      </ul>
      {found.length ? null : <p className="empty">{messages.length ? "No messages have this status." : <>The outbox is empty. Open a message in <Link href={{ query: { view: "emails" } }}>Lifecycle emails</Link> to add a test.</>}</p>}
    </section>
  );
}
