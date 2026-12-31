"use client";

import { useState } from "react";
import { answerApproval, artistView, respond, type Artists, type Booking } from "@/data/artists";
import { changeArtists } from "@/data/artists-store";
import { PARTY } from "@/data/cases";
import { useSetup } from "@/data/setup-store";
import { useToday } from "@/data/work-store";
import { FormModal } from "../settings/form-modal";
import { Sheet } from "../setup/documents-view";
import { NumberField, TextField } from "../work/fields";
import { Area, TermList, usageText } from "./parts";

type Seen = ReturnType<typeof artistView>;

/** Draws only what `artistView` returns. The external portal must do the same. */
export function ArtistPreview({ s, b, money, canEdit }: { s: Artists; b: Booking; money: boolean; canEdit: boolean }) {
  const seen = artistView(s, b);
  return (
    <section className="panel outside" aria-label="What they see">
      <p className="quiet">Preview for staff. Anything you answer here is recorded as sent by {b.artist}.</p>
      <h2>{seen.artist}</h2>
      <p>{seen.code}{seen.set ? ` · ${seen.set}` : ""} · Your FoN contact: {seen.contact}</p>
      <Moved from={seen.moved} />
      {seen.ended ? <p className="returned stacked">This booking has ended.</p> : null}
      <fieldset className="plain" disabled={!canEdit || seen.ended}>
        <h3>Offer</h3>
        {!seen.offer ? <p className="quiet">Nothing yet.</p> : money ? <OfferAnswer key={seen.offer.n} id={b.id} offer={seen.offer} /> : <p className="quiet">The offer is hidden, because your role cannot see financial details.</p>}
        <h3>For your approval</h3>
        {seen.approvals.length ? seen.approvals.map((a) => <ApprovalAnswer key={`${a.id} ${a.n}`} a={a} />) : <p className="quiet">Nothing right now.</p>}
      </fieldset>
    </section>
  );
}

/** An agreed offer still names the old time, so say which one counts. */
export const Moved = ({ from }: { from: string }) => (from ? <p className="returned stacked">Your set has moved. The time above is the current one. In the agreed offer it was {from}.</p> : null);

export function OfferAnswer({ id, offer }: { id: string; offer: NonNullable<Seen["offer"]> }) {
  const today = useToday();
  const { stationery } = useSetup();
  const [countering, setCountering] = useState(false);
  const [problem, setProblem] = useState("");
  const [accepting, setAccepting] = useState(false);
  const decline = () => setProblem(changeArtists((s, act) => respond(s, id, offer.n, "declined", {}, "", today, act), PARTY));
  return (
    <article className="revision">
      <p><b>Version {offer.n}</b> <span className="badge">{offer.agreed ? "Agreed" : offer.from === "them" ? "FoN is reading your counteroffer" : offer.answer === "accepted" ? "You accepted. FoN confirms next" : offer.answer === "declined" ? "You declined" : "Waiting for you"}</span></p>
      {offer.signed ? <p>Accepted by {offer.signed}.</p> : null}
      {offer.comment ? <p>“{offer.comment}”</p> : null}
      <TermList terms={offer.terms} money />
      {offer.letter ? <Sheet stationery={stationery} body={offer.letter} /> : null}
      {offer.from === "fon" && !offer.answer ? (
        <div className="inline-actions wrap">
          <button type="button" className="button button-small button-primary" onClick={() => setAccepting(true)}>Accept version {offer.n}</button>
          <button type="button" className="button button-small" onClick={() => setCountering(true)}>Send a counteroffer</button>
          <button type="button" className="button button-small" onClick={() => window.confirm("Decline this offer? The booking ends.") && decline()}>Decline</button>
        </div>
      ) : null}
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      {accepting ? (
        <FormModal title={`Accept version ${offer.n}`} saveLabel="Accept the offer" initial={{ name: "", role: "" }} onClose={() => setAccepting(false)} onSave={(signer) => changeArtists((s, act) => respond(s, id, offer.n, "accepted", {}, "", today, act, signer), PARTY)}>
          {(r, set) => <><p>You accept these terms for the artist. FoN keeps your name with this version. The contract follows.</p><div className="record-fields two"><TextField label="Your full name" value={r.name} onChange={(name) => set({ name })} /><TextField label="Your role, such as manager" value={r.role} onChange={(role) => set({ role })} /></div></>}
        </FormModal>
      ) : null}
      {countering ? (
        <FormModal title="Counteroffer" saveLabel="Send counteroffer" initial={{ fee: offer.terms.fee, deposit: offer.terms.deposit, billing: offer.terms.billing, travel: offer.terms.travel, comment: "" }} onClose={() => setCountering(false)} onSave={({ comment, ...change }) => changeArtists((s, act) => respond(s, id, offer.n, "counter", change, comment, today, act), PARTY)}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                <NumberField label={`Fee, ${offer.terms.currency}`} min={0} value={r.fee} onChange={(fee) => set({ fee })} />
                <NumberField label={`Deposit, ${offer.terms.currency}`} min={0} value={r.deposit} onChange={(deposit) => set({ deposit: deposit ?? 0 })} />
              </div>
              <Area label="Billing" value={r.billing} onChange={(billing) => set({ billing })} />
              <Area label="Travel and rooms" value={r.travel} onChange={(travel) => set({ travel })} />
              <Area label="Why, or what else should change" value={r.comment} onChange={(comment) => set({ comment })} />
            </>
          )}
        </FormModal>
      ) : null}
    </article>
  );
}

export function ApprovalAnswer({ a }: { a: Seen["approvals"][number] }) {
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const answer = (kind: "approved" | "changes") => setProblem(changeArtists((s) => answerApproval(s, a.id, a.n, kind, note), PARTY));
  return (
    <article className="revision">
      <p><b>{a.title}</b> <span className="badge">{a.answer === "approved" ? "You approved this" : a.answer === "changes" ? "You asked for changes" : "Waiting for you"}</span></p>
      <p>{a.type}, version {a.n} · <a href={a.link} target="_blank" rel="noopener noreferrer">Open the file</a></p>
      <p><small>Used for: {usageText(a.use)}</small></p>
      {a.note ? <p>“{a.note}”</p> : null}
      {a.answer ? null : (
        <div className="send-form">
          <textarea rows={2} aria-label={`What should change in ${a.title}`} placeholder="What should change? Only if you ask for changes." value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="inline-actions"><button type="button" className="button button-small button-primary" onClick={() => answer("approved")}>Approve this use</button><button type="button" className="button button-small" onClick={() => answer("changes")}>Ask for changes</button></div>
        </div>
      )}
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
    </article>
  );
}
