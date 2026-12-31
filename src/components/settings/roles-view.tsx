"use client";

import { useState } from "react";
import { accessFor, AREAS, canOpen, FUNCTIONS, grantKey, MODULE_NAMES, PRESETS, RIGHTS, type Grants, type PortalFunction, type Right, type User } from "@/data/settings";
import { updateSettings, useSettings } from "@/data/settings-store";
import { scopeLabel, type Scope, type ScopeOption } from "@/data/work";
import { useScopes } from "@/data/setup-store";
import { Select } from "../select";
import { useWorkspace } from "../workspace";
import { SelectField } from "../work/fields";
import { Modal } from "../work/modal";

/** The sample people and rights of this browser. */
export function RolesView() {
  const { grants, users } = useSettings();
  return <RightsTable saved={grants} scopes={useScopes()} usersIn={() => users} onSave={(next) => updateSettings({ grants: next })} />;
}

/** `usersIn` gives everybody with their role in one place. `onSave` returns what went wrong, or nothing. */
export function RightsTable({ saved, scopes, usersIn, onSave }: { saved: Grants; scopes: ScopeOption[]; usersIn: (scope: Scope) => User[]; onSave: (grants: Grants) => string | void | Promise<string | void> }) {
  const { episodeId } = useWorkspace();
  const [scope, setScope] = useState<Scope>(scopes.find((s) => s.id === episodeId)?.id ?? "company");
  const [preset, setPreset] = useState("creative");
  const [userId, setUserId] = useState("");
  const [edited, setEdited] = useState<{ from: Grants; to: Grants } | null>(null);
  // Changes count only on top of the rights they were made on.
  const draft = edited?.from === saved ? edited.to : null;
  const setDraft = (to: Grants | null) => setEdited(to && { from: saved, to });
  const [open, setOpen] = useState<PortalFunction | null>(null);
  const [reviewing, setReviewing] = useState(false);

  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const users = usersIn(scope);
  const user = users.find((u) => u.id === userId);
  const presetId = user?.presetId ?? preset;
  const subject = user ? `person:${user.id}` : `role:${presetId}`;
  const grants = draft ?? saved;
  const access = (fn: PortalFunction, right: Right, from = grants) => accessFor(from, scope, { presetId, user }, fn, right);
  const changed = [...new Set([...Object.keys(saved), ...Object.keys(grants)])].filter((key) => saved[key] !== grants[key]);
  const locked = presetId === "full";
  const hasOwn = Object.keys(grants).some((key) => key.startsWith(`${scope}|${subject}|`));

  function setGrant(fn: PortalFunction, right: Right, value: string) {
    const next = { ...grants };
    const key = grantKey(scope, subject, fn, right);
    if (value) next[key] = value as "allow" | "deny";
    else delete next[key];
    setDraft(next);
  }

  function save(dialog: HTMLDialogElement | null) {
    const finish = (wrong: string | void) => { setProblem(wrong ?? ""); if (!wrong) setEdited(null); dialog?.close(); };
    const answer = onSave(grants);
    if (!(answer instanceof Promise)) return finish(answer);
    setBusy(true);
    void answer.catch(() => "Nothing was saved. Try again.").then((wrong) => { setBusy(false); finish(wrong); });
  }

  return (
    <section className="panel">
      <h2>Roles &amp; permissions</h2>
      <p>A person&apos;s own setting comes before the role. Reporting lines and teams never give access.</p>
      <div className="view-options">
        <SelectField label="Episode" value={scope} options={scopes} onChange={setScope} />
        <SelectField label="Role preset" value={presetId} options={PRESETS} onChange={(v) => { setPreset(v); setUserId(""); }} />
        <SelectField label="Person" value={userId} empty="Everyone with this role" options={users.map((u) => ({ id: u.id, label: u.name }))} onChange={setUserId} />
        <button type="button" className="button" disabled={!hasOwn} onClick={() => setDraft(Object.fromEntries(Object.entries(grants).filter(([key]) => !key.startsWith(`${scope}|${subject}|`))))}>Back to {user ? "role" : "preset"}</button>
      </div>
      {locked ? <p className="quiet">Full access always has every right, so nobody can be shut out.</p> : null}
      {user && !canOpen(user, scope) ? <p className="field-error">{user.name} cannot open {scopeLabel(scopes, scope)}, so nothing here applies.</p> : null}
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      {changed.length ? (
        <div className="save-bar" role="status">
          <b>{changed.length} unsaved {changed.length === 1 ? "change" : "changes"}</b>
          <button type="button" className="button button-small" onClick={() => setDraft(null)}>Discard</button>
          <button type="button" className="button button-small button-primary" onClick={() => setReviewing(true)}>Review and save</button>
        </div>
      ) : null}
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Permissions">
        <table className="work-table matrix">
          <thead><tr><th scope="col">Module</th>{AREAS.map((a) => <th key={a} scope="col">{a}</th>)}</tr></thead>
          <tbody>
            {MODULE_NAMES.map((module) => (
              <tr key={module}>
                <th scope="row">{module}</th>
                {AREAS.map((area) => (
                  <td key={area}>
                    {FUNCTIONS.filter((f) => f.module === module && f.area === area).map((fn) => {
                      const allowed = RIGHTS.filter((r) => access(fn, r.id).allowed).map((r) => r.label);
                      const own = RIGHTS.some((r) => grants[grantKey(scope, subject, fn, r.id)]);
                      return (
                        <button key={fn.name} type="button" className={own ? "cell cell-own" : "cell"} onClick={() => setOpen(fn)}>
                          <b>{fn.name}</b>{" "}
                          <small>{allowed.length === RIGHTS.length ? "Everything" : allowed.join(", ") || "No access"}</small>
                        </button>
                      );
                    })}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="quiet">A coloured edge marks a setting that differs from the {user ? "role" : "preset"}.</p>

      {open ? (
        <Modal label={open.name} onClose={() => setOpen(null)}>
          <h1 className="form-title">{open.name}</h1>
          <p className="quiet">{user?.name ?? PRESETS.find((p) => p.id === presetId)?.label} · {scopeLabel(scopes, scope)}</p>
          <ul className="rows">
            {RIGHTS.map((r) => {
              const now = access(open, r.id);
              return (
                <li key={r.id}>
                  <div><b>{r.label}</b><small>{now.allowed ? "Allowed" : "Not allowed"} · {now.source}</small></div>
                  <Select aria-label={r.label} disabled={locked} value={grants[grantKey(scope, subject, open, r.id)] ?? ""} onChange={(e) => setGrant(open, r.id, e.target.value)}>
                    <option value="">Inherit</option>
                    <option value="allow">Allow</option>
                    <option value="deny">Deny</option>
                  </Select>
                </li>
              );
            })}
          </ul>
          <p className="quiet">Share covers export, print, publish and sharing. Nothing works without Read. Changes wait until you review and save them.</p>
        </Modal>
      ) : null}
      {reviewing ? (
        <Modal label="Review changes" onClose={() => setReviewing(false)}>
          <h1 className="form-title">Review changes</h1>
          <ul className="rows">
            {changed.map((key) => {
              const [place, who, fn, right] = key.split("|");
              const [kind, id] = who.split(":");
              const name = kind === "person" ? users.find((u) => u.id === id)?.name : PRESETS.find((p) => p.id === id)?.label;
              const word = (g?: string) => (g === "allow" ? "Allow" : g === "deny" ? "Deny" : "Inherit");
              return <li key={key}><div><b>{fn} · {RIGHTS.find((r) => r.id === right)?.label}</b><small>{name} · {scopeLabel(scopes, place)}</small></div><span>{word(saved[key])} → {word(grants[key])}</span></li>;
            })}
          </ul>
          <div className="form-actions"><button type="button" className="button button-primary" disabled={busy} onClick={(e) => save(e.currentTarget.closest("dialog"))}>Save permissions</button></div>
        </Modal>
      ) : null}
    </section>
  );
}
