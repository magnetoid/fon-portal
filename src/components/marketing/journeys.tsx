"use client";

import { useState } from "react";
import { approvedVersion, approveJourney, emptyJourney, ENTRIES, HAPPY, lastVersion, newStep, ONLY, rehearse, saveJourney, SEND_CHANNELS, switchJourney, type Journey, type JourneyInput, type Rehearsed, type SendChannel, type Step, type TestPerson } from "@/data/audience";
import { channelLabel } from "@/data/consent";
import { changeAudience, useAudience } from "@/data/marketing-store";
import { CURRENT_PERSON_ID, personName } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { MarketingPage, useMarketingData } from "./parts";

const waitText = (h: number) => (!h ? "At once" : h % 24 ? `After ${h} hours` : `After ${h / 24} ${h === 24 ? "day" : "days"}`);
const RESULT: Record<Rehearsed["result"], [string, string]> = { send: ["Would go out", "done"], held: ["Held back", "blocked"], skip: ["Skipped", ""], exit: ["Ends", "in-progress"] };

export function JourneysScreen() {
  const d = useMarketingData("Automated journeys");
  const s = useAudience();
  const [editing, setEditing] = useState<JourneyInput | null>(null);
  const list = s.journeys.filter((j) => j.scope === d.scope);
  const groups = s.segments.filter((x) => x.scope === "company" || x.scope === d.scope);
  const edit = (j: Journey) => { const { n: _n, approved: _a, by: _b, at: _t, ...plan } = lastVersion(j); setEditing({ id: j.id, scope: j.scope, name: j.name, ownerId: j.ownerId, ...plan }); };
  return (
    <MarketingPage d={d} title="Automated journeys" note="Plan the steps, then try them with an invented person. No sender is connected, so an approved journey waits." action={d.canEdit ? <button type="button" className="button button-primary" onClick={() => setEditing(emptyJourney(d.scope, CURRENT_PERSON_ID))}>New journey</button> : undefined}>
      {list.length ? list.map((j) => <JourneyCard key={j.id} j={j} d={d} group={(id) => groups.find((x) => x.id === id)?.name ?? "No group"} onEdit={() => edit(j)} />) : <p className="empty">No journeys for this event yet.</p>}
      {editing ? (
        <FormModal title={editing.id ? `Edit ${editing.name}` : "New journey"} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeAudience((x, act) => saveJourney(x, r, act))}>
          {(r, set) => {
            const step = (id: string, c: Partial<Step>) => set({ steps: r.steps.map((x) => (x.id === id ? { ...x, ...c } : x)) });
            return (
              <>
                {r.id ? <p>A change makes a new version. People already in the journey finish the version they started.</p> : null}
                <TextField label="Name" value={r.name} onChange={(name) => set({ name })} />
                <TextField label="What it should achieve" value={r.goal} onChange={(goal) => set({ goal })} />
                <div className="record-fields two">
                  <SelectField label="Starts when somebody" value={r.entry} options={ENTRIES} onChange={(entry) => set({ entry })} />
                  <SelectField label="Only for the group" value={r.segmentId} empty="Choose" options={groups.map((x) => ({ id: x.id, label: x.name }))} onChange={(segmentId) => set({ segmentId })} />
                  <SelectField label="Owner" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
                  <NumberField label="Most messages in 7 days" min={1} value={r.limit} onChange={(limit) => set({ limit: limit ?? 0 })} />
                  <NumberField label="Quiet from, hour" min={0} max={23} value={r.quietFrom} onChange={(n) => set({ quietFrom: n ?? -1 })} />
                  <NumberField label="Quiet until, hour" min={0} max={23} value={r.quietTo} onChange={(n) => set({ quietTo: n ?? -1 })} />
                </div>
                <label className="check"><input type="checkbox" checked={r.exitOnPurchase} onChange={(e) => set({ exitOnPurchase: e.target.checked })} /> Reminders end when the person buys a ticket</label>
                <label className="check"><input type="checkbox" checked={r.again} onChange={(e) => set({ again: e.target.checked })} /> A person can enter again later</label>
                {r.steps.map((x, i) => (
                  <fieldset key={x.id} className="plain stacked"><legend><b>Step {i + 1}</b></legend>
                    <div className="record-fields two">
                      <NumberField label="Wait, hours" min={0} value={x.wait} onChange={(n) => step(x.id, { wait: n ?? -1 })} />
                      <SelectField label="For" value={x.only} options={ONLY} onChange={(v) => step(x.id, { only: v as Step["only"] })} />
                      <SelectField label="Channel" value={x.channel} options={SEND_CHANNELS} onChange={(v) => step(x.id, { channel: v as SendChannel })} />
                      <SelectField label="If the channel cannot reach them" value={x.fallback} empty="Send nothing" options={SEND_CHANNELS.filter((c) => c.id !== x.channel)} onChange={(v) => step(x.id, { fallback: v as Step["fallback"] })} />
                    </div>
                    <Area label="Message" value={x.text} onChange={(text) => step(x.id, { text })} />
                    {x.channel === "whatsapp" || x.fallback === "whatsapp" ? <label className="check"><input type="checkbox" checked={x.template} onChange={(e) => step(x.id, { template: e.target.checked })} /> WhatsApp has approved this text</label> : null}
                    {r.steps.length > 1 ? <button type="button" className="text-button" onClick={() => set({ steps: r.steps.filter((y) => y.id !== x.id) })}>Remove step {i + 1}</button> : null}
                  </fieldset>
                ))}
                <button type="button" className="button button-small stacked" onClick={() => set({ steps: [...r.steps, newStep(r.steps)] })}>Add a step</button>
              </>
            );
          }}
        </FormModal>
      ) : null}
    </MarketingPage>
  );
}

