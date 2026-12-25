"use client";

import Link from "next/link";
import { useState } from "react";
import { agreementOf, drift, dutiesFromSetup, saveScope, scopeChanges, type Commercial, type ScopeVersion } from "@/data/commercial";
import { changeCommercial } from "@/data/commercial-store";
import { caseType, itemNamed, itemState, nextSteps, type Case } from "@/data/cases";
import { useCases } from "@/data/cases-store";
import { useSetup } from "@/data/setup-store";
import { inEpisode, personName, scopeLabel } from "@/data/work";
import { Area } from "../artists/parts";
import { caseHref, DueText, Progress, When } from "../cases/parts";
import { dateText } from "../purchases/parts";
import { PrintButton } from "../print-button";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, TextField } from "../work/fields";
import { annexFor } from "@/data/worksheet";
import { CommercialPage, useCommercialData } from "./parts";

const GROUPS = [{ id: "local-hero", title: "Local Heroes", none: "No Local Hero here yet." }, { id: "partner", title: "Partners", none: "No partners here yet." }];

export function PartnersScreen() {
  const d = useCommercialData("Partners & Local Heroes");
  // A Local Hero reads their own side only, never the terms of other partners.
  const outside = d.roleId === "local-hero";
  const cases = useCases(d.roleId).filter((c) => inEpisode(c, d.episodeId) && GROUPS.some((g) => g.id === c.typeId));
  return (
    <CommercialPage title="Partners & Local Heroes" needs="Partners & Local Heroes" note="Who does what, since when and on which terms. Files and messages are in the case." action={d.first && !outside ? <Link className="button button-primary" href="/cases?type=partner&new=1">New partner or Local Hero</Link> : undefined}>
      {GROUPS.filter((g) => !outside || g.id === "local-hero").map((g) => {
        const list = cases.filter((c) => c.typeId === g.id);
        return <section key={g.id} aria-label={g.title}><h2 className="group-title">{g.title}</h2>{list.length ? list.map((c) => <PartnerPanel key={c.id} s={d.s} c={c} place={scopeLabel(d.scopes, c.scope)} canEdit={!outside && !c.outcome && d.can(c.scope, "edit")} money={outside || d.can(c.scope, "finance")} staff={!outside} />) : <p className="empty">{g.none}</p>}</section>;
      })}
    </CommercialPage>
  );
}

export const Terms = ({ v, money }: { v: Omit<ScopeVersion, "by" | "at">; money: boolean }) => (
  <dl className="terms">
    <div><dt>Signs</dt><dd>{v.name}</dd></div>
    <div><dt>From</dt><dd>{dateText(v.from)}</dd></div>
    <div><dt>Share of revenue</dt><dd>{money ? (v.share === null ? "None" : `${v.share}%`) : "Hidden for your role"}</dd></div>
    <div><dt>Decides on their side</dt><dd>{v.decides || "Not set"}</dd></div>
    <div><dt>Responsible for</dt><dd><ul className="plain-list">{[...v.duties, ...v.extra].map((x) => <li key={x}>{x}</li>)}</ul></dd></div>
  </dl>
);

