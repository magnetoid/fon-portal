"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { endsOf, endText, whyNotEnds } from "@/data/access-end";
import { isSignedIn, keepColleague } from "@/data/me";
import { changesOf, checkRealPerson, newRealPerson, openPlaces, toUser, type Access, type RealPerson } from "@/data/people-access";
import { PRESETS } from "@/data/settings";
import { useSettings } from "@/data/settings-store";
import { useWork } from "@/data/work-store";
import { LinkOnce } from "../link-once";
import { SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { FormModal } from "./form-modal";
import { HandOver, HandOverButton, openWorkOf } from "./hand-over";
import { UsersView } from "./people-views";
import { EndingSoon, LastDays } from "./last-days";
import { RightsTable, RolesView } from "./roles-view";

/** The real people for a signed-in administrator, the samples where sign-in is off. */
export const UsersScreen = () => (isSignedIn() ? <WithAccess title="Users">{(a, again) => <RealUsers access={a} again={again} />}</WithAccess> : <UsersView />);
export const RolesScreen = () => (isSignedIn() ? <WithAccess title="Roles & permissions">{(a, again) => <RealRoles access={a} again={again} />}</WithAccess> : <RolesView />);

async function put(url: string, body: object): Promise<{ status: number; problem: string }> {
  const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (r?.ok) return { status: r.status, problem: "" };
  const { error } = ((await r?.json().catch(() => null)) ?? {}) as { error?: string };
  return { status: r?.status ?? 0, problem: error ?? "Nothing was saved. The portal does not answer right now." };
}

function WithAccess({ title, children }: { title: string; children: (access: Access, again: () => Promise<void>) => ReactNode }) {
  const isAdmin = !!useWorkspace().me?.isAdmin;
  const [access, setAccess] = useState<Access | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch("/api/people", { cache: "no-store" }).catch(() => null);
    const found = r?.ok ? ((await r.json().catch(() => null)) as Access | null) : null;
    setFailed(!found);
    if (found) setAccess(found);
  }, []);
  useEffect(() => { if (isAdmin) void load(); }, [isAdmin, load]);
  if (isAdmin && access) return <>{failed ? <p role="alert" className="field-error">This list may be old. The portal does not answer right now.</p> : null}{children(access, load)}</>;
  return (
    <section className="panel">
      <h2>{title}</h2>
      {!isAdmin ? <p>Only administrators can see and change this.</p> : failed ? <p role="alert">The list did not load. <button type="button" className="text-button" onClick={() => void load()}>Try again</button></p> : <p role="status">Loading…</p>}
    </section>
  );
}

const ROLES = PRESETS.map(({ id, label }) => ({ id, label }));
const roleName = (id: string) => ROLES.find((r) => r.id === id)?.label ?? id;

