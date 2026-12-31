"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { changeProduction } from "@/data/production-store";
import { addUsual, deadlineOf, decideGate, emptyRequirement, endsSoon, forGate, GATES, gateLabel, gateState, reviewEvidence, reviewText, saveDeadline, saveRequirement, sendEvidence, STATE_LABEL, stateOf, unwaive, waive, type Deadline, type Gate, type Requirement } from "@/data/readiness";
import { ownerOr } from "@/data/me";
import { personName } from "@/data/work";
import { Area } from "../artists/parts";
import { DueText, When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, OPTIONS, Person, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { LocalHeroPapers } from "../portal/local-hero-papers";
import { Badge, dayText, ProductionPage, stateColour, useProductionData, type ProductionData } from "./parts";

const FN = "Readiness & documents";
export function ReadinessScreen() {
  const d = useProductionData(FN);
  const { s, scope, canEdit, today } = d;
  const query = useSearchParams();
  const [gate, setGate] = useState(query.get("gate") ?? "");
  const [ends, setEnds] = useState<string | null>(null);
  const [editing, setEditing] = useState<Requirement | null>(null);
  const [deciding, setDeciding] = useState<{ gate: Gate; go: boolean } | null>(null);
  const [deadline, setDeadline] = useState<Deadline | null>(null);
  const [problem, setProblem] = useState("");
  const asked = query.get("requirement");
  // A link from My Work may point to another episode than the one on the screen.
  const one = s.requirements.find((r) => r.id === asked && d.may(FN, r.scope, "read"));
  const shown = (r: Requirement) => !ends || r.evidence.some((e) => e.review?.ok && e.until && e.until <= ends);
  const add = canEdit && scope && !asked ? <button type="button" className="button button-primary" onClick={() => setEditing(emptyRequirement(scope))}>Add a requirement</button> : undefined;
  return (
    <ProductionPage title="Readiness & documents" note="What has to be proven before each opening decision." needs={FN} action={add}>
      {asked ? one ? <RequirementView key={one.id} r={one} d={d} onEdit={() => setEditing(one)} /> : <p className="empty">This requirement does not exist, or your role cannot open it. <Link href="/readiness">All requirements</Link></p> : (
        <>
          <div className="view-options">{d.picker}<SelectField label="Decision" value={gate} empty="All" options={GATES} onChange={setGate} /><DateField label="Document ends by" value={ends} onSave={setEnds} /></div>
          {problem ? <p role="alert" className="field-error">{problem}</p> : null}
          <div className="setup">
            {gate ? null : <LocalHeroPapers scope={scope} />}
            {canEdit && !s.requirements.some((r) => r.scope === scope) ? <section className="panel"><h2>Start with the usual list</h2><p>Twelve requirements that most events have. Add the local rules of the city and the venue yourself.</p><button type="button" className="button button-small button-primary" onClick={() => setProblem(changeProduction((x) => addUsual(x, scope)))}>Add the usual requirements</button></section> : null}
            {GATES.filter((g) => !gate || g.id === gate).map((g) => {
              const list = forGate(s, scope, g.id).filter(shown);
              const { total, open, last, stale } = gateState(s, scope, g.id, today);
              const by = deadlineOf(s, scope, g.id);
              return (
                <section key={g.id} className="panel" aria-label={g.label}>
                  <header>
                    <div><h2>{g.label}</h2><p>{total ? open.length ? `${open.length} of ${total} still open` : `All ${total} are proven` : "Nothing on the list yet"}{last ? <>. {last.go ? "Yes" : "Not yet"}, {personName(last.by)} <When at={last.at} />{last.note ? `: ${last.note}` : ""}</> : null}</p><p>{by ? <>Decide by <b className={(!last?.go || stale) && today && by.by < today ? "loss" : undefined}>{dayText(by.by)}</b>, {personName(by.ownerId)}</> : "No day for the decision yet"}{canEdit ? <> <button type="button" className="text-button" aria-label={`Decision day: ${g.label}`} onClick={() => setDeadline(by ?? { scope, gate: g.id, by: "", ownerId: ownerOr("production-lead") })}>{by ? "Change" : "Set a day"}</button></> : null}</p></div>
                    {stale ? <Badge colour="blocked">Decide again</Badge> : last ? <Badge colour={last.go ? "done" : "blocked"}>{last.go ? "Yes" : "Not yet"}</Badge> : <Badge>Not decided</Badge>}
                  </header>
                  {list.length ? <ul className="rows">{list.map((r) => { const state = stateOf(r, today); return (
                    <li key={r.id}>
                      <div><Link href={`/readiness?requirement=${r.id}`}><b>{r.title}</b></Link><small>{r.place || "Whole event"} · {personName(r.ownerId)}{r.due && !["reviewed", "waived"].includes(state) ? <> · <DueText due={r.due} /></> : null}{r.waived ? ` · ${r.waived.reason}` : ""}</small>{r.without && !["reviewed", "waived"].includes(state) ? <small>Without it: {r.without}</small> : null}</div>
                      {endsSoon(r, today) ? <Badge colour="review">Ends soon</Badge> : null}<Badge colour={stateColour(state)}>{STATE_LABEL[state]}</Badge>
                    </li>
                  ); })}</ul> : ends && total ? <p className="quiet">No document here ends by then.</p> : null}
                  {d.canApprove && total ? <div className="inline-actions wrap"><button type="button" className="button button-small" disabled={open.length > 0} onClick={() => setDeciding({ gate: g.id, go: true })}>Decide yes</button><button type="button" className="text-button" onClick={() => setDeciding({ gate: g.id, go: false })}>Decide not yet</button></div> : null}
                </section>
              );
            })}
          </div>
        </>
      )}
      {editing ? (
        <FormModal title={editing.id ? "Edit the requirement" : "Add a requirement"} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeProduction((x) => saveRequirement(x, r))}>
          {(r, set) => (
            <>
              <TextField label="What has to be proven" value={r.title} onChange={(title) => set({ title })} />
              <div className="record-fields two stacked">
                <SelectField label="Needed for" value={r.gate} options={GATES} onChange={(g) => set({ gate: g as Gate })} />
                <TextField label="Place. Leave empty for the whole event" value={r.place} onChange={(place) => set({ place })} />
                <SelectField label="Who sends the document" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
                <SelectField label="Who reviews it" value={r.reviewerId} options={OPTIONS.people} onChange={(reviewerId) => set({ reviewerId })} />
                <DateField label="Send by" value={r.due} onSave={(due) => set({ due })} />
                <DateField label="Has to be valid until" value={r.needed} onSave={(needed) => set({ needed })} />
              </div>
              <Area label="What happens without it" value={r.without ?? ""} onChange={(without) => set({ without })} />
            </>
          )}
        </FormModal>
      ) : null}
      {deadline ? (
        <FormModal title={`When is it decided: ${gateLabel(deadline.gate)}`} initial={deadline} onClose={() => setDeadline(null)} onSave={(r) => changeProduction((x) => saveDeadline(x, r))}>
          {(r, set) => <><div className="record-fields two"><DateField label="Decide by" value={r.by || null} onSave={(by) => set({ by: by ?? "" })} /><SelectField label="Who decides" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /></div><p className="quiet stacked">The decision comes to this person&apos;s work a week before. Clear the day to remove it.</p></>}
        </FormModal>
      ) : null}
      {deciding ? (
        <FormModal title={gateLabel(deciding.gate)} saveLabel={deciding.go ? "Yes" : "Not yet"} initial={{ note: "" }} onClose={() => setDeciding(null)} onSave={(r) => changeProduction((x, act) => decideGate(x, scope, deciding.gate, deciding.go, r.note, today, act))}>
          {(r, set) => <><p>{deciding.go ? "Everything on this list is proven. The answer counts until one of the documents ends or changes." : "The answer stays on the record with your reason."}</p><Area label={deciding.go ? "Note" : "Why not yet"} value={r.note} onChange={(note) => set({ note })} /></>}
        </FormModal>
      ) : null}
    </ProductionPage>
  );
}

