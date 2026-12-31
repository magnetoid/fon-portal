"use client";

import Link from "next/link";
import { useState } from "react";
import { campaignOf, CHANNELS, clashes, issueLink, kindLabel, newVariant, pause, placementProblem, recordOutcome, savePlacement, schedule, STATE, useFor, type Outcome, type Placement } from "@/data/marketing";
import { accountsOf } from "@/data/marketing-more";
import { changeMarketing } from "@/data/marketing-store";
import { assetById, versionOf } from "@/data/media";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { personName, scopeLabel } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { assetHref, PickFile, RefLine, Thumb } from "../media/parts";
import { dateText, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, SelectField, TextField } from "../work/fields";
import { Modal } from "../work/modal";
import { StaleNote } from "../shared/reach";
import { useWorkspace } from "../workspace";
import { nowIso, type MarketingData } from "./parts";

type Data = Pick<MarketingData, "s" | "m" | "names" | "today">;
export const PlacementBadge = ({ p }: { p: Placement }) => <span className={`badge badge-${STATE[p.state][1]}`}>{STATE[p.state][0]}</span>;
export const whenText = (p: Placement) => (p.when ? `${dateText(p.when.slice(0, 10))}, ${p.when.slice(11)} (${p.zone.split("/").at(-1)!.replaceAll("_", " ")} time)` : "No time yet");
export const PlacementThumb = ({ d, p }: { d: Data; p: Placement }) => { const a = p.ref && assetById(d.m, p.ref.assetId); return a ? <Thumb v={versionOf(d.m, p.ref!) ?? a.versions.at(-1)} kind={a.kind} /> : <span className="thumb thumb-none" aria-hidden="true">No file</span>; };

export function PlacementForm({ d, initial, onClose, onSaved }: { d: Data; initial: Placement; onClose: () => void; onSaved?: () => void }) {
  const [picking, setPicking] = useState(false);
  const [ref, setRef] = useState(initial.ref);
  const fixed = !!initial.tags;
  const campaigns = d.s.campaigns.filter((c) => c.scope === initial.scope);
  const file = ref && assetById(d.m, ref.assetId);
  return (
    <>
      <FormModal title={initial.id ? `Edit ${initial.title}` : `New ${kindLabel(initial.kind).toLowerCase()}`} initial={{ ...initial, ads: initial.adIds.join(", ") }} onClose={onClose} onSave={({ ads, ...r }) => { const no = changeMarketing((s, act) => savePlacement(s, { ...r, ref, adIds: ads.split(",") }, act)); if (!no) onSaved?.(); return no; }}>
        {(r, set) => (
          <>
            {fixed ? <p>The link was issued, so its file, page and campaign stay. Make a new variant to change them.</p> : null}
            <TextField label="Title" value={r.title} onChange={(title) => set({ title })} />
            {r.kind === "ad" ? <TextField label="Ad numbers in the ad account, separated by commas" value={r.ads} onChange={(ads) => set({ ads })} /> : null}
            {fixed ? null : (
              <>
                <div className="record-fields two">
                  <SelectField label="Campaign" value={r.campaignId} empty="Choose" options={campaigns.map((c) => ({ id: c.id, label: c.name }))} onChange={(campaignId) => set({ campaignId })} />
                  <SelectField label="Channel" value={r.channel} options={CHANNELS.map((c) => ({ id: c, label: c }))} onChange={(channel) => set({ channel })} />
                  {["post", "ad"].includes(r.kind) ? <><TextField label="Account" list="accounts" value={r.account} onChange={(account) => set({ account })} /><datalist id="accounts">{accountsOf(d.s).filter((x) => x.channel === r.channel).map((x) => <option key={x.id} value={x.name} />)}</datalist></> : null}
                  {r.kind === "partner" ? <SelectField label="Promoter" value={r.promoterId} empty="Choose" options={d.s.promoters.filter((p) => p.scope === r.scope).map((p) => ({ id: p.id, label: p.name }))} onChange={(promoterId) => set({ promoterId })} /> : null}
                  {r.kind === "partner" ? <TextField label="Code for the checkout, if any" value={r.code} onChange={(code) => set({ code })} /> : null}
                </div>
                <TextField label="Page it leads to" type="url" placeholder={d.s.pages.find((p) => p.scope === r.scope)?.url ?? "https://"} value={r.landing} onChange={(landing) => set({ landing })} />
                {campaigns.length ? null : <p className="quiet">This event has no campaign yet. <Link href={`/campaigns?episode=${r.scope}`}>Add one</Link> first.</p>}
                <div className="idea wide stacked">
                  {file ? <Thumb v={versionOf(d.m, ref!) ?? file.versions.at(-1)} kind={file.kind} /> : null}
                  <div><b>{file ? file.name : "No file"}</b>{file ? <RefLine m={d.m} r={ref!} channel={useFor(r)} today={d.today} /> : null}<div className="inline-actions wrap"><button type="button" className="button button-small" onClick={() => setPicking(true)}>{file ? "Choose another file" : "Choose a file"}</button>{file ? <button type="button" className="text-button" onClick={() => setRef(null)}>Remove</button> : null}</div></div>
                </div>
                {["post", "ad"].includes(r.kind) ? <><Area label="Words under it" rows={3} value={r.caption} onChange={(caption) => set({ caption })} /><TextField label="What the picture shows, for people who cannot see it" value={r.alt} onChange={(alt) => set({ alt })} /></> : null}
              </>
            )}
          </>
        )}
      </FormModal>
      {picking ? <PickFile title="Choose a file" scope={initial.scope} channel={useFor(initial)} whole onPick={(r) => setRef(r)} onClose={() => setPicking(false)} /> : null}
    </>
  );
}