function PartnerPanel({ s, c, place, canEdit, money, staff }: { s: Commercial; c: Case; place: string; canEdit: boolean; money: boolean; staff: boolean }) {
  const [editing, setEditing] = useState(false);
  const { episodes } = useSetup();
  const versions = agreementOf(s, c.id)?.versions ?? [];
  const last = versions.at(-1);
  const annex = annexFor(s, c.id);
  const now = dutiesFromSetup(episodes.find((e) => e.id === c.scope), c.typeId);
  const moved = last ? drift(last, now) : { added: [], removed: [] };
  const signed = c.items.find((i) => i.title === "Responsibilities confirmed" || i.title === "Signed agreement") ?? itemNamed(c, "Agreement");
  const steps = nextSteps(c);
  return (
    <section className="panel setup" aria-label={c.party}>
      <header><div><h2><Link href={caseHref(c.id)}>{c.party}</Link></h2><p>{caseType(c.typeId).label} · {place} · FoN contact: {personName(c.ownerId)}</p></div><Progress of={c} /></header>
      {c.outcome ? <p className="returned">{c.outcome.kind === "completed" ? "This work is finished." : `Stopped: ${c.outcome.reason}`}</p> : steps.length ? <ul className="next-steps" aria-label="Next steps">{steps.slice(0, 3).map((x) => <li key={x.text}><b>{x.text}</b><span>{x.side === "them" ? c.party : personName(x.personId)}</span><DueText due={x.due} /></li>)}</ul> : null}
      <h3>Agreed scope{last ? `, version ${last.n}` : ""}</h3>
      {last ? <div data-print=""><h2 className="print-only">{c.party}: agreed scope, version {last.n}</h2><Terms v={last} money={money} /><PrintButton about={`${place}, ${c.code}`} /></div> : <p className="quiet">Not written down yet.</p>}
      {staff && (moved.added.length || moved.removed.length) ? <p className="returned stacked">Setup changed after this version.{moved.added.length ? ` Now theirs: ${moved.added.join(", ")}.` : ""}{moved.removed.length ? ` No longer theirs: ${moved.removed.join(", ")}.` : ""} The agreement stays as it is until you save a new version.</p> : null}
      {staff ? <p className="stacked">{annex ? `Annex ${annex.n}: ${annex.rows.length} lines of work, ${annex.rows.filter((r) => r.theirs === "R").length} to do. ` : "No annex with lines of work yet. "}<Link href="/responsibilities">Responsibilities &amp; drives</Link></p> : null}
      {canEdit ? <div className="inline-actions wrap"><button type="button" className="button button-small" onClick={() => setEditing(true)}>{last ? "Change the scope" : "Write the scope"}</button></div> : null}
      {versions.length > 1 ? <details className="stacked"><summary>Earlier versions</summary>{versions.toReversed().slice(1).map((v) => <div key={v.n} className="revision"><p><b>Version {v.n}</b> <span className="quiet">{personName(v.by)}, <When at={v.at} /></span></p><Terms v={v} money={money} /><p className="quiet">Then changed: {scopeChanges(v, versions[v.n]).join("; ")}</p></div>)}</details> : null}
      {editing ? (
        <FormModal title={`Scope of ${c.party}`} saveLabel={`Save version ${versions.length + 1}`} onClose={() => setEditing(false)} onSave={(r) => changeCommercial((x, act) => saveScope(x, c.id, versions.length, r, act))}
          initial={{ name: last?.name ?? c.party, from: last?.from ?? null, share: last?.share ?? null, duties: now, extra: last?.extra.join("\n") ?? "", decides: last?.decides ?? c.contact }}>
          {(r, set) => (
            <>
              {signed && itemState(signed) === "accepted" ? <p className="returned">The earlier version was already confirmed. Ask for “{signed.title}” again in the case after you save.</p> : null}
              <div className="record-fields two">
                <TextField label="Organisation that signs" value={r.name} onChange={(name) => set({ name })} />
                <TextField label="Who decides on their side" value={r.decides} onChange={(decides) => set({ decides })} />
                <DateField label="From" value={r.from} onSave={(from) => set({ from })} />
                {money ? <NumberField label="Share of revenue in %" min={0} max={100} value={r.share} onChange={(share) => set({ share })} /> : null}
              </div>
              {c.typeId === "local-hero" ? <div className="stacked"><h3>From Setup</h3>{now.length ? <ul className="plain-list">{now.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="quiet">Setup gives nothing to a Local Hero in this episode.</p>}</div> : null}
              <Area label="Other responsibilities, one on each line" rows={4} value={r.extra} onChange={(extra) => set({ extra })} />
            </>
          )}
        </FormModal>
      ) : null}
    </section>
  );
}
