"use client";

import Link from "next/link";
import { useState } from "react";
import { mayChange, NOT_YOURS } from "@/data/me";
import { CURRENT_PERSON_ID, NO_OWNER, personName, scopeLabel, workQueue, type DueFilter, type Status, type WorkItem } from "@/data/work";
import { updateWork, useToday, useWork } from "@/data/work-store";
import { useScopes } from "@/data/setup-store";
import { useCases } from "@/data/cases-store";
import { CaseSteps, stepsFor } from "../cases/my-steps";
import { AiSteps, useAiSteps } from "../ai/my-steps";
import { ArtistSteps, useArtistSteps } from "../artists/my-steps";
import { CommercialSteps, useCommercialSteps } from "../commercial/my-steps";
import { FinanceSteps, useFinanceSteps } from "../finance/my-steps";
import { CreativeSteps, useCreativeSteps } from "../creative/my-steps";
import { MarketingSteps, useMarketingSteps } from "../marketing/my-steps";
import { PortalSteps, usePortalSteps } from "../portal/my-steps";
import { WebsiteSteps, useWebsiteSteps } from "../website/my-steps";
import { MerchSteps, useMerchSteps } from "../merchandise/my-steps";
import { HiringSteps, useHiringSteps } from "../people/my-steps";
import { ReportSteps, useReportSteps } from "../reports/my-steps";
import { ProductionSteps, useProductionSteps } from "../production/my-steps";
import { PurchaseSteps, usePurchaseSteps } from "../purchases/my-steps";
import { Mentions, useMentions } from "../shared/activity";
import { useWorkspace } from "../workspace";
import { alertOf, alertRules } from "@/data/alerts";
import { useSettings } from "@/data/settings-store";
import { ConnectionAlert } from "../settings/google-access";
import { ImportAlert } from "../settings/imports";
import { PeriodAlert } from "../settings/personal-data";
import { AlertNote, TeamAlerts, useTeamAlerts } from "./alerts";
import { Comments } from "./comments";
import { DateField, OPTIONS, OwnerField, SelectField, StatusBadge } from "./fields";
import { NewWorkForm } from "./new-work";
import { SampleNote } from "./sample-note";
import { Due } from "./views";
import { TakeIt } from "./take-it";
import { TeamWork } from "./team-work";
import { HeldUp, WaitNote } from "./waits";
import { recordHref } from "./work-record";

type Filter = DueFilter | "stuck";
const DUE_FILTERS: { id: Filter; label: string }[] = [
  { id: "due-first", label: "Earliest first" },
  { id: "due-last", label: "Latest first" },
  { id: "overdue", label: "Overdue" },
  { id: "stuck", label: "Late or stuck" },
  { id: "next-7", label: "Next 7 days" },
  { id: "none", label: "No due date" },
];