const TESTS: { id: string; label: string; person: TestPerson }[] = [
  { id: "none", label: "Never buys", person: HAPPY }, { id: "buys", label: "Buys after a day", person: { ...HAPPY, buysAfter: 24 } }, { id: "leaves", label: "Leaves after a day", person: { ...HAPPY, leavesAfter: 24 } }, { id: "nophone", label: "Has no phone number", person: { ...HAPPY, phone: "none" } },
];
function JourneyCard({ j, d, group, onEdit }: { j: Journey; d: ReturnType<typeof useMarketingData>; group: (id: string) => string; onEdit: () => void }) {
  const v = lastVersion(j);
  const ready = approvedVersion(j);
  const [t, setT] = useState<TestPerson>(HAPPY);
  const [problem, setProblem] = useState("");
  const zone = d.episode?.timeZone ?? "UTC";
  // The rehearsal starts at noon, so the same journey gives the same picture all day.
  const start = d.today ? Date.parse(`${d.today}T12:00:00Z`) : 0;
  const result = start ? rehearse(v, t, start, zone) : [];
  const reach = [{ id: "yes", label: "Works and agreed" }, { id: "no", label: "No permission" }, { id: "fails", label: "Messages come back" }];
  return (
    <section className="panel stacked" aria-label={j.name}>
      <header><div><h2>{j.name}</h2><p>Starts: {ENTRIES.find((x) => x.id === v.entry)!.label.toLowerCase()} · {group(v.segmentId)} · {personName(j.ownerId)} · version {v.n}</p></div><span className={`badge badge-${j.off ? "" : v.approved ? "done" : "review"}`}>{j.off ? "Off" : v.approved ? "Approved, waits for a sender" : ready ? `Version ${ready.n} approved, ${v.n} is a draft` : "Draft"}</span></header>
      <p><b>Goal:</b> {v.goal}</p>
      <ol className="plain-list journey-steps">{v.steps.map((x) => { const r = result.find((y) => y.stepId === x.id); return (
        <li key={x.id}><div><b>{waitText(x.wait)}: {channelLabel(x.channel)}{x.fallback ? `, or ${channelLabel(x.fallback)}` : ""}</b><small>{ONLY.find((o) => o.id === x.only)!.label}</small><p>{x.text}</p></div>{r ? <div><span className={`badge badge-${RESULT[r.result][1]}`}>{RESULT[r.result][0]}</span><small>{new Date(r.at).toLocaleString("en-GB", { timeZone: zone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small>{r.reason ? <small>{r.reason}</small> : null}</div> : null}</li>
      ); })}</ol>
      <fieldset className="plain" aria-label="Try it"><legend><b>Try it with an invented person</b></legend>
        <div className="inline-actions wrap">{TESTS.map((x) => <button key={x.id} type="button" className="toggle" aria-pressed={JSON.stringify(t) === JSON.stringify(x.person)} onClick={() => setT(x.person)}>{x.label}</button>)}</div>
        <div className="record-fields">
          <SelectField label="Email" value={t.email} options={reach} onChange={(x) => setT({ ...t, email: x as TestPerson["email"] })} />
          <SelectField label="Phone" value={t.phone} options={[...reach, { id: "none", label: "No number" }]} onChange={(x) => setT({ ...t, phone: x as TestPerson["phone"] })} />
          <NumberField label="Buys after, hours" min={0} value={t.buysAfter} onChange={(buysAfter) => setT({ ...t, buysAfter })} />
          <NumberField label="Leaves after, hours" min={0} value={t.leavesAfter} onChange={(leavesAfter) => setT({ ...t, leavesAfter })} />
        </div>
      </fieldset>
      <p className="quiet">At most {v.limit} in 7 days, quiet from {v.quietFrom}:00 to {v.quietTo}:00 in the time zone of the event. {v.approved ? <>Approved by {personName(v.approved.by)}, <When at={v.approved.at} />.</> : null}</p>
      <Problem text={problem} />
      <div className="inline-actions wrap">
        {d.canApprove && !v.approved ? <button type="button" className="button button-primary" onClick={() => setProblem(changeAudience((s, act) => approveJourney(s, j.id, v.n, act)))}>Approve version {v.n}</button> : null}
        {d.canEdit ? <button type="button" className="button" onClick={onEdit}>Edit<span className="sr-only"> {j.name}</span></button> : null}
        {d.canEdit && ready ? <button type="button" className="button" onClick={() => changeAudience((s) => switchJourney(s, j.id, !j.off))}>{j.off ? "Turn on" : "Turn off"}</button> : null}
      </div>
    </section>
  );
}
