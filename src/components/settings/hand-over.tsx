"use client";

import Link from "next/link";
import { useState } from "react";
import { useArtists } from "@/data/artists-store";
import { useAllCases } from "@/data/cases-store";
import { usePurchasing } from "@/data/purchases-store";
import { useScopes } from "@/data/setup-store";
import { dueLabel, scopeLabel, sortWork, type WorkItem } from "@/data/work";
import { updateWork, useToday, useWork } from "@/data/work-store";
import { SelectField } from "../work/fields";
import { recordHref } from "../work/work-record";
import { FormModal } from "./form-modal";

export type NextOwner = { id: string; name: string; mayOpen: (scope: string) => boolean };
/** What somebody still has to do. Finished work keeps their name. */
export const openWorkOf = (items: WorkItem[], personId: string) => sortWork(items.filter((i) => i.ownerId === personId && i.status !== "done"), "due-first");

const KEEP = "keep", NOBODY = "nobody";
/** Gives the open work of one person to others. Nothing changes until it is saved. */
export function HandOver({ person, people, onClose }: { person: { id: string; name: string }; people: NextOwner[]; onClose: () => void }) {
  const items = useWork(), scopes = useScopes(), today = useToday();
  // The list stays as it was when the window opened, also after the first change is saved.
  const [work] = useState(() => openWorkOf(items, person.id));
  const others = people.filter((p) => p.id !== person.id);
  const elsewhere = [
    [useAllCases().filter((c) => c.ownerId === person.id && !c.outcome).length, "cases", "/cases"],
    [useArtists().bookings.filter((b) => b.ownerId === person.id && !b.ended).length, "bookings", "/bookings"],
    [usePurchasing().purchases.filter((p) => p.ownerId === person.id && !p.closed).length, "purchases", "/purchases"],
  ].filter(([n]) => n) as [number, string, string][];
  function save({ all, one }: { all: string; one: Record<string, string> }) {
    const moves = work.map((i) => ({ i, to: one[i.id] ?? all })).filter((m) => m.to !== KEEP);
    const wrong = moves.find((m) => m.to !== NOBODY && !others.find((p) => p.id === m.to)?.mayOpen(m.i.scope));
    if (wrong) return `${others.find((p) => p.id === wrong.to)?.name ?? "This person"} cannot open ${scopeLabel(scopes, wrong.i.scope)}. Choose somebody else for “${wrong.i.title}”.`;
    moves.forEach(({ i, to }) => updateWork(i.id, { ownerId: to === NOBODY ? null : to }));
  }
  const choices = [{ id: KEEP, label: `Leave with ${person.name}` }, { id: NOBODY, label: "No owner, so the team can take it" }];
  return (
    <FormModal title={`Open work of ${person.name}`} saveLabel="Hand over" initial={{ all: NOBODY, one: {} as Record<string, string> }} onClose={onClose} onSave={save}>
      {(r, set) => (
        <>
          <p>{work.length} open {work.length === 1 ? "piece" : "pieces"} of work. Finished work keeps their name.</p>
          <SelectField label="Give everything to" value={r.all} options={[...choices, ...others.map((p) => ({ id: p.id, label: p.name }))]} onChange={(all) => set({ all, one: {} })} />
          <ul className="rows">
            {work.map((i) => (
              <li key={i.id}>
                <div><Link href={{ pathname: "/projects-tasks", query: recordHref(i.id).query }}><b>{i.title}</b></Link><small>{i.type === "project" ? "Project · " : ""}{scopeLabel(scopes, i.scope)} · {dueLabel(i.due, today)}</small></div>
                <SelectField label={`New owner of ${i.title}`} value={r.one[i.id] ?? r.all} options={[...choices, ...others.filter((p) => p.mayOpen(i.scope)).map((p) => ({ id: p.id, label: p.name })), ...(others.some((p) => p.id === (r.one[i.id] ?? r.all) && !p.mayOpen(i.scope)) ? [{ id: r.one[i.id] ?? r.all, label: "Cannot open this event" }] : [])]} onChange={(to) => set({ one: { ...r.one, [i.id]: to } })} />
              </li>
            ))}
          </ul>
          {elsewhere.length ? <p className="quiet">They also have {elsewhere.map(([n, what, href], i) => <span key={what}>{i ? ", " : ""}<Link href={href}>{n} {what}</Link></span>)}. Those change their person on their own screens.</p> : null}
        </>
      )}
    </FormModal>
  );
}

/** Opens by itself when somebody was switched off, left a team or lost an event, and stays in their row until the work is gone. */
export function HandOverButton({ items, person, onOpen }: { items: WorkItem[]; person: { id: string; name: string }; onOpen: () => void }) {
  const n = openWorkOf(items, person.id).length;
  return n ? <button type="button" className="button button-small" aria-label={`Hand over the work of ${person.name}`} onClick={onOpen}>{n} open</button> : null;
}
