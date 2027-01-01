"use client";

import { useState } from "react";
import { connectionGaps, connectionKey, connectionStatus, EMPTY_CONNECTION, isSecretRef, PROVIDERS, type Connection } from "@/data/settings";
import { mayRun } from "@/data/me";
import { updateSettings, useSettings } from "@/data/settings-store";
import { formatDate, safeLink, type Scope } from "@/data/work";
import { useScopes } from "@/data/setup-store";
import { useWorkspace } from "../workspace";
import { DateField, SelectField, TextField } from "../work/fields";
import { Area } from "../artists/parts";
import { connectionState, COVERS } from "@/data/connections";
import { AgentAccess } from "./agent-access";
import { GoogleAccess, useConnections } from "./google-access";
import { FormModal } from "./form-modal";

export function IntegrationsView() {
  const real = useConnections();
  const { connections, messages } = useSettings();
  const pending = messages.filter((m) => !m.outcome || m.outcome === "Blocked").length;
  const { episodeId } = useWorkspace();
  const scopes = useScopes();
  const [scope, setScope] = useState<Scope>(scopes.find((s) => s.id === episodeId)?.id ?? "company");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const stateOf = (id: string) => { const c = real.list?.find((x) => x.service === COVERS[id]); return c ? connectionState(c) : { label: connectionStatus(connections[connectionKey(scope, id)]), look: "badge" }; };
  const works = PROVIDERS.filter((p) => real.list?.some((c) => c.service === COVERS[p.id])).map((p) => p.id);
  const found = PROVIDERS.filter((p) => `${p.id} ${p.use}`.toLowerCase().includes(query.trim().toLowerCase()));

  function save(c: Connection): string | void {
    if (c.baseUrl && !safeLink(c.baseUrl)) return "The address must start with https://";
    if ([c.secretRef, c.liveSecretRef].some((x) => x && !isSecretRef(x))) return "Enter only where the secret is kept, such as vault/gmail/staging. Never paste the secret itself.";
    updateSettings({ connections: { ...connections, [connectionKey(scope, editing!)]: { ...c } } });
  }

  return (
    <section>
    <GoogleAccess real={real} />
    <AgentAccess />
    <section className="panel">
      <h2>Connected services</h2>
      <p>The {PROVIDERS.length} services the portal is planned to use. {works.length ? `${works.join(", ")}: connected.` : "None is connected yet."} For the others you can write down who looks after them, so they are ready when their account arrives.</p>
      <div className="view-options">
        <SelectField label="Episode" value={scope} options={scopes} onChange={setScope} />
        <TextField label="Search" type="search" value={query} onChange={setQuery} />
      </div>
      <ul className="rows">
        {found.map((p) => {
          const connection = connections[connectionKey(scope, p.id)];
          return (
            <li key={p.id}>
              <div><b>{p.id}</b><small>{p.use}{connection?.owner ? ` · ${connection.owner}` : ""}</small>{connection?.checkedOn ? <small>Checked {formatDate(connection.checkedOn)} {connection.checkedOn.slice(0, 4)}{connection.checkNote ? `: ${connection.checkNote}` : ""}</small> : null}{p.id === "Gmail" && pending ? <small>{pending} {pending === 1 ? "message waits" : "messages wait"} in the outbox</small> : null}</div>
              <span className={stateOf(p.id).look}>{stateOf(p.id).label}</span>
              <button type="button" className="button button-small" disabled={!mayRun(scope)} aria-label={`Configure ${p.id}`} onClick={() => setEditing(p.id)}>Configure</button>
            </li>
          );
        })}
      </ul>
      {found.length ? null : <p className="empty">No services match.</p>}
      {editing ? (
        <FormModal title={editing} initial={connections[connectionKey(scope, editing)] ?? EMPTY_CONNECTION} saveLabel="Save configuration" onClose={() => setEditing(null)} onSave={save}>
          {(c, set) => (
            <>
              <p>{PROVIDERS.find((p) => p.id === editing)!.use}.</p>
              <div className="record-fields two">
                <TextField label="Owner" value={c.owner} onChange={(owner) => set({ owner })} />
                <TextField label="Account name or ID" value={c.account} onChange={(account) => set({ account })} />
              </div>
              <Area label="How work goes on without the connection" rows={2} value={c.fallback ?? ""} onChange={(fallback) => set({ fallback })} />
              <details className="finance-more stacked"><summary>More, for a developer</summary>
                <p>The first account and secret are for tests, the second ones for the live service.</p>
                <div className="record-fields two">
                  <TextField label="Who compares the records" value={c.reconciler ?? ""} onChange={(reconciler) => set({ reconciler })} />
                  <TextField label="Where the secret is kept" placeholder="vault/service/staging" autoComplete="off" value={c.secretRef} onChange={(secretRef) => set({ secretRef })} />
                  <TextField label="Service address" type="url" placeholder="https://" value={c.baseUrl} onChange={(baseUrl) => set({ baseUrl })} />
                  <TextField label="Permissions it needs" value={c.scopes} onChange={(scopes) => set({ scopes })} />
                  <TextField label="Live account" value={c.liveAccount ?? ""} onChange={(liveAccount) => set({ liveAccount })} />
                  <TextField label="Where the live secret is kept" placeholder="vault/service/live" autoComplete="off" value={c.liveSecretRef ?? ""} onChange={(liveSecretRef) => set({ liveSecretRef })} />
                  <TextField label="Events it reports" placeholder="order.paid, order.refunded" value={c.events ?? ""} onChange={(events) => set({ events })} />
                  <DateField label="Last checked on" value={c.checkedOn ?? null} onSave={(checkedOn) => set({ checkedOn })} />
                  <TextField label="What the check found" value={c.checkNote ?? ""} onChange={(checkNote) => set({ checkNote })} />
                </div>
              </details>
              {connectionGaps(c).length ? <details><summary>{connectionGaps(c).length} things still to fill in</summary><ul className="warnings">{connectionGaps(c).map((x) => <li key={x}>{x}</li>)}</ul></details> : <p className="stacked">The record is complete.</p>}
              <p className="quiet">This looks only at what is written here. It does not call the service.</p>
              <p className="quiet stacked">Never paste a password or key here. Enter only the place where it is kept.</p>
              <label className="check"><input type="checkbox" checked={c.disabled} onChange={(e) => set({ disabled: e.target.checked })} /> Switch off for this episode</label>
            </>
          )}
        </FormModal>
      ) : null}
    </section>
    </section>
  );
}
