"use client";

import { useState } from "react";
import { ADMIN_ID, canOpen, checkUser, PRESETS, type Team, type User } from "@/data/settings";
import { endsOf, endText, whyNotEnds } from "@/data/access-end";
import { saveRecord, useSettings, useTeams } from "@/data/settings-store";
import { useWork } from "@/data/work-store";
import { useScopes } from "@/data/setup-store";
import type { ScopeOption } from "@/data/work";
import { SelectField, TextField } from "../work/fields";
import { FormModal } from "./form-modal";
import { EndingSoon, LastDays } from "./last-days";
import { HandOver, HandOverButton, openWorkOf } from "./hand-over";

const has = (query: string, ...texts: string[]) => texts.join(" ").toLowerCase().includes(query.trim().toLowerCase());

function placesOf(user: User, scopes: ScopeOption[]) {
  const open = scopes.filter((s) => canOpen({ ...user, active: true }, s.id));
  const given = user.id === ADMIN_ID ? open : scopes.filter((s) => user.scopes.includes(s.id));
  return given.length === scopes.length && !given.some((s) => user.ends?.[s.id]) ? "All episodes" : given.map((s) => s.label + endText(user.ends, s.id)).join(", ") || "No episodes";
}

export function UsersView() {
  const { users, teams } = useSettings();
  const scopes = useScopes();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<User | null>(null);
  const [leaving, setLeaving] = useState<User | null>(null);
  const work = useWork();
  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? "No team";
  const found = users.filter((u) => has(query, u.name, u.email, u.title, teamName(u.teamId)));
  return (
    <section className="panel">
      <header>
        <div><h2>Users</h2><p>Switching a user off keeps their assignments and history.</p></div>
        <button type="button" className="button button-primary" onClick={() => setEditing({ id: crypto.randomUUID(), name: "", email: "", title: "", teamId: "", presetId: "creative", scopes: [], active: true })}>Add user</button>
      </header>
      <input type="search" aria-label="Search users" placeholder="Search users…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="rows">
        {found.map((u) => (
          <li key={u.id}>
            <div><b>{u.name}</b><small>{teamName(u.teamId)} · {PRESETS.find((p) => p.id === u.presetId)?.label} · {placesOf(u, scopes)}</small></div>
            <span className={u.active ? "badge badge-done" : "badge"}>{u.active ? "Active" : "Switched off"}</span>
            <HandOverButton items={work} person={u} onOpen={() => setLeaving(u)} />
            <button type="button" className="button button-small" aria-label={`Manage ${u.name}`} onClick={() => setEditing(u)}>Manage</button>
          </li>
        ))}
      </ul>
      {found.length ? null : <p className="empty">No users match.</p>}
      <EndingSoon people={users} places={scopes} />
      {editing ? (
        <FormModal
          title={editing.name ? `Manage ${editing.name}` : "Add user"}
          initial={editing}
          saveLabel="Save user"
          onClose={() => setEditing(null)}
          onSave={(user) => {
            const old = users.find((u) => u.id === user.id), wrong = checkUser(user, users) || whyNotEnds(endsOf(user.ends, user.scopes), old?.ends);
            if (wrong) return wrong;
            const next = { ...user, name: user.name.trim(), ends: endsOf(user.ends, user.scopes) }, before = users.find((u) => u.id === user.id);
            saveRecord("users", next);
            const left = before && ((before.active && !next.active) || (!!before.teamId && before.teamId !== next.teamId) || before.scopes.some((s) => !next.scopes.includes(s)));
            if (left && openWorkOf(work, next.id).length) setLeaving(next);
          }}
        >
          {(user, set) => (
            <>
              <div className="record-fields">
                <TextField label="Name" value={user.name} onChange={(name) => set({ name })} />
                <TextField label="Work email" type="email" value={user.email} onChange={(email) => set({ email })} />
                <TextField label="Role title" value={user.title} onChange={(title) => set({ title })} />
                <SelectField label="Team" value={user.teamId} empty="No team" options={teams.map((t) => ({ id: t.id, label: t.name }))} onChange={(teamId) => set({ teamId })} />
                <SelectField label="Role preset" value={user.presetId} options={PRESETS} onChange={(presetId) => set({ presetId })} />
              </div>
              <fieldset className="choices">
                <legend>Episodes this person can open</legend>
                {scopes.map((s) => (
                  <label key={s.id} className="check">
                    <input type="checkbox" checked={user.id === ADMIN_ID || user.scopes.includes(s.id)} disabled={user.id === ADMIN_ID} onChange={(e) => set({ scopes: e.target.checked ? [...user.scopes, s.id] : user.scopes.filter((x) => x !== s.id) })} /> {s.label}
                  </label>
                ))}
              </fieldset>
              {user.id === ADMIN_ID ? null : <LastDays places={scopes.filter((s) => user.scopes.includes(s.id))} ends={user.ends} onChange={(ends) => set({ ends })} />}
              <label className="check"><input type="checkbox" checked={user.active} onChange={(e) => set({ active: e.target.checked })} /> Active</label>
            </>
          )}
        </FormModal>
      ) : null}
      {leaving && !editing ? <HandOver key={leaving.id} person={leaving} people={users.filter((u) => u.active && u.id !== ADMIN_ID).map((u) => ({ id: u.id, name: u.name, mayOpen: (scope) => canOpen(u, scope) }))} onClose={() => setLeaving(null)} /> : null}
    </section>
  );
}

export function TeamsView() {
  const { teams, members: membersOf } = useTeams();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Team | null>(null);
  const found = teams.filter((t) => has(query, t.name, t.description));
  return (
    <section className="panel">
      <header>
        <div><h2>Teams</h2><p>Teams group people. They do not give access.</p></div>
        <button type="button" className="button button-primary" onClick={() => setEditing({ id: crypto.randomUUID(), name: "", description: "" })}>Add team</button>
      </header>
      <input type="search" aria-label="Search teams" placeholder="Search teams…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="rows">
        {found.map((t) => {
          const members = membersOf(t.id).map((u) => u.name);
          return (
            <li key={t.id}>
              <div><b>{t.name}</b><small>{members.join(", ") || "Nobody yet"}</small></div>
              <button type="button" className="button button-small" aria-label={`Edit ${t.name}`} onClick={() => setEditing(t)}>Edit team</button>
            </li>
          );
        })}
      </ul>
      {found.length ? null : <p className="empty">No teams match.</p>}
      {editing ? (
        <FormModal
          title={editing.name ? `Edit ${editing.name}` : "Add team"}
          initial={editing}
          saveLabel="Save team"
          onClose={() => setEditing(null)}
          onSave={(team) => {
            const name = team.name.trim();
            if (!name) return "Enter a team name.";
            if (teams.some((t) => t.id !== team.id && t.name.toLowerCase() === name.toLowerCase())) return "Another team already has this name.";
            saveRecord("teams", { ...team, name });
          }}
        >
          {(team, set) => (
            <>
              <TextField label="Team name" value={team.name} onChange={(name) => set({ name })} />
              <label className="field stacked"><span>Description</span><textarea rows={3} value={team.description} onChange={(e) => set({ description: e.target.value })} /></label>
            </>
          )}
        </FormModal>
      ) : null}
    </section>
  );
}
