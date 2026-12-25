"use client";

import { useState } from "react";
import { doubledOpportunities, joinAccounts, joinsOf, maybeSameAccounts, separateAccounts, type Account, type Commercial, type Join } from "@/data/commercial";
import { changeCommercial } from "@/data/commercial-store";
import { personName } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { SelectField } from "../work/fields";

const BLOCKED = "One of these companies also has an opportunity in an episode that your role cannot change. Ask somebody who can.";
const count = (n: number) => `${n} ${n === 1 ? "opportunity" : "opportunities"}`;

/** Finds, joins and separates two records of one company. A join moves every episode, so the role must be able to change all of them. */
export function SameCompany({ s, a, canEdit, mayEdit }: { s: Commercial; a: Account; canEdit: boolean; mayEdit: (scope: string) => boolean }) {
  const [joining, setJoining] = useState<string | null>(null);
  const [parting, setParting] = useState<Join | null>(null);
  const similar = maybeSameAccounts(s, a);
  const joins = joinsOf(s, a.id);
  const ofBoth = (...ids: string[]) => s.opportunities.filter((o) => ids.includes(o.accountId));
  return (
    <>
      {canEdit && similar.length ? <p className="returned stacked">Maybe the same company: {similar.map((x, i) => <span key={x.id}>{i ? ", " : ""}<b>{x.name}</b> ({personName(x.ownerId)}) <button type="button" className="text-button" onClick={() => setJoining(x.id)}>Compare <span className="sr-only">with {x.name}</span></button></span>)}</p> : null}
      {joins.map((j) => <p key={j.id} className="quiet stacked">Joined with {j.other.name}{[j.other.contact, j.other.email].some(Boolean) ? ` (${[j.other.contact, j.other.email].filter(Boolean).join(", ")})` : ""} by {personName(j.by)}, <When at={j.at} />: “{j.why}” {canEdit ? <button type="button" className="text-button" onClick={() => setParting(j)}>Separate <span className="sr-only">{j.other.name}</span></button> : null}</p>)}
      {canEdit && s.accounts.length > 1 && !similar.length ? <p className="stacked"><button type="button" className="text-button" onClick={() => setJoining("")}>Join with another record of this company</button></p> : null}

      {joining !== null ? (
        <FormModal title="Is this one company?" saveLabel="Join them" initial={{ other: joining, keep: a.id, why: "" }} onClose={() => setJoining(null)} onSave={(r) => {
          if (!r.other) return "Choose the other record.";
          if (!ofBoth(a.id, r.other).every((o) => mayEdit(o.scope))) return BLOCKED;
          return changeCommercial((x, act) => joinAccounts(x, r.keep, r.keep === a.id ? r.other : a.id, r.why, act));
        }}>
          {(r, set) => {
            const other = s.accounts.find((x) => x.id === r.other);
            const keep = other && r.keep === other.id ? other : a;
            const gone = keep === a ? other : a;
            return (
              <>
                <SelectField label="The other record" value={r.other} empty="Choose" options={s.accounts.filter((x) => x.id !== a.id).map((x) => ({ id: x.id, label: `${x.name} (${personName(x.ownerId)})` }))} onChange={(id) => set({ other: id, keep: a.id })} />
                {other && gone ? (
                  <>
                    <div className="compare stacked">{[a, other].map((x) => (
                      <label key={x.id} className="check">
                        <input type="radio" name="keep" checked={keep.id === x.id} onChange={() => set({ keep: x.id })} />
                        <span><b>Keep {x.name}</b>{[x.parent, x.domain, x.contact, x.email, `Owner: ${personName(x.ownerId)}`, count(ofBoth(x.id).length)].filter(Boolean).map((t, i) => <small key={i}>{t}</small>)}</span>
                      </label>
                    ))}</div>
                    <p className="stacked">{keep.name} keeps its own details and gets what is missing. {gone.name} becomes one of its other names{ofBoth(gone.id).length ? `, and ${count(ofBoth(gone.id).length)} moves over` : ""}.{gone.ownerId !== keep.ownerId ? ` ${personName(keep.ownerId)} owns the whole relationship from now on, so tell ${personName(gone.ownerId)}.` : ""} You can separate them later.</p>
                    {doubledOpportunities(s, a.id, other.id).map(([x, y]) => <p key={x.id + y.id} className="returned stacked">{x.code} and {y.code} are both open as “{x.title}” in one episode. Both stay, so close the extra one afterwards.</p>)}
                  </>
                ) : null}
                <Area label="How do you know?" value={r.why} onChange={(why) => set({ why })} />
              </>
            );
          }}
        </FormModal>
      ) : null}
      {parting ? (
        <FormModal title={`Separate ${parting.other.name}`} saveLabel="Separate them" initial={{ why: "" }} onClose={() => setParting(null)} onSave={(r) => (ofBoth(a.id).every((o) => mayEdit(o.scope)) ? changeCommercial((x, act) => separateAccounts(x, parting.id, r.why, act)) : BLOCKED)}>
          {(r, set) => <><p>{parting.other.name} comes back as it was{parting.moved.length ? `, with the ${count(parting.moved.length)} it brought` : ""}. {personName(parting.other.ownerId)} owns it again. Whatever was opened after the join stays with {a.name}.</p><Area label="Why are they two companies?" value={r.why} onChange={(why) => set({ why })} /></>}
        </FormModal>
      ) : null}
    </>
  );
}
