"use client";

import Link from "next/link";
import { useState } from "react";
import { isStaff, mayOpen, ROLES } from "@/data/dashboard";
import { mayRun } from "@/data/me";
import { functionsFor } from "@/data/modules";
import { byModule, KNOWN_LIMITS, OUTSIDE_STEPS, RUNBOOK, START, WHEN_IT_FAILS } from "@/data/role-guides";
import { accessFor, connectionKey, connectionStatus, FUNCTIONS, PROVIDERS } from "@/data/settings";
import { useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { PrintButton } from "../print-button";
import { SelectField } from "../work/fields";
import { useWorkspace } from "../workspace";

const Steps = ({ list }: { list: string[] }) => <ol className="guide-steps">{list.map((x) => <li key={x}>{x}</li>)}</ol>;

/** The guide follows the rights of the role, so it never explains a screen that the role cannot open. */
export function RoleGuides() {
  const { roleId, episodeId } = useWorkspace();
  const { grants, connections } = useSettings();
  const scopes = useScopes();
  const full = roleId === "full" && mayRun("company");
  const [chosen, setChosen] = useState(roleId);
  const role = full ? chosen : roleId;
  const places = scopes.filter((s) => episodeId === "all" || s.id === (episodeId === "global" ? "company" : episodeId)).map((s) => s.id);
  const open = FUNCTIONS.filter((fn) => places.some((scope) => (role === roleId ? functionsFor(grants, scope, roleId).includes(fn) : accessFor(grants, scope, { presetId: role }, fn, "read").allowed)));
  const label = ROLES.find((r) => r.id === role)!.label;
  const known = PROVIDERS.map((p) => ({ p, c: connections[connectionKey("company", p.id)] })).filter((x) => x.c);
  return (
    <div className="work setup" id="role-guide">
      <div className="page-heading"><div><h1>Role guide: {label}</h1><p>{isStaff(role) ? "What to do first, and how work goes through each part." : "For somebody outside FoN. Print it, or read it with them."}</p></div><PrintButton target="role-guide" about={`Guide for ${label}`} className="button" /></div>
      {full ? <div className="view-options"><SelectField label="Guide for" value={role} options={ROLES.map((r) => ({ id: r.id, label: r.label }))} onChange={setChosen} /></div> : null}
      {isStaff(role) ? (
        <>
          <section className="panel" aria-label="Every day"><h2>Every day</h2><Steps list={START} /></section>
          {byModule(open).map(({ module, steps, screens }) => (
            <section key={module} className="panel" aria-label={module}>
              <h2>{module}</h2>
              <Steps list={steps} />
              {screens.length ? <p className="guide-links">{screens.map((s) => (role !== roleId || mayOpen(roleId, s.href.split("?")[0]) ? <Link key={s.name} href={s.href}>{s.name}</Link> : null))}</p> : null}
            </section>
          ))}
        </>
      ) : <section className="panel" aria-label="Your portal"><h2>Your portal</h2><Steps list={OUTSIDE_STEPS[role] ?? []} /></section>}
      <section className="panel" aria-label="When something fails"><h2>When something fails</h2>{isStaff(role) ? <Steps list={WHEN_IT_FAILS} /> : <p>Write to your FoN contact in the portal. Say what you wanted to do and what you saw.</p>}</section>
      {full && role === "full" ? (
        <>
          <section className="panel" aria-label="For administrators"><h2>For administrators</h2><Steps list={RUNBOOK} /><p className="guide-links"><Link href="/settings?view=users">Users</Link><Link href="/settings?view=outbox">Outbox</Link><Link href="/settings?view=history">Change history</Link><Link href="/feedback">All feedback</Link></p></section>
          <section className="panel" aria-label="Who looks after each service">
            <h2>Who looks after each service</h2>
            {known.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="Services"><table className="work-table entry"><thead><tr>{["Service", "Owner", "Compares the records", "Without the connection", "State"].map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead><tbody>{known.map(({ p, c }) => <tr key={p.id}><th scope="row">{p.id}<small>{p.use}</small></th><td>{c.owner || "Nobody yet"}</td><td>{c.reconciler || "Nobody yet"}</td><td>{c.fallback || "Not written yet"}</td><td>{connectionStatus(c)}</td></tr>)}</tbody></table></div> : <p className="empty">No service has a record yet. <Link href="/settings?view=integrations">Open Integrations</Link></p>}
          </section>
          <section className="panel" aria-label="What the portal cannot do yet"><h2>What the portal cannot do yet</h2><ul className="plain-list">{KNOWN_LIMITS.map((x) => <li key={x}>{x}</li>)}</ul></section>
        </>
      ) : null}
    </div>
  );
}