/** Everything about one post, ad or link: what it is made of, what stops it, and what happened to it. */
export function PlacementRecord({ d, p, onClose }: { d: Data; p: Placement; onClose: () => void }) {
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const [doing, setDoing] = useState("");
  const [problem, setProblem] = useState("");
  const can = may(p.kind === "post" ? "Posts & calendar" : p.kind === "ad" ? "Ads & decisions" : "Promoter & creator links", p.scope, "edit");
  const bad = p.kind === "post" && p.state === "live" ? "" : placementProblem(d.s, d.m, p, d.names, d.today);
  const near = clashes(d.s, p);
  const file = p.ref && assetById(d.m, p.ref.assetId);
  const close = () => setDoing("");
  return (
    <>
      <Modal label={`${kindLabel(p.kind)} ${p.id}`} onClose={onClose}>
        <article className="record">
          <h1 className="form-title">{p.title}</h1>
          <p>{scopeLabel(scopes, p.scope)} · {campaignOf(d.s, p.campaignId)?.name} · {p.channel} {p.account} · {p.kind === "post" ? whenText(p) : kindLabel(p.kind)}</p>
          <PlacementBadge p={p} />
          {bad ? <p className="returned">{p.state === "scheduled" ? "Do not publish. " : ""}{bad}</p> : null}
          <StaleNote scope={p.scope} texts={[p.title, p.caption, p.alt]} />
          {near.length ? <p className="returned">Within half an hour on the same account: {near.map((x) => `${x.title} (${scopeLabel(scopes, x.scope)}, ${x.when!.slice(11)})`).join(", ")}</p> : null}
          <section className="record-section"><div className="idea wide"><PlacementThumb d={d} p={p} /><div>{file ? <><b><Link href={assetHref(file.id)}>{file.name}</Link></b><RefLine m={d.m} r={p.ref!} channel={useFor(p)} today={p.when?.slice(0, 10) ?? d.today} /></> : <b>No file</b>}{p.caption ? <p>{p.caption}</p> : null}{p.alt ? <small>Shows: {p.alt}</small> : null}</div></div></section>
          <section className="record-section" aria-label="Link">
            <h2>Link</h2>
            {p.tags ? <><p className="long-link">{p.tags.link}</p><div className="inline-actions wrap"><button type="button" className="button button-small" onClick={() => navigator.clipboard.writeText(p.tags!.link).then(() => setProblem(""), () => setProblem("The browser did not allow copying. Select the link instead."))}>Copy the link</button></div>{p.code ? <p>Code: <b>{p.code}</b></p> : null}{p.adIds.length ? <p>Ad numbers: {p.adIds.join(", ")}</p> : null}</> : <p className="quiet">{p.landing || "No page yet"}. The link is made {p.kind === "post" ? "when the post is scheduled" : "when it is issued"}.</p>}
            {p.result ? <p>Published at <a href={p.result.link} target="_blank" rel="noreferrer">{p.result.link}</a>, <When at={p.result.outAt} /></p> : null}
            {p.variantOf ? <p>A new variant of {d.s.placements.find((x) => x.id === p.variantOf)?.title}, {p.variantOf}</p> : null}
          </section>
          <Problem text={problem} />
          {can ? (
            <div className="inline-actions wrap">
              {p.kind === "post" && ["draft", "paused", "failed", "scheduled"].includes(p.state) ? <button type="button" className="button button-primary" onClick={() => setDoing("schedule")}>{p.state === "failed" ? "Try again" : p.state === "scheduled" ? "Change the time" : "Schedule"}</button> : null}
              {p.kind === "post" && ["scheduled", "unsure"].includes(p.state) ? <button type="button" className="button" onClick={() => setDoing("outcome")}>Write down what happened</button> : null}
              {p.state === "scheduled" ? <button type="button" className="button" onClick={() => setProblem(changeMarketing((s, act) => pause(s, p.id, act)))}>Pause</button> : null}
              {p.kind !== "post" && !p.tags ? <button type="button" className="button button-primary" onClick={() => setProblem(changeMarketing((s, act) => issueLink(s, d.m, p.id, d.names, d.today, act)))}>Issue the link</button> : null}
              <button type="button" className="button" onClick={() => setDoing("edit")}>Edit</button>
              {p.tags ? <button type="button" className="button" onClick={() => { const no = changeMarketing((s, act) => newVariant(s, d.m, p.id, act)); setProblem(no); if (!no) onClose(); }}>Make a new variant</button> : null}
            </div>
          ) : null}
          <section className="record-section"><h2>History</h2><ul className="rows">{p.log.toReversed().map((x, i) => <li key={i}><div><b>{x.text}</b><small>{personName(x.by)} · <When at={x.at} /></small></div></li>)}</ul></section>
        </article>
      </Modal>
      {doing === "edit" ? <PlacementForm d={d} initial={p} onClose={close} /> : null}
      {doing === "schedule" ? (
        <FormModal title={`Schedule ${p.title}`} saveLabel="Schedule" initial={{ day: p.when?.slice(0, 10) ?? null, time: p.when?.slice(11) ?? "18:00" }} onClose={close} onSave={(r) => changeMarketing((s, act) => schedule(s, d.m, p.id, `${r.day ?? ""}T${r.time}`, d.names, nowIso(), act))}>
          {(r, set) => { const others = r.day ? clashes(d.s, { ...p, when: `${r.day}T${r.time || "00:00"}` }) : []; return <><p>The time is local time in {p.zone.split("/").at(-1)!.replaceAll("_", " ")}. Somebody still has to publish by hand, because no account is connected.</p><div className="record-fields two"><DateField label="Day" value={r.day} onSave={(day) => set({ day })} /><TextField label="Time" type="time" value={r.time} onChange={(time) => set({ time })} /></div>{others.length ? <p className="returned" role="status">The same account also has {others.map((x) => `${x.title} at ${x.when!.slice(11)}`).join(", ")}.</p> : null}</>; }}
        </FormModal>
      ) : null}
      {doing === "outcome" ? (
        <FormModal title={`What happened with ${p.title}?`} initial={{ outcome: "live", link: "", reason: "" } as Outcome} onClose={close} onSave={(r) => changeMarketing((s, act) => recordOutcome(s, p.id, r, nowIso(), act))}>
          {(r, set) => <><SelectField label="Result" value={r.outcome} options={[{ id: "live", label: "It is out" }, { id: "failed", label: "It is not out" }, ...(p.state === "scheduled" ? [{ id: "unsure", label: "Nobody is sure" }] : [])]} onChange={(v) => set({ outcome: v as Outcome["outcome"] })} />{r.outcome === "live" ? <TextField label="Address of the post" type="url" value={r.link} onChange={(link) => set({ link })} /> : r.outcome === "failed" ? <TextField label="What went wrong" value={r.reason} onChange={(reason) => set({ reason })} /> : <p>The post cannot be tried again until somebody looks at the account.</p>}</>}
        </FormModal>
      ) : null}
    </>
  );
}
