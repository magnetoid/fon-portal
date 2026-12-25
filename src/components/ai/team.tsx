"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { activeOf, AI_MODELS, aiHref, aiKey, AI_RIGHTS, AI_ROLES, allow, allowProblem, drift, NEVER, outcome, pause, postOf, resume, roleOf, rollBack, scoreOf, madeOf, STAGE_LABEL, stageOf, versionsOf, type Known, type Stage } from "@/data/ai";
import { changeAi, resetAi, useAi } from "@/data/ai-store";
import { useAccess, useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, personName, scopeLabel, type Scope } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { ModulePage } from "../module-page";
import { Badge } from "../production/parts";
import { FormModal } from "../settings/form-modal";
import { SelectField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { TestTable } from "./tests";
import { Training } from "./training";
import { WorkTab } from "./work";
import { TabRow } from "../tab-row";

const COLOUR: Record<Stage, string> = { none: "", paused: "blocked", preview: "review", working: "done" };
const TABS = [["", "Overview"], ["work", "Work"], ["tests", "Tests"], ["versions", "Versions"], ["train", "Train"]] as const;

export function AiTeam() {
  const s = useAi();
  const params = useSearchParams();
  const router = useRouter();
  const { roleId: viewer, episodeId } = useWorkspace();
  const may = useAccess(viewer);
  const scopes = useScopes().filter((x) => may("AI employees", x.id, "read"));
  const known: Known = { records: useSettings().knowledge, today: useToday() };
  const asked = params.get("scope") ?? (episodeId === "all" || episodeId === "global" ? "company" : episodeId);
  const scope = scopes.some((x) => x.id === asked) ? asked : scopes[0]?.id ?? "company";
  const role = roleOf(params.get("role") ?? "") ?? AI_ROLES.find((r) => stageOf(s, aiKey(r.id, scope)) !== "none") ?? AI_ROLES[0];
  const tab = params.get("tab") ?? "";
  const [results, setResults] = useState(false);
  return (
    <ModulePage module="AI employees" links={[]} title="AI employees" needs="AI employees" note={`${AI_ROLES.length} roles. Each has one version in use for every place it works for.`}
      sample="Sample versions and drafts, saved in this browser only. No AI service is connected." resetLabel="Reset AI employees" resetQuestion="Remove your versions, tests and drafts, and bring back the sample?" onReset={resetAi}>
      <div className="view-options">
        <div className="view-tabs" role="group" aria-label="View">{[["Team", false], ["Results", true]].map(([label, on]) => <button key={String(label)} type="button" aria-pressed={results === on} onClick={() => setResults(!!on)}>{label}</button>)}</div>
        {results ? null : <SelectField label="Employee" value={role.id} options={AI_ROLES.map((r) => ({ id: r.id, label: r.id }))} onChange={(x) => router.push(aiHref(x, scope, tab))} />}
        {results ? null : <SelectField label="Works for" value={scope} options={scopes} onChange={(x) => router.push(aiHref(role.id, x, tab))} />}
      </div>
      {results ? <Results /> : (
        <div className="notebook">
          <aside className="panel ai-list" aria-label="Employees">
            <ul className="steps">{AI_ROLES.map((r) => { const key = aiKey(r.id, scope); const v = activeOf(s, key); return <li key={r.id}><Link href={aiHref(r.id, scope, tab)} aria-current={r === role ? "true" : undefined}><b>{r.id}</b><small>{r.no} · {v ? `Version ${v.n}, ${STAGE_LABEL[stageOf(s, key)].toLowerCase()}` : "Not in use"}</small></Link></li>; })}</ul>
          </aside>
          <div>
            <header className="ai-head"><div><h2>{role.id}</h2><p>{role.does}.</p></div><Badge colour={COLOUR[stageOf(s, aiKey(role.id, scope))]}>{STAGE_LABEL[stageOf(s, aiKey(role.id, scope))]}</Badge></header>
            <TabRow label={role.id}>{TABS.filter(([id]) => id !== "train" || may("AI employees", scope, "edit")).map(([id, label]) => <Link key={id} href={aiHref(role.id, scope, id)} aria-current={tab === id ? "page" : undefined}>{label}</Link>)}</TabRow>
            <div key={`${role.id}|${scope}`} className="ai-body">
              {tab === "work" ? <WorkTab roleId={role.id} scope={scope} known={known} />
                : tab === "tests" ? <section className="panel" aria-label="Tests"><h2>Tests</h2><TestTable roleId={role.id} scope={scope} known={known} canEdit={may("AI employees", scope, "edit")} /></section>
                  : tab === "versions" ? <Versions roleId={role.id} scope={scope} />
                    : tab === "train" && may("AI employees", scope, "edit") ? <Training roleId={role.id} scope={scope} /> : <Overview roleId={role.id} scope={scope} known={known} />}
            </div>
          </div>
        </div>
      )}
    </ModulePage>
  );
}

function Overview({ roleId, scope, known }: { roleId: string; scope: Scope; known: Known }) {
  const s = useAi();
  const may = useAccess(useWorkspace().roleId);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState("");
  const role = roleOf(roleId)!;
  const key = aiKey(roleId, scope);
  const v = activeOf(s, key);
  const post = postOf(s, key);
  const next = s.drafts.find((d) => d.key === key);
  const canApprove = may("AI employees", scope, "approve");
  const { gone, changed } = v ? drift(v, known) : { gone: [], changed: [] };
  const why = allowProblem(s, key);
  return (
    <>
      <section className="panel" aria-label="Version in use">
        <h2>{v ? `Version ${v.n}` : "No version in use"}</h2>
        {post.paused ? <p className="returned">Paused: {post.paused}</p> : null}
        {known.today && gone.length ? <p className="returned">It may no longer use {gone.join(", ")}. It prepares nothing until it is trained again.</p> : null}
        {known.today && changed.length ? <p className="returned">{changed.join(", ")} changed after the tests. Test it again.</p> : null}
        {v ? (
          <>
            <dl className="summary stacked">
              <div><dt>Person responsible</dt><dd>{personName(v.config.owner)}</dd></div>
              <div><dt>Takes over</dt><dd>{personName(v.config.handTo)}</dd></div>
              <div><dt>May</dt><dd>{AI_RIGHTS.filter((r) => v.config.rights.includes(r.id)).map((r) => r.label).join(", ")}</dd></div>
              <div><dt>Reads</dt><dd>{role.places.filter((p) => v.config.places.includes(p.id)).map((p) => p.label).join(", ")}</dd></div>
              <div><dt>Knows</dt><dd>{v.sources.map((x) => `${known.records.find((k) => k.id === x.id)?.title ?? "Removed record"}, version ${x.version}`).join("; ")}</dd></div>
              <div><dt>Model</dt><dd>{AI_MODELS.find((m) => m.id === v.config.model)?.label}, up to {v.config.limit} EUR a run</dd></div>
            </dl>
            {canApprove ? (
              <span className="inline-actions wrap">
                {v.allowed || !v.config.rights.includes("suggest") || post.paused ? null : <button type="button" className="button button-primary" disabled={!!why} onClick={() => setError(changeAi((x, act) => allow(x, key, act)))}>Let it suggest tasks</button>}
                {post.paused ? <button type="button" className="button" onClick={() => setError(changeAi((x, act) => resume(x, key, act)))}>Start again</button> : <button type="button" className="button" onClick={() => setStopping(true)}>Pause</button>}
              </span>
            ) : null}
            {!v.allowed && v.config.rights.includes("suggest") && !post.paused && why ? <p className="quiet stacked">{why}</p> : null}
            {error ? <p role="alert" className="field-error">{error}</p> : null}
          </>
        ) : <p className="empty">Train it, test it and release it first.</p>}
        {next ? <p className="quiet stacked">A new setup is in training. <Link href={aiHref(roleId, scope, "tests")}>See its tests</Link></p> : null}
        {!v && may("AI employees", scope, "edit") ? <Link className="button button-primary stacked" href={aiHref(roleId, scope, "train")}>Train it</Link> : null}
      </section>
      <div className="two-columns">
        <section className="panel"><h2>Its tasks</h2><ul className="plain-list">{(v?.config.tasks ?? role.tasks).map((t) => <li key={t}>{t}</li>)}</ul></section>
        <section className="panel"><h2>Never allowed</h2><ul className="plain-list">{[...role.never, ...NEVER].map((t) => <li key={t}>{t}</li>)}</ul></section>
      </div>
      {stopping ? <FormModal title={`Pause ${roleId}`} saveLabel="Pause" initial={{ reason: "" }} onClose={() => setStopping(false)} onSave={(r) => changeAi((x, act) => pause(x, key, r.reason, act))}>{(r, set) => <><p>Open drafts go to {personName(v!.config.owner)}.</p><Area label="Why does it stop?" value={r.reason} onChange={(reason) => set({ reason })} /></>}</FormModal> : null}
    </>
  );
}

function Versions({ roleId, scope }: { roleId: string; scope: Scope }) {
  const s = useAi();
  const may = useAccess(useWorkspace().roleId);
  const [back, setBack] = useState<number | null>(null);
  const key = aiKey(roleId, scope);
  const post = postOf(s, key);
  const versions = versionsOf(s, key).toReversed();
  return (
    <>
      <section className="panel" aria-label="Versions">
        <h2>Versions</h2>
        {versions.length ? <ul className="rows">{versions.map((v) => {
          const score = scoreOf(v.config.tests, v.results, madeOf(v.config, v.sources));
          return (
            <li key={v.id}>
              <div><b>Version {v.n}</b>{v.n === post.active ? <> <Badge colour="done">In use</Badge></> : null}<p>{v.note}</p><small>{score.right} of {score.total} tests right · Released by {personName(v.by)}, <When at={v.at} />{v.allowed ? ` · May suggest tasks, ${personName(v.allowed.by)}` : " · Preview only"}</small></div>
              {v.n !== post.active && may("AI employees", scope, "approve") ? <button type="button" className="button button-small" onClick={() => setBack(v.n)}>Go back to version {v.n}</button> : null}
            </li>
          );
        })}</ul> : <p className="empty">No versions yet.</p>}
      </section>
      {post.log.length ? <section className="panel" aria-label="History"><h2>History</h2><ul className="rows">{post.log.toReversed().map((x, i) => <li key={i}><div><b>{x.text}</b><small>{personName(x.by)}, <When at={x.at} /></small></div></li>)}</ul></section> : null}
      {back ? <FormModal title={`Go back to version ${back}`} saveLabel="Go back" initial={{ reason: "" }} onClose={() => setBack(null)} onSave={(r) => changeAi((x, act) => rollBack(x, key, back, r.reason, act))}>{(r, set) => <><p>It comes back exactly as it was released. Open drafts of the other version go to a person.</p><Area label="Why do you go back?" value={r.reason} onChange={(reason) => set({ reason })} /></>}</FormModal> : null}
    </>
  );
}

function Results() {
  const s = useAi();
  const work = useWork();
  const scopes = useScopes();
  const { roleId: viewer, episodeId } = useWorkspace();
  const may = useAccess(viewer);
  const rows = s.posts.map((p) => ({ p, v: activeOf(s, p.key) })).flatMap(({ p, v }) => (v && inEpisode(v, episodeId) && may("AI employees", v.scope, "read") ? [{ v, stage: stageOf(s, p.key), o: outcome(s.runs.filter((r) => r.key === p.key), work) }] : []));
  if (!rows.length) return <p className="empty">No AI employee works here yet.</p>;
  return (
    <section className="panel" aria-label="Results">
      <h2>What came of the work</h2>
      <div className="table-scroll">
        <table className="work-table ai-tests">
          <thead><tr>{["Employee", "Prepared", "Usable", "Corrected", "Wrong", "Waits for a person", "Tasks finished", "Cost"].map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead>
          <tbody>{rows.map(({ v, stage, o }) => {
            const places = o.repeated.map((id) => roleOf(v.roleId)!.places.find((p) => p.id === id)?.label);
            return (
              <tr key={v.key}>
                <td><Link href={aiHref(v.roleId, v.scope, "work")}><b>{v.roleId}</b></Link><small>{scopeLabel(scopes, v.scope)} · {STAGE_LABEL[stage]}</small>{places.length ? <small>Corrected more than once: {places.join(", ")}</small> : null}</td>
                <td>{o.prepared}</td><td>{o.good}</td><td>{o.corrected}</td><td>{o.wrong}{o.breaches ? <small>{o.breaches} must not happen</small> : null}</td><td>{o.unread + o.handed}</td><td>{o.tasks ? `${o.done} of ${o.tasks}` : "None added"}</td><td>Not measured</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <p className="quiet stacked">A draft is not a result. Work counts as finished when its task is done. Cost is not measured, because no AI service is connected.</p>
    </section>
  );
}
