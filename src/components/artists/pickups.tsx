"use client";

import Link from "next/link";
import { pickups, rideText, tripText, type Artists } from "@/data/artists";
import { bookingHref } from "./parts";

/** Every journey of one event, for whoever sends the cars. */
export function Pickups({ s, scope }: { s: Artists; scope: string }) {
  const list = pickups(s, scope), open = list.filter(({ trip }) => !trip.pickup || !trip.driver).length;
  return (
    <section className="panel" aria-label="Pickups">
      <header><div><h2>Pickups</h2><p>{list.length ? open ? `${open} of ${list.length} still need a time or a driver.` : "Every journey has a time and a driver." : "No journeys yet. They are entered on the show day of each booking."}</p></div></header>
      {list.length ? <ul className="rows">{list.map(({ booking: b, trip: t }) => (
        <li key={`${b.id} ${t.id}`}><div><b>{t.pickup ? t.pickup.slice(11) : "No time"} <Link href={bookingHref(b.id, "day")}>{b.artist}</Link>, {t.people} {t.people === 1 ? "person" : "people"}</b><small>{rideText(t)}</small><small>{tripText(t)}</small></div>{t.pickup && t.driver ? null : <span className="badge badge-blocked">{t.pickup ? "No driver" : "No pickup"}</span>}</li>
      ))}</ul> : null}
    </section>
  );
}
