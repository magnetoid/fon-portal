"use client";

import Link from "next/link";
import { ADVANCING, pickups, sheetState, slotText } from "@/data/artists";
import { useArtists } from "@/data/artists-store";
import { itemNamed, itemState, nextSteps } from "@/data/cases";
import { useCases } from "@/data/cases-store";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, personName, scopeLabel } from "@/data/work";
import { caseHref, DueText, StateBadge } from "../cases/parts";
import { useWorkspace } from "../workspace";
import { ArtistsPage, bookingHref } from "./parts";
import { Pickups } from "./pickups";

const SHORT = ["Technical", "Travel", "Party and rooms", "Hospitality", "Press"];
const SHEET = { none: ["Not sent", ""], current: ["Up to date", "done"], old: ["Out of date", "blocked"] } as const;

/** Reads the artist cases. Everything is changed inside the case, so there is one record. */
export function AdvancingScreen() {
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const artists = useArtists(), { bookings } = artists;
  const travel = scopes.filter((x) => inEpisode({ scope: x.id }, episodeId) && may("Advancing", x.id, "read") && pickups(artists, x.id).length);
  const rows = useCases(roleId).filter((c) => c.typeId === "artist" && !c.outcome && inEpisode(c, episodeId));
  return (
    <ArtistsPage title="Advancing" note="What each artist still has to send, and what FoN still has to check." needs="Advancing">
      {rows.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Advancing">
          <table className="work-table entry advancing">
            <thead><tr>{["Artist", ...SHORT, "Day sheet", "Next step"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
            <tbody>{rows.map((c) => {
              const b = bookings.find((x) => x.caseId === c.id && x.scope === c.scope);
              const [step] = nextSteps(c);
              const sheet = SHEET[b ? sheetState(b, c) : "none"];
              return (
                <tr key={c.id}>
                  <th scope="row"><Link href={caseHref(c.id)}>{c.party}</Link><small>{b ? slotText(b.slot) : scopeLabel(scopes, c.scope)}</small></th>
                  {ADVANCING.map((title) => { const item = itemNamed(c, title); return <td key={title}>{item ? <><StateBadge state={itemState(item)} />{["accepted", "waived"].includes(itemState(item)) ? null : <small><DueText due={item.due} /></small>}</> : "–"}</td>; })}
                  <td>{b ? <Link href={bookingHref(b.id, "day")}><span className={`badge badge-${sheet[1]}`}>{sheet[0]}</span></Link> : "–"}</td>
                  <td>{step ? <>{step.text}<small>{step.side === "them" ? c.party : personName(step.personId)}</small></> : "–"}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      ) : <p className="empty">Nobody is being prepared here. Agreed terms add the artist to this list.</p>}
      {travel.length ? <div className="setup stacked">{travel.map((x) => <div key={x.id}>{travel.length > 1 ? <h2>{x.label}</h2> : null}<Pickups s={artists} scope={x.id} /></div>)}</div> : null}
      <p className="quiet stacked">A change in one part does not reopen the others.</p>
    </ArtistsPage>
  );
}
