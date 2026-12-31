"use client";

import Link from "next/link";
import { lessonsFor, type Piece } from "@/data/creative";
import { assetById, MOODBOARD, REFERENCE, shelfOf, versionOf, type Media, type Ref } from "@/data/media";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { scopeLabel } from "@/data/work";
import { assetHref, Checks, RefLine, Thumb } from "../media/parts";
import { dateText } from "../purchases/parts";
import { useWorkspace } from "../workspace";
import type { CreativeData } from "./parts";

/** Everything pinned for the brand, for this episode and on its moodboard. One line for each file. */
export const pinned = (m: Media, scope: string) => [...new Map([...shelfOf(m, "company").filter((x) => x.collection === REFERENCE), ...shelfOf(m, scope).filter((x) => x.collection === REFERENCE || x.collection === MOODBOARD)].map((x) => [x.assetId, x])).values()];

function useLessons(d: CreativeData) {
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  return lessonsFor(d.s).filter((x) => may("Creative learning", x.scope, "read"));
}

/** References and checked lessons that the brief carries, each with where it comes from. */
export function BriefExtras({ d, p }: { d: CreativeData; p: Piece }) {
  const { m, today } = d;
  const scopes = useScopes();
  const lessons = useLessons(d).filter((x) => p.lessons?.includes(x.id));
  const refs = (p.refs ?? []).filter((r) => assetById(m, r.assetId));
  return (
    <>
      <h3>References</h3>
      {refs.length ? <ul className="rows">{refs.map((r) => { const a = assetById(m, r.assetId)!; const note = pinned(m, p.scope).find((x) => x.assetId === a.id)?.note; return <li key={a.id} className="idea small"><Thumb v={versionOf(m, r)} kind={a.kind} /><div><Link href={assetHref(a.id)}><b>{a.name}</b></Link>{a.credit ? <small>Made by {a.credit}</small> : null}{note ? <small>{note}</small> : null}<RefLine m={m} r={r} channel="" today={today} /></div></li>; })}</ul> : <p>None chosen.</p>}
      <h3>What we learned before</h3>
      {lessons.length ? <ul className="rows">{lessons.map((x) => <li key={x.id}><div><Link href="/creative-learning"><b>{x.lesson || x.title}</b></Link><small>{[x.title, scopeLabel(scopes, x.scope), x.channel, x.market, x.from && `${dateText(x.from)}${x.to ? ` to ${dateText(x.to)}` : ""}`].filter(Boolean).join(" · ")}</small>{x.seen !== null && x.results !== null ? <small>Observed: {x.results} results from {x.seen} views</small> : null}</div></li>)}</ul> : <p>None chosen.</p>}
    </>
  );
}

export function BriefChoices({ d, scope, refs, lessons, onChange }: { d: CreativeData; scope: string; refs: Ref[]; lessons: string[]; onChange: (c: { refs?: Ref[]; lessons?: string[] }) => void }) {
  const { m } = d;
  const scopes = useScopes();
  const known = useLessons(d);
  // A file that left the shelf stays in the brief until somebody takes it out.
  const items = [...new Set([...pinned(m, scope).map((x) => x.assetId), ...refs.map((r) => r.assetId)])].flatMap((id) => assetById(m, id) ?? []);
  return (
    <>
      {items.length ? <Checks label="References to follow" options={items.map((a) => ({ id: a.id, label: a.name }))} value={refs.map((r) => r.assetId)} onChange={(ids) => onChange({ refs: ids.map((assetId) => refs.find((r) => r.assetId === assetId) ?? { assetId, pin: versionOf(m, { assetId, pin: null })?.n ?? null }) })} /> : <p className="quiet">Nothing is pinned yet. Add pictures in the <Link href={`/references?episode=${scope}`}>Reference bank</Link> or on the <Link href={`/moodboard?episode=${scope}`}>Moodboard</Link>.</p>}
      {known.length ? <Checks label="Lessons to use" options={known.map((x) => ({ id: x.id, label: `${x.lesson || x.title} (${scopeLabel(scopes, x.scope)})` }))} value={lessons} onChange={(ids) => onChange({ lessons: ids })} /> : <p className="quiet">No lesson is confirmed yet. Only confirmed lessons can go into a brief.</p>}
    </>
  );
}