function RequirementView({ r, d, onEdit }: { r: Requirement; d: ProductionData; onEdit: () => void }) {
  const [form, setForm] = useState<"send" | "return" | "waive" | null>(null);
  const [problem, setProblem] = useState("");
  const canEdit = d.may(FN, r.scope, "edit");
  const state = stateOf(r, d.today);
  const last = r.evidence.at(-1);
  return (
    <div className="setup">
      <p className="record-path"><Link href="/readiness">Readiness</Link> / {gateLabel(r.gate)}</p>
      <section className="panel" aria-label={r.title}>
        <header><div><h2>{r.title}</h2><p>{r.place || "Whole event"}</p></div><Badge colour={stateColour(state)}>{STATE_LABEL[state]}</Badge></header>
        <dl className="summary"><div><dt>Sends the document</dt><dd><Person id={r.ownerId} /></dd></div><div><dt>Reviews it</dt><dd><Person id={r.reviewerId} /></dd></div><div><dt>Send by</dt><dd>{dayText(r.due)}</dd></div><div><dt>Has to be valid until</dt><dd>{dayText(r.needed)}</dd></div></dl>
        {r.without ? <p><b>Without it:</b> {r.without}</p> : null}
        {r.waived ? <p className="returned"><b>Not needed:</b> {r.waived.reason} {personName(r.waived.by)}, <When at={r.waived.at} /></p> : null}
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        <div className="inline-actions wrap">
          {canEdit && !r.waived ? <button type="button" className={`button button-small${state === "submitted" ? "" : " button-primary"}`} onClick={() => setForm("send")}>{last ? "Send a new version" : "Send a document"}</button> : null}
          {d.may(FN, r.scope, "approve") && last && !last.review && !r.waived ? <><button type="button" className="button button-small button-primary" onClick={() => setProblem(changeProduction((x, act) => reviewEvidence(x, r.id, last.n, true, "", d.today, act)))}>Accept version {last.n}</button><button type="button" className="button button-small" onClick={() => setForm("return")}>Ask for changes</button></> : null}
          {canEdit ? <button type="button" className="text-button" onClick={onEdit}>Edit</button> : null}
          {d.may(FN, r.scope, "approve") ? r.waived ? <button type="button" className="text-button" onClick={() => changeProduction((x) => unwaive(x, r.id))}>It is needed after all</button> : <button type="button" className="text-button" onClick={() => setForm("waive")}>Mark as not needed</button> : null}
        </div>
      </section>
      <section className="panel" aria-label="Documents">
        <h2>Documents</h2>
        {last ? <ul className="rows">{r.evidence.toReversed().map((e) => <li key={e.n}><div><a href={e.link} target="_blank" rel="noopener noreferrer"><b>Version {e.n}</b></a><small>{e.until ? `Valid until ${dayText(e.until)}` : "No end date"} · sent by {personName(e.by)} <When at={e.at} /></small><small>{reviewText(e)}{e.review ? <> · <When at={e.review.at} /></> : null}</small></div>{e.review ? <Badge colour={e.review.ok ? "done" : "blocked"}>{e.review.ok ? "Accepted" : "Returned"}</Badge> : <Badge colour="review">Waiting</Badge>}</li>)}</ul> : <p className="empty">Nothing was sent yet.</p>}
      </section>
      {form === "send" ? (
        <FormModal title={r.title} saveLabel="Send for review" initial={{ link: "", until: null as string | null }} onClose={() => setForm(null)} onSave={(x) => changeProduction((s, act) => sendEvidence(s, r.id, r.evidence.length, x, act))}>
          {(x, set) => <div className="record-fields two"><FileField label="Link to the document" value={x.link} onChange={(link) => set({ link })} /><DateField label="Valid until" value={x.until} onSave={(until) => set({ until })} /></div>}
        </FormModal>
      ) : form ? (
        <FormModal title={form === "return" ? "Ask for changes" : "Mark as not needed"} initial={{ text: "" }} onClose={() => setForm(null)} onSave={(x) => changeProduction((s, act) => (form === "return" ? reviewEvidence(s, r.id, last!.n, false, x.text, d.today, act) : waive(s, r.id, x.text, act)))}>
          {(x, set) => <Area label={form === "return" ? "What should change" : "Why it is not needed"} value={x.text} onChange={(text) => set({ text })} />}
        </FormModal>
      ) : null}
    </div>
  );
}