export function MyWork() {
  const { episodeId, roleId } = useWorkspace();
  const cases = useCases(roleId);
  const items = useWork();
  const scopes = useScopes();
  const today = useToday();
  const [due, setDue] = useState<Filter>("due-first");
  const [ownerId, setOwnerId] = useState(CURRENT_PERSON_ID);
  const hiring = useHiringSteps(roleId, episodeId, ownerId);
  const artists = useArtistSteps(roleId, episodeId, ownerId);
  const purchases = usePurchaseSteps(roleId, episodeId, ownerId);
  const commercial = useCommercialSteps(roleId, episodeId, ownerId);
  const finance = useFinanceSteps(roleId, episodeId, ownerId);
  const creative = useCreativeSteps(roleId, episodeId, ownerId);
  const marketing = useMarketingSteps(roleId, episodeId, ownerId);
  const merch = useMerchSteps(roleId, episodeId, ownerId);
  const portal = usePortalSteps(roleId, episodeId, ownerId);
  const ai = useAiSteps(roleId, episodeId, ownerId);
  const reports = useReportSteps(roleId, episodeId, ownerId);
  const website = useWebsiteSteps(roleId, episodeId, ownerId);
  const production = useProductionSteps(roleId, episodeId, ownerId);
  const mentioned = useMentions().length;
  const [query, setQuery] = useState("");
  const [showCompleted, setShowCompleted] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const rules = alertRules(useSettings().defaults), alerts = useTeamAlerts(roleId, episodeId);
  const stuck = due === "stuck";
  const queue = workQueue(stuck ? items.filter((i) => alertOf(i, today, rules)) : items, { episodeId, scopes, today, ownerId, query, due: stuck ? "due-first" : due, showCompleted });
  const mine = ownerId === CURRENT_PERSON_ID;
  const groups = [
    { title: mine ? "Waiting on me" : "Under way", tasks: queue.waiting },
    { title: "Ready to start", tasks: queue.ready },
    ...(showCompleted ? [{ title: "Completed", tasks: queue.completed }] : []),
  ];
  // Steps that other modules work out from their own records. The task list stays first.
  const has = (...words: string[]) => words.join(" ").toLowerCase().includes(query.trim().toLowerCase());
  const named = <T extends { text: string; title: string }>(steps: T[]) => steps.filter((s) => has(s.text, s.title));
  const other = {
    cases: stepsFor(cases, episodeId, ownerId).filter((s) => has(s.text, s.party)), hiring: named(hiring), artists: artists.filter((s) => has(s.text, s.artist)),
    production: named(production), purchases: named(purchases), finance: named(finance), creative: named(creative), marketing: named(marketing), merch: named(merch),
    portal: named(portal), website: named(website), commercial: named(commercial), reports: named(reports), ai: named(ai),
  };
  const waiting = Object.values(other).reduce((n, steps) => n + steps.length, 0);
  // Work that leaves the list, for example after a new owner is set, also leaves the pane.
  const selected = groups.flatMap((g) => g.tasks).find((t) => t.id === selectedId);

  return (
    <div className="work">
      <div className="page-heading">
        <h1>My Work</h1>
        <button type="button" className="button button-primary" onClick={() => setAdding(true)}>New work request</button>
      </div>
      <div className="view-options">
        <SelectField label="Due date" value={due} options={DUE_FILTERS} onChange={(v) => setDue(v as Filter)} />
        <SelectField label="Owner" value={ownerId} empty="All owners" options={[{ id: NO_OWNER, label: "No owner" }, ...OPTIONS.people.map((p) => (p.id === CURRENT_PERSON_ID ? { ...p, label: `Me (${p.label})` } : p))]} onChange={setOwnerId} />
        <label className="field field-wide"><span>Search</span><input type="search" placeholder="Find an assignment…" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={showCompleted} onChange={(e) => setShowCompleted(e.target.checked)} /> Show completed</label>
      </div>
      {mine && mentioned ? <p className="queue-more"><a href="#mentions">{mentioned} new {mentioned === 1 ? "mention" : "mentions"} of you</a></p> : null}
      {waiting ? <p className="queue-more"><a href="#also-waiting">{waiting} more {waiting === 1 ? "thing waits" : "things wait"} in other parts of the portal</a></p> : null}
      {mine ? <ImportAlert /> : null}
      {mine ? <PeriodAlert /> : null}
      {mine ? <ConnectionAlert /> : null}
      {mine ? <TeamAlerts alerts={alerts} /> : null}
      <HeldUp items={items} episodeId={episodeId} today={today} ownerId={ownerId} />
      <div className="queue">
        <div>
          {groups.map((group) => (
            <section key={group.title} aria-label={group.title}>
              <h2>{group.title} <span>{group.tasks.length}</span></h2>
              {group.tasks.length ? (
                <ul>
                  {group.tasks.map((task) => (
                    <li key={task.id}>
                      <button type="button" aria-pressed={task.id === selected?.id} onClick={() => setSelectedId(task.id)}>
                        <span>
                          <b>{task.title}</b>{" "}
                          <small>{scopeLabel(scopes, task.scope)} · {task.department} · {personName(task.ownerId)}</small>
                          <WaitNote item={task} all={items} today={today} />
                          <AlertNote item={task} />
                        </span>
                        <span className="queue-state"><StatusBadge status={task.status} /> <Due item={task} today={today} /></span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="empty">Nothing here.</p>}
            </section>
          ))}
          {mine ? <TeamWork items={items} episodeId={episodeId} today={today} /> : null}
        </div>
        <aside aria-label="Assignment details">
          {selected ? <Details key={selected.id} task={selected} /> : <p className="quiet">Select an assignment to see its details.</p>}
        </aside>
      </div>
      {mine ? <Mentions find={query} /> : null}
      {waiting ? (
        <section id="also-waiting" className="also-waiting" aria-label="Also waiting">
          <h2>Also waiting</h2>
          <div>
            <CaseSteps steps={other.cases} />
            <HiringSteps steps={other.hiring} />
            <ArtistSteps steps={other.artists} />
            <ProductionSteps steps={other.production} />
            <PurchaseSteps steps={other.purchases} />
            <FinanceSteps steps={other.finance} />
            <CreativeSteps steps={other.creative} />
            <MarketingSteps steps={other.marketing} />
            <MerchSteps steps={other.merch} />
            <PortalSteps steps={other.portal} />
            <WebsiteSteps steps={other.website} />
            <CommercialSteps steps={other.commercial} />
            <ReportSteps steps={other.reports} />
            <AiSteps steps={other.ai} />
          </div>
        </section>
      ) : null}
      <SampleNote />
      {adding ? <NewWorkForm type="task" status="requested" onClose={() => setAdding(false)} /> : null}
    </div>
  );
}

function Details({ task }: { task: WorkItem }) {
  const scopes = useScopes();
  const mine = mayChange(task);
  return (
    <>
      <p className="quiet">{scopeLabel(scopes, task.scope)} · {task.department}</p>
      <h2 className="details-title">{task.title}</h2>
      {mine ? null : <p className="quiet">{NOT_YOURS} You can add a comment.</p>}
      <TakeIt item={task} />
      <fieldset className="bare" disabled={!mine}><div className="details-fields">
        <OwnerField value={task.ownerId} onChange={(ownerId) => updateWork(task.id, { ownerId })} />
        <DateField label="Due" value={task.due} onSave={(due) => updateWork(task.id, { due })} />
        <SelectField label="Status" value={task.status} options={OPTIONS.status} onChange={(v) => updateWork(task.id, { status: v as Status })} />
      </div></fieldset>
      {task.brief ? <p className="details-brief">{task.brief}</p> : null}
      <Link href={recordHref(task.id)} scroll={false} className="button button-primary">Open full task</Link>
      <Comments item={task} />
    </>
  );
}