function RealUsers({ access: { people, places }, again }: { access: Access; again: () => Promise<void> }) {
  const me = useWorkspace().me;
  const { teams } = useSettings();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<RealPerson | null>(null);
  const [leaving, setLeaving] = useState<RealPerson | null>(null);
  const [linking, setLinking] = useState<RealPerson | null>(null);
  const work = useWork();
  const found = people.filter((p) => `${p.name} ${p.email} ${p.title}`.toLowerCase().includes(query.trim().toLowerCase()));
  const where = (p: RealPerson) => (p.isAdmin ? "Administrator, every place" : places.filter((s) => p.places[s.id]).map((s) => `${s.label}: ${roleName(p.places[s.id])}${endText(p.ends, s.id)}`).join(", ") || "No places yet");
  const isOver = (p: RealPerson) => !p.isAdmin && Object.keys(p.places).length > 0 && !openPlaces(p).length;
  async function save(p: RealPerson): Promise<string | void> {
    const { joined: _joined, ...input } = { ...p, name: p.name.trim(), email: p.email.trim(), title: p.title.trim(), ends: endsOf(p.ends, Object.keys(p.places)) };
    const wrong = checkRealPerson(p) || whyNotEnds(input.ends, people.find((x) => x.id === p.id)?.ends);
    if (wrong) return wrong;
    const { status, problem } = await put("/api/people", input);
    if (!problem) {
      keepColleague({ id: p.id, name: input.name, team: p.team, active: p.active });
      const before = people.find((x) => x.id === p.id);
      const left = before && ((before.active && !p.active) || (!!before.team && before.team !== p.team) || (!p.isAdmin && places.some((s) => (before.isAdmin || before.places[s.id]) && !p.places[s.id])));
      if (left && openWorkOf(work, p.id).length) setLeaving(p);
    }
    if (!problem || status === 409) await again();
    return status === 409 ? "Somebody else changed this person. Nothing was saved. Close this and open them again." : problem;
  }
  return (
    <section className="panel">
      <header>
        <div><h2>Users</h2><p>The people who can sign in. Switching somebody off ends their access at once and keeps their work and history. A last day does the same by itself, for one place.</p></div>
        <button type="button" className="button button-primary" onClick={() => setEditing(newRealPerson())}>Add user</button>
      </header>
      <input type="search" aria-label="Search users" placeholder="Search users…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="rows">
        {found.map((p) => (
          <li key={p.id}>
            <div><b>{p.name}</b><small>{p.email}{p.title ? ` · ${p.title}` : ""}</small><small>{where(p)}</small></div>
            <span className={p.active && p.joined && !isOver(p) ? "badge badge-done" : "badge"}>{!p.active ? "Switched off" : isOver(p) ? "Access ended" : p.joined ? "Active" : "Has not signed in yet"}</span>
            <HandOverButton items={work} person={p} onOpen={() => setLeaving(p)} />
            {p.active ? <button type="button" className="button button-small" aria-label={`Password link for ${p.name}`} onClick={() => setLinking(p)}>Password link</button> : null}
            <button type="button" className="button button-small" aria-label={`Manage ${p.name}`} onClick={() => setEditing(p)}>Manage</button>
          </li>
        ))}
      </ul>
      {found.length ? null : <p className="empty">No users match.</p>}
      <EndingSoon people={people.filter((p) => !p.isAdmin)} places={places} />
      <p className="quiet">Somebody new, or somebody who forgot their password, needs a password link. The portal sends no email yet, so you send the link yourself.</p>
      {editing ? (
        <FormModal title={editing.version ? `Manage ${editing.name}` : "Add user"} initial={editing} saveLabel="Save user" onClose={() => setEditing(null)} onSave={save}>
          {(p, set) => (
            <>
              <div className="record-fields">
                <TextField label="Name" value={p.name} onChange={(name) => set({ name })} />
                <TextField label="Work email" type="email" value={p.email} disabled={p.joined} onChange={(email) => set({ email })} />
                <TextField label="Role title" value={p.title} onChange={(title) => set({ title })} />
                <SelectField label="Team" value={p.team} empty="No team" options={teams.map((t) => ({ id: t.id, label: t.name }))} onChange={(team) => set({ team })} />
              </div>
              {p.joined ? <p className="quiet">They sign in with this email, so it cannot change here.</p> : null}
              <h3>Role in each place</h3>
              {p.isAdmin ? <p className="quiet">Administrators can open and change everything.</p> : (
                <div className="record-fields">
                  {places.map((s) => <SelectField key={s.id} label={s.label} value={p.places[s.id] ?? ""} empty="No access" options={ROLES} onChange={(role) => { const { [s.id]: _old, ...others } = p.places; set({ places: role ? { ...others, [s.id]: role } : others }); }} />)}
                </div>
              )}
              {p.isAdmin ? null : <LastDays places={places.filter((s) => p.places[s.id])} ends={p.ends} onChange={(ends) => set({ ends })} />}
              {p.id === me?.id ? <p className="quiet">You cannot take away your own administrator access.</p> : (
                <>
                  <label className="check"><input type="checkbox" checked={p.isAdmin} onChange={(e) => set({ isAdmin: e.target.checked })} /> Administrator</label>
                  <label className="check"><input type="checkbox" checked={p.active} onChange={(e) => set({ active: e.target.checked })} /> Active</label>
                </>
              )}
            </>
          )}
        </FormModal>
      ) : null}
      {linking ? <LinkOnce title={`Password link for ${linking.name}`} label="Link" ask={["/api/people/link", { person: linking.id }]} page="/set-password"
        intro={linking.joined ? `${linking.name} chooses a new password with this link. Until then the old one works. Afterwards every device has to sign in again.` : `${linking.name} chooses a password with this link and is then signed in.`}
        after={() => `Send it only to ${linking.name}. It works once, until this time tomorrow, and you will not see it again. A new link ends this one.`} onClose={() => { setLinking(null); void again(); }} /> : null}
      {leaving && !editing ? <HandOver key={leaving.id} person={leaving} people={people.filter((x) => x.active).map((x) => ({ id: x.id, name: x.name, mayOpen: (scope) => x.isAdmin || openPlaces(x).includes(scope) }))} onClose={() => setLeaving(null)} /> : null}
    </section>
  );
}

function RealRoles({ access, again }: { access: Access; again: () => Promise<void> }) {
  return (
    <RightsTable saved={access.grants} scopes={access.places} usersIn={(scope) => access.people.map((p) => toUser(p, scope, access.places))}
      onSave={async (grants) => {
        const { status, problem } = await put("/api/people/rights", changesOf(access.grants, grants));
        if (!problem || status === 409) await again();
        return status === 409 ? "Somebody else changed these rights. Nothing was saved. Look at them again and repeat your change." : problem;
      }} />
  );
}
