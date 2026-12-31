"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { CASE_TYPES, caseType, nextSteps, type Case } from "@/data/cases";
import { isSignedIn } from "@/data/me";
import { mayUseCase, resetCases, startCase, useCases } from "@/data/cases-store";
import { useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID, inEpisode, personName, scopeLabel } from "@/data/work";
import { FormModal } from "../settings/form-modal";
import { OPTIONS, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { CaseView } from "./case-view";
import { caseHref, DueText, Progress } from "./parts";

const WAITING = [{ id: "me", label: "Me" }, { id: "fon", label: "Anyone at FoN" }, { id: "them", label: "The other side" }];

export function CasesScreen() {
  const params = useSearchParams();
  const { roleId } = useWorkspace();
  const { grants } = useSettings();
  const cases = useCases(roleId);
  const asked = params.get("case");
  const open = cases.find((c) => c.id === asked);
  return (
    <div className="work">
      {open ? <CaseView key={open.id} c={open} tab={params.get("tab") ?? ""} canEdit={mayUseCase(grants, roleId, open, "edit")} />
        : asked ? <div className="notice"><h1>Case not available</h1><p>It does not exist here, or your role cannot open it.</p><Link href="/cases" className="button">All cases</Link></div>
        : <List cases={cases} askedType={params.get("type") ?? ""} startNew={params.has("new")} />}
      <p className="sample-note">
        {isSignedIn() ? "Cases that you open are shared with colleagues who may see them. The samples are in this browser only. Nothing is sent and nobody outside has access." : "Sample cases with invented names, saved in this browser only. Nothing is sent and nobody outside has access."}{" "}
        <button type="button" className="text-button" onClick={() => window.confirm(isSignedIn() ? "Bring back the sample cases? What you share with others stays." : "Remove your changes to cases and bring back the samples?") && resetCases()}>Reset cases</button>
      </p>
    </div>
  );
}

function List({ cases, askedType, startNew }: { cases: Case[]; askedType: string; startNew: boolean }) {
  const { episodeId, roleId } = useWorkspace();
  const { grants } = useSettings();
  const scopes = useScopes();
  const [typeId, setTypeId] = useState(CASE_TYPES.some((t) => t.id === askedType) ? askedType : "");
  const [waiting, setWaiting] = useState("");
  const [query, setQuery] = useState("");
  const [closed, setClosed] = useState(false);
  const [adding, setAdding] = useState(startNew);
  const scope = scopes.some((s) => s.id === episodeId) ? episodeId : "company";
  const mayAdd = CASE_TYPES.filter((t) => mayUseCase(grants, roleId, { typeId: t.id, scope }, "edit"));
  const rows = cases
    .filter((c) => inEpisode(c, episodeId) && !!c.outcome === closed && (!typeId || c.typeId === typeId) && `${c.code} ${c.party} ${c.contact}`.toLowerCase().includes(query.trim().toLowerCase()))
    .map((c) => {
      const steps = nextSteps(c);
      return { c, step: steps.find((s) => (waiting === "me" ? s.personId === CURRENT_PERSON_ID : !waiting || s.side === waiting)) };
    })
    .filter((r) => !waiting || r.step)
    .sort((a, b) => (a.step?.due ?? "9999").localeCompare(b.step?.due ?? "9999") || a.c.code.localeCompare(b.c.code));
  return (
    <>
      <div className="page-heading">
        <div><h1>Cases</h1><p>One record for each agreement with a person or company outside FoN. <Link href="/outside-access">Who has access to a portal</Link></p></div>
        {mayAdd.length ? <button type="button" className="button button-primary" onClick={() => setAdding(true)}>New case</button> : null}
      </div>
      <div className="view-options">
        <SelectField label="With" value={typeId} empty="Everyone" options={CASE_TYPES} onChange={setTypeId} />
        <SelectField label="Waiting for" value={waiting} empty="Anyone" options={WAITING} onChange={setWaiting} />
        <TextField label="Search" type="search" placeholder="Name or case number" value={query} onChange={setQuery} />
        <label className="check"><input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} /> Closed cases</label>
      </div>
      {rows.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Cases">
          <table className="work-table entry">
            <thead><tr>{["With", "Stage", "Next step", "Due", "Progress"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map(({ c, step }) => (
                <tr key={c.id}>
                  <th scope="row"><Link href={caseHref(c.id)}>{c.party}</Link><small>{c.code} · {caseType(c.typeId).label} · {scopeLabel(scopes, c.scope)}</small></th>
                  <td>{c.outcome ? (c.outcome.kind === "completed" ? "Completed" : "Stopped") : caseType(c.typeId).stages[c.stage][0]}</td>
                  <td>{step ? <>{step.text}<small>{step.side === "them" ? c.party : personName(step.personId)}</small></> : c.outcome?.reason || "–"}</td>
                  <td><DueText due={step?.due ?? null} /></td>
                  <td><Progress of={c} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="empty">No cases match.</p>}
      {adding && mayAdd.length ? <NewCaseForm types={mayAdd.map((t) => ({ id: t.id, label: t.label }))} typeId={typeId} scope={scope} onClose={() => setAdding(false)} /> : null}
    </>
  );
}

function NewCaseForm({ types, typeId, scope, onClose }: { types: { id: string; label: string }[]; typeId: string; scope: string; onClose: () => void }) {
  const router = useRouter();
  const scopes = useScopes();
  const first = types.find((t) => t.id === typeId)?.id ?? types[0].id;
  return (
    <FormModal title="New case" saveLabel="Open case" initial={{ typeId: first, scope, party: "", contact: "", ownerId: caseType(first).stages[0][1] }} onClose={onClose} onSave={(input) => {
      const made = startCase(input);
      if (typeof made === "string") return made;
      router.push(`/cases?case=${made.id}`);
    }}>
      {(r, set) => (
        <>
          <TextField label="Person or organisation" value={r.party} onChange={(party) => set({ party })} />
          <div className="record-fields stacked">
            <SelectField label="With" value={r.typeId} options={types} onChange={(id) => set({ typeId: id, ownerId: caseType(id).stages[0][1] })} />
            <SelectField label="Episode" value={r.scope} options={scopes} onChange={(v) => set({ scope: v })} />
            <SelectField label="FoN contact" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
            <TextField label="Their contact" value={r.contact} onChange={(contact) => set({ contact })} />
          </div>
          <p className="quiet stacked">Starts with {caseType(r.typeId).items.length} items: {caseType(r.typeId).items.map(([title]) => title).join(", ")}. This is our suggestion. You can add items or mark them as not needed.</p>
        </>
      )}
    </FormModal>
  );
}
