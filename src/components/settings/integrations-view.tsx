"use client";

import { useState } from "react";
import { connectionKey, connectionStatus, EMPTY_CONNECTION, isSecretRef, PROVIDERS, type Connection } from "@/data/settings";
import { mayRun } from "@/data/me";
import { updateSettings, useSettings } from "@/data/settings-store";
import { safeLink, type Scope } from "@/data/work";
import { useScopes } from "@/data/setup-store";
import { useWorkspace } from "../workspace";
import { SelectField, TextField } from "../work/fields";
import { FormModal } from "./form-modal";

export function IntegrationsView() {
  const { connections } = useSettings();
  const { episodeId } = useWorkspace();
  const scopes = useScopes();
  const [scope, setScope] = useState<Scope>(scopes.find((s) => s.id === episodeId)?.id ?? "company");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const found = PROVIDERS.filter((p) => `${p.id} ${p.use}`.toLowerCase().includes(query.trim().toLowerCase()));

  function save(c: Connection): string | void {
    if (c.baseUrl && !safeLink(c.baseUrl)) return "The address must start with https://";
    if (c.secretRef && !isSecretRef(c.secretRef)) return "Enter only where the secret is kept, such as vault/gmail/staging. Never paste the secret itself.";
    updateSettings({ connections: { ...connections, [connectionKey(scope, editing!)]: { ...c } } });
  }

  return (
    <section className="panel">
      <h2>Integrations &amp; APIs</h2>
      <p>The {PROVIDERS.length} services the portal is planned to use. None is connected yet.</p>
      <div className="view-options">
        <SelectField label="Episode" value={scope} options={scopes} onChange={setScope} />
        <TextField label="Search" type="search" value={query} onChange={setQuery} />
      </div>
      <ul className="rows">
        {found.map((p) => {
          const connection = connections[connectionKey(scope, p.id)];
          return (
            <li key={p.id}>
              <div><b>{p.id}</b><small>{p.use}{connection?.owner ? ` · ${connection.owner}` : ""}</small></div>
              <span className="badge">{connectionStatus(connection)}</span>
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
              <div className="record-fields two">
                <TextField label="Owner" value={c.owner} onChange={(owner) => set({ owner })} />
                <TextField label="Account name or ID" value={c.account} onChange={(account) => set({ account })} />
                <TextField label="Where the secret is kept" placeholder="vault/service/staging" autoComplete="off" value={c.secretRef} onChange={(secretRef) => set({ secretRef })} />
                <TextField label="Service address" type="url" placeholder="https://" value={c.baseUrl} onChange={(baseUrl) => set({ baseUrl })} />
                <TextField label="Permissions it needs" value={c.scopes} onChange={(scopes) => set({ scopes })} />
              </div>
              <p className="quiet stacked">Never paste a password or key here. Enter only the place where it is kept.</p>
              <label className="check"><input type="checkbox" checked={c.disabled} onChange={(e) => set({ disabled: e.target.checked })} /> Switch off for this episode</label>
            </>
          )}
        </FormModal>
      ) : null}
    </section>
  );
}
