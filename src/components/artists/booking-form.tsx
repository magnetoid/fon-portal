"use client";

import { editBooking, hasSlot, startBooking, type Booking, type NewBooking } from "@/data/artists";
import { changeArtists } from "@/data/artists-store";
import { useAccess, useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID } from "@/data/work";
import { FormModal } from "../settings/form-modal";
import { OPTIONS, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";

const ZONES = ["Europe/Lisbon", "Europe/London", "Europe/Belgrade", "Europe/Berlin", "Europe/Madrid", "Europe/Paris", "UTC"];

/** Opens a booking, or changes one. Moving the set withdraws an offer that nobody confirmed yet. */
export function BookingForm({ booking, scope, onSaved, onClose }: { booking?: Booking; scope: string; onSaved?: (id: string) => void; onClose: () => void }) {
  const may = useAccess(useWorkspace().roleId);
  const { defaults } = useSettings();
  const scopes = useScopes().filter((x) => may("Bookings", x.id, "edit"));
  const initial: NewBooking = booking
    ? { scope: booking.scope, artist: booking.artist, agency: booking.agency, contact: booking.contact, email: booking.email, ownerId: booking.ownerId, slot: booking.slot }
    : { scope, artist: "", agency: "", contact: "", email: "", ownerId: CURRENT_PERSON_ID, slot: { stage: "", start: "", end: "", zone: defaults.timeZone } };
  const zones = ZONES.includes(initial.slot.zone) ? ZONES : [...ZONES, initial.slot.zone];
  const open = booking && booking.dealN === null && booking.offers.some((o) => o.answer === null || o.answer === "accepted");
  return (
    <FormModal title={booking ? `Edit ${booking.artist}` : "New booking"} initial={initial} saveLabel={booking ? "Save" : "Open booking"} onClose={onClose} onSave={(r) => {
      let id = booking?.id ?? "";
      const failed = changeArtists((s, act) => {
        const next = booking ? editBooking(s, booking.id, r, act) : startBooking(s, r, act);
        if (typeof next !== "string" && !booking) id = next.bookings.at(-1)!.id;
        return next;
      });
      if (failed) return failed;
      onSaved?.(id);
    }}>
      {(r, set) => {
        const slot = (change: Partial<NewBooking["slot"]>) => set({ slot: { ...r.slot, ...change } });
        return (
          <>
            <div className="record-fields two">
              <TextField label="Artist" value={r.artist} onChange={(artist) => set({ artist })} />
              <TextField label="Agency" value={r.agency} onChange={(agency) => set({ agency })} />
              <TextField label="Contact person" value={r.contact} onChange={(contact) => set({ contact })} />
              <TextField label="Email" type="email" value={r.email} onChange={(email) => set({ email })} />
              {booking ? null : <SelectField label="Episode" value={r.scope} options={scopes} onChange={(v) => set({ scope: v })} />}
              <SelectField label="FoN person" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
              <TextField label="Stage" value={r.slot.stage} onChange={(stage) => slot({ stage })} />
              <SelectField label="Time zone" value={r.slot.zone} options={zones.map((z) => ({ id: z, label: z }))} onChange={(zone) => slot({ zone })} />
              <TextField label="Set starts, local time" type="datetime-local" value={r.slot.start} onChange={(start) => slot({ start, end: r.slot.end || start })} />
              <TextField label="Set ends, local time" type="datetime-local" value={r.slot.end} onChange={(end) => slot({ end })} />
            </div>
            {open && hasSlot(r.slot) && JSON.stringify(r.slot) !== JSON.stringify(booking.slot) ? <p className="quiet stacked">Moving the set withdraws the open offer, because the offer names the stage and the time.</p> : null}
          </>
        );
      }}
    </FormModal>
  );
}
