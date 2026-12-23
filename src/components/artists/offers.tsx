"use client";

import Link from "next/link";
import { statusOf, termText } from "@/data/artists";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, personName, scopeLabel } from "@/data/work";
import { useWorkspace } from "../workspace";
import { ArtistsPage, BookingBadge, bookingHref, useArtistData } from "./parts";

/** The newest version for each artist. The offer itself is written inside the booking. */
export function OffersScreen() {
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const { s, cases, today } = useArtistData();
  const list = s.bookings.filter((b) => inEpisode(b, episodeId) && may("Offers", b.scope, "read") && (b.offers.length || b.draft));
  const open = s.bookings.filter((b) => inEpisode(b, episodeId) && may("Offers", b.scope, "edit") && may("Offers", b.scope, "finance") && !b.ended && !b.offers.length && !b.draft);
  return (
    <ArtistsPage title="Offers" note="Every version stays readable. An offer books nobody." needs="Offers">
      {list.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Offers">
          <table className="work-table entry">
            <thead><tr>{["Artist", "Newest version", "Status", "Fee", "Answer by", "FoN person"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
            <tbody>{list.map((b) => {
              const last = b.offers.at(-1);
              return (
                <tr key={b.id}>
                  <th scope="row"><Link href={bookingHref(b.id, "offer")}>{b.artist}</Link><small>{b.code} · {scopeLabel(scopes, b.scope)}</small></th>
                  <td>{last ? `Version ${last.n}, ${last.from === "fon" ? "from FoN" : "from the artist"}` : "Not sent"}{b.draft ? <small>Draft of version {b.offers.length + 1}</small> : null}</td>
                  <td><BookingBadge status={statusOf(b, cases, today)} /></td>
                  <td>{!may("Offers", b.scope, "finance") ? "Hidden" : last ? termText(last.terms, "fee") : "–"}</td>
                  <td>{last ? termText(last.terms, "expires") : "–"}</td>
                  <td>{personName(b.ownerId)}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      ) : <p className="empty">No offers here.</p>}
      {open.length ? <section className="panel stacked" aria-label="Without an offer"><h2>Without an offer</h2><ul className="rows">{open.map((b) => <li key={b.id}><div><b>{b.artist}</b><small>{b.code}</small></div><Link href={bookingHref(b.id, "offer")}>Prepare an offer</Link></li>)}</ul></section> : null}
    </ArtistsPage>
  );
}
