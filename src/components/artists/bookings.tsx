"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { addNote, advanced, ADVANCING, announcement, caseOf, clashes, daySheet, dropHold, endBooking, riderChanged, riderOf, placeHold, setDay, sheetState, slotText, statusOf, swapSets, swapsFor, emptyTrip, type Trip, type Artists, type Booking } from "@/data/artists";
import { changeArtists, changeArtistsAndCases } from "@/data/artists-store";
import { itemNamed, itemState, PARTY, submit, waitsFor, type Case } from "@/data/cases";
import { changeCase } from "@/data/cases-store";
import { useAccess } from "@/data/settings-store";
import { usePurchasing } from "@/data/purchases-store";
import { useScopes } from "@/data/setup-store";
import { formatDate, inEpisode, personName, scopeLabel } from "@/data/work";
import { caseHref, StateBadge, When } from "../cases/parts";
import { PrintButton } from "../print-button";
import { purchaseHref } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { ArtistPreview } from "./artist-preview";
import { BookingForm } from "./booking-form";
import { OfferPanel } from "./offer-panel";
import { Area, ArtistsPage, BookingBadge, bookingHref, useArtistData } from "./parts";
import { TabRow } from "../tab-row";

export function BookingsScreen() {
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const router = useRouter();
  const params = useSearchParams();
  const data = useArtistData();
  const [adding, setAdding] = useState(false);
  const [show, setShow] = useState("live");
  const readable = data.s.bookings.filter((b) => may("Bookings", b.scope, "read"));
  const asked = params.get("booking");
  const booking = readable.find((b) => b.id === asked);
  const mine = scopes.filter((x) => may("Bookings", x.id, "edit"));
  const first = mine.find((x) => x.id === episodeId) ?? mine.at(-1);
  const list = readable.filter((b) => inEpisode(b, episodeId) && (show === "all" || !b.ended)).toSorted((a, b) => (a.slot.start || "9").localeCompare(b.slot.start || "9"));
  return (
    <ArtistsPage title="Bookings" note="From the first enquiry to a confirmed set." needs="Bookings" action={first && !asked ? <button type="button" className="button button-primary" onClick={() => setAdding(true)}>New booking</button> : undefined}>
      {booking ? <BookingView key={booking.id} b={booking} tab={params.get("tab") ?? ""} {...data} /> : asked ? <p className="empty">This booking does not exist here, or your role cannot open it. <Link href="/bookings">All bookings</Link></p> : (
        <>
          <div className="view-options"><SelectField label="Show" value={show} options={[{ id: "live", label: "Current bookings" }, { id: "all", label: "Also declined and cancelled" }]} onChange={setShow} /></div>
          {list.length ? (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Bookings">
              <table className="work-table entry">
                <thead><tr>{["Artist", "Status", "Set", "FoN person"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
                <tbody>{list.map((b) => {
                  const rivals = b.ended ? [] : clashes(data.s, b);
                  return (
                    <tr key={b.id}>
                      <th scope="row"><Link href={bookingHref(b.id)}>{b.artist}</Link><small>{b.code}{b.agency ? ` · ${b.agency}` : ""} · {scopeLabel(scopes, b.scope)}</small></th>
                      <td><BookingBadge status={statusOf(b, data.cases, data.today)} />{b.hold ? <small>Priority {b.hold.priority}, until {formatDate(b.hold.expires)}</small> : null}</td>
                      <td>{slotText(b.slot)}{rivals.length ? <small className="due-late">Same time: {rivals.map((x) => x.artist).join(", ")}</small> : null}</td>
                      <td>{personName(b.ownerId)}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          ) : <p className="empty">No bookings here.</p>}
        </>
      )}
      {adding && first ? <BookingForm scope={first.id} onClose={() => setAdding(false)} onSaved={(id) => router.push(bookingHref(id))} /> : null}
    </ArtistsPage>
  );
}

const TABS = [{ id: "offer", label: "Offer" }, { id: "day", label: "Show day" }, { id: "history", label: "Notes & history" }, { id: "artist", label: "What they see" }];

function BookingView({ b, tab: asked, s, cases, today }: { b: Booking; tab: string } & ReturnType<typeof useArtistData>) {
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const [form, setForm] = useState<"edit" | "hold" | "swap" | "end" | null>(null);
  const [problem, setProblem] = useState("");
  const canEdit = may("Bookings", b.scope, "edit");
  const mayOffer = may("Offers", b.scope, "read");
  const money = may("Offers", b.scope, "finance");
  const tab = TABS.find((t) => t.id === asked)?.id ?? "offer";
  const status = statusOf(b, cases, today);
  const c = caseOf(b, cases);
  const mayCase = may("Advancing", b.scope, "read");
  const rivals = b.ended ? [] : clashes(s, b);
  const news = announcement(b, cases, today);
  const contract = c && itemNamed(c, "Signed contract");
  const live = canEdit && !b.ended;
  const partners = swapsFor(s, b);
  return (
    <div className="setup">
      <p className="record-path"><Link href="/bookings">Bookings</Link> / {b.code} / {scopeLabel(scopes, b.scope)}</p>
      <section className="panel" aria-label={b.artist}>
        <header>
          <div><h2>{b.artist}</h2><p>{slotText(b.slot)}{b.slot.start ? ` (${b.slot.zone})` : ""}</p><p>{b.agency || "No agency"}{canEdit && b.contact ? ` · ${b.contact}` : ""}{canEdit && b.email ? <> · <a href={`mailto:${b.email}`}>{b.email}</a></> : null} · FoN contact: {personName(b.ownerId)}</p></div>
          <BookingBadge status={status} />
        </header>
        {live ? (
          <div className="inline-actions wrap">
            <button type="button" className="button button-small" onClick={() => setForm("edit")}>Edit booking</button>
            {partners.length ? <button type="button" className="button button-small" onClick={() => setForm("swap")}>Swap with another set</button> : null}
            {b.dealN === null ? <button type="button" className="button button-small" onClick={() => setForm("hold")}>{b.hold ? "Change the hold" : "Place a hold"}</button> : null}
            {b.hold ? <button type="button" className="button button-small" onClick={() => setProblem(changeArtists((x, act) => dropHold(x, b.id, act)))}>Release the hold</button> : null}
            <button type="button" className="text-button" onClick={() => setForm("end")}>Cancel booking</button>
          </div>
        ) : null}
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        {b.ended ? <p className="returned stacked"><b>{b.ended.kind === "declined" ? "Declined" : "Cancelled"}</b> <When at={b.ended.at} />: {b.ended.reason}</p> : null}
        {b.hold ? <p className="stacked">Hold with priority {b.hold.priority}, until {formatDate(b.hold.expires)} {b.hold.expires.slice(0, 4)}. A hold is not a confirmed set.</p> : null}
        {rivals.length ? <p className="returned stacked">Also wanted for this time: {rivals.map((x, i) => <span key={x.id}>{i ? ", " : ""}<Link href={bookingHref(x.id)}>{x.artist}</Link>{x.hold ? ` (hold ${x.hold.priority})` : ""}</span>)}</p> : null}
        {b.dealN !== null ? (
          <dl className="summary stacked">
            <div><dt>Contract</dt><dd>{contract ? <StateBadge state={itemState(contract)} /> : "–"}</dd></div>
            <div><dt>Advancing</dt><dd>{c ? `${advanced(c)} of ${ADVANCING.length} parts accepted` : "–"}</dd></div>
            <div><dt>Announcement</dt><dd>{typeof news === "string" ? news : "Allowed now"}</dd></div>
            <div><dt>Case</dt><dd>{c ? (mayCase ? <Link href={caseHref(c.id)}>{c.code}</Link> : c.code) : "Its case was removed"}</dd></div>
          </dl>
        ) : null}
      </section>
      <TabRow label="Booking">{TABS.map((t) => <Link key={t.id} href={bookingHref(b.id, t.id)} aria-current={t.id === tab ? "page" : undefined}>{t.label}</Link>)}</TabRow>
      {tab === "offer" ? (mayOffer ? <OfferPanel b={b} status={status} canEdit={may("Offers", b.scope, "edit")} money={money} /> : <p className="panel">Your role cannot see offers here.</p>)
        : tab === "day" ? <><ShowDay b={b} c={c} canEdit={may("Advancing", b.scope, "edit") && !b.ended} /><LinkedPurchases b={b} cases={cases} /></>
        : tab === "history" ? <Notes b={b} canEdit={canEdit} />
        : <ArtistPreview s={s} b={b} money={money} canEdit={canEdit} />}
      {form === "edit" ? <BookingForm booking={b} scope={b.scope} onClose={() => setForm(null)} /> : form === "hold" ? (
        <FormModal title={`Hold for ${b.artist}`} saveLabel="Save hold" initial={{ priority: b.hold?.priority ?? Math.max(0, ...rivals.map((x) => x.hold?.priority ?? 0)) + 1, expires: b.hold?.expires ?? "" }} onClose={() => setForm(null)} onSave={(r) => changeArtists((x, act, all) => placeHold(x, b.id, r, today, all, act))}>
          {(r, set) => <div className="record-fields two"><NumberField label="Priority" min={1} value={r.priority} onChange={(priority) => set({ priority: priority ?? 0 })} /><DateField label="Until" value={r.expires || null} onSave={(d) => set({ expires: d ?? "" })} /></div>}
        </FormModal>
      ) : form === "swap" ? (
        <FormModal title={`Swap ${b.artist} with another set`} saveLabel="Swap the sets" initial={{ id: partners[0]?.id ?? "" }} onClose={() => setForm(null)} onSave={(r) => changeArtists((x, act) => swapSets(x, b.id, r.id, act))}>
          {(r, set) => { const o = partners.find((x) => x.id === r.id); return <><SelectField label="Other set" value={r.id} options={partners.map((x) => ({ id: x.id, label: `${x.artist}, ${slotText(x.slot)}` }))} onChange={(id) => set({ id })} />{o ? <ul className="rows"><li><div><b>{b.artist}</b><small>{slotText(b.slot)} becomes {slotText(o.slot)}</small></div></li><li><div><b>{o.artist}</b><small>{slotText(o.slot)} becomes {slotText(b.slot)}</small></div></li></ul> : null}<p className="quiet stacked">Both move together. The released timetable stays as it is until somebody releases the next version.</p></>; }}
        </FormModal>
      ) : form === "end" ? (
        <FormModal title="Cancel this booking" saveLabel="Cancel booking" initial={{ reason: "" }} onClose={() => setForm(null)} onSave={(r) => changeArtistsAndCases((x, all, act) => endBooking(x, all, b.id, r.reason, act))}>
          {(r, set) => <><p>{c ? `This also stops case ${c.code} and frees the time.` : "This frees the time."} The record stays.</p><Area label="Why it ends" value={r.reason} onChange={(reason) => set({ reason })} /></>}
        </FormModal>
      ) : null}
    </div>
  );
}

function ShowDay({ b, c, canEdit }: { b: Booking; c?: Case; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState("");
  if (!c) return <p className="panel">The show day starts after the terms are agreed.</p>;
  const item = itemNamed(c, "Day sheet");
  const state = sheetState(b, c);
  const wait = item && waitsFor(c, item);
  const last = item?.revisions.at(-1);
  return (
    <section className="panel" aria-label="Day sheet">
      <header>
        <div><h2>Day sheet</h2><p>{state === "none" ? "Not sent yet." : state === "current" ? `Version ${last!.n} is up to date.` : `Version ${last!.n} is out of date. The set or the travel changed after it was sent.`}</p></div>
        {canEdit ? (
          <div className="inline-actions">
            <button type="button" className="button button-small" onClick={() => setEditing(true)}>Edit the day</button>
            {item && !c.outcome && state !== "current" ? <button type="button" className="button button-small button-primary" disabled={!!wait} onClick={() => setProblem(changeCase(c.id, (x, act) => submit(x, item.id, item.revisions.length, { text: daySheet(b, x), link: "" }, act)))}>Send version {item.revisions.length + 1}</button> : null}
          </div>
        ) : null}
      </header>
      {wait ? <p className="quiet stacked">“{wait.title}” has to be accepted first.</p> : null}
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      <pre className="revision day-sheet">{daySheet(b, c)}</pre>
      <p><PrintButton about={b.artist} /></p>
      {editing ? (
        <FormModal title="Show day" initial={{ ...b.day, trips: b.day.trips ?? [] }} onClose={() => setEditing(false)} onSave={(day) => changeArtists((s, act) => setDay(s, b.id, day, act))}>
          {(r, set) => {
            const trip = (id: string, change: Partial<Trip>) => set({ trips: r.trips.map((t) => (t.id === id ? { ...t, ...change } : t)) });
            return <><div className="record-fields two">
              <TextField label="Pickup" placeholder="18:00, hotel" value={r.pickup} onChange={(pickup) => set({ pickup })} />
              <TextField label="Load-in" value={r.loadIn} onChange={(loadIn) => set({ loadIn })} />
              <TextField label="Soundcheck" value={r.soundcheck} onChange={(soundcheck) => set({ soundcheck })} />
              <TextField label="Contact on the day" value={r.contact} onChange={(contact) => set({ contact })} />
            </div>
            <section className="record-section" aria-label="Travel">
              <h2>Travel</h2>
              {r.trips.map((t, i) => (
                <fieldset key={t.id} className="cost">
                  <legend className="quiet">Journey {i + 1}</legend>
                  <div className="record-fields two">
                    <SelectField label="Direction" value={t.way} options={[{ id: "in", label: "Arrives" }, { id: "out", label: "Leaves" }]} onChange={(v) => trip(t.id, { way: v as Trip["way"] })} />
                    <TextField label={t.way === "in" ? "Arrives at" : "Leaves at"} type="datetime-local" value={t.at} onChange={(at) => trip(t.id, { at })} />
                    <TextField label="Flight, train, van or car" value={t.by} onChange={(by) => trip(t.id, { by })} />
                    <TextField label="Number" value={t.number} onChange={(number) => trip(t.id, { number })} />
                    <TextField label="Airport or station" value={t.place} onChange={(place) => trip(t.id, { place })} />
                    <NumberField label="People" min={1} value={t.people || null} onChange={(n) => trip(t.id, { people: n ?? 0 })} />
                    <TextField label="Pickup time" type="datetime-local" value={t.pickup} onChange={(pickup) => trip(t.id, { pickup })} />
                    <TextField label="Driver" value={t.driver} onChange={(driver) => trip(t.id, { driver })} />
                    <TextField label="Picked up from" value={t.from} onChange={(from) => trip(t.id, { from })} />
                    <TextField label="Taken to" value={t.to} onChange={(to) => trip(t.id, { to })} />
                  </div>
                  <button type="button" className="text-button" onClick={() => set({ trips: r.trips.filter((x) => x.id !== t.id) })}>Remove journey {i + 1}</button>
                </fieldset>
              ))}
              <button type="button" className="button button-small" onClick={() => set({ trips: [...r.trips, emptyTrip(r.trips)] })}>Add a journey</button>
            </section></>;
          }}
        </FormModal>
      ) : null}
    </section>
  );
}

/** What is bought for this artist, and whether it still follows their rider. */
function LinkedPurchases({ b, cases }: { b: Booking; cases: Case[] }) {
  const may = useAccess(useWorkspace().roleId);
  const n = riderOf(b, cases);
  const list = usePurchasing().purchases.filter((p) => p.forBooking === b.id);
  if (!list.length || !may("Purchases", b.scope, "read")) return null;
  return (
    <section className="panel" aria-label="Purchases for this artist">
      <h2>Purchases for this artist</h2>
      <ul className="rows">{list.map((p) => <li key={p.id}><div><b><Link href={purchaseHref(p.id)}>{p.title}</Link></b><small>{p.code}</small></div>{!p.closed && riderChanged(n, p.rider) ? <span className="badge badge-blocked">Rider changed</span> : null}</li>)}</ul>
    </section>
  );
}

function Notes({ b, canEdit }: { b: Booking; canEdit: boolean }) {
  const [text, setText] = useState("");
  return (
    <>
      {canEdit ? (
        <section className="panel staff-only" aria-label="Staff notes">
          <h2>Staff notes</h2><p>Only FoN sees these.</p>
          <ul className="comments">{b.notes.map((n) => <li key={n.id}><b>{personName(n.by)}</b> <When at={n.at} /><p>{n.text}</p></li>)}</ul>
          <form className="send-form" onSubmit={(e) => { e.preventDefault(); if (!changeArtists((s: Artists, act) => addNote(s, b.id, text, act))) setText(""); }}>
            <textarea rows={2} aria-label="New note" value={text} onChange={(e) => setText(e.target.value)} /><button className="button button-small" disabled={!text.trim()}>Save note</button>
          </form>
        </section>
      ) : null}
      <section className="panel" aria-label="History"><h2>History</h2><ul className="rows">{b.history.toReversed().map((e) => <li key={e.id}><div><b>{e.text}</b><small>{e.by === PARTY ? b.artist : personName(e.by)} <When at={e.at} /></small></div>{e.notify ? <span className="quiet">Notice to {e.notify === "them" ? b.agency || b.artist : "FoN"} not sent</span> : null}</li>)}</ul></section>
    </>
  );
}
