"use client";

import { riderOf } from "@/data/artists";
import { emptyLine, savePurchase, type Line, type Purchase, type PurchaseInput } from "@/data/purchases";
import { changePurchasing } from "@/data/purchases-store";
import { useAccess } from "@/data/settings-store";
import { planOf } from "@/data/setup";
import { useScopes, useSetup } from "@/data/setup-store";
import { CURRENT_PERSON_ID, type Department } from "@/data/work";
import { Area, useArtistData } from "../artists/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { useWorkspace } from "../workspace";

const KINDS = [{ id: "goods", label: "Goods" }, { id: "service", label: "Service" }];

export function PurchaseForm({ purchase, scope, money, onSaved, onClose }: { purchase?: Purchase; scope: string; money: boolean; onSaved?: (id: string) => void; onClose: () => void }) {
  const may = useAccess(useWorkspace().roleId);
  const scopes = useScopes().filter((x) => may("Purchases", x.id, "edit"));
  const { s: artists, cases } = useArtistData();
  const { episodes } = useSetup();
  const initial: PurchaseInput = purchase
    ? { scope: purchase.scope, title: purchase.title, kind: purchase.kind, department: purchase.department, ownerId: purchase.ownerId, approverId: purchase.approverId, site: purchase.site, needBy: purchase.needBy, budget: purchase.budget, link: purchase.link, codes: purchase.codes ?? {}, forBooking: purchase.forBooking ?? "", rider: purchase.rider, lines: purchase.lines }
    : { scope, title: "", kind: "goods", department: "Production", ownerId: CURRENT_PERSON_ID, approverId: "finance-lead", site: "", needBy: null, budget: null, link: "", forBooking: "", lines: [emptyLine([])] };
  return (
    <FormModal title={purchase ? `Edit ${purchase.code}` : "New purchase request"} saveLabel={purchase ? "Save" : "Open request"} initial={initial} onClose={onClose} onSave={(r) => {
      let id = purchase?.id ?? "";
      const failed = changePurchasing((s, act) => {
        const next = savePurchase(s, id || null, r, act);
        if (typeof next !== "string" && !id) id = next.purchases.at(-1)!.id;
        return next;
      });
      if (failed) return failed;
      onSaved?.(id);
    }}>
      {(r, set) => {
        const line = (id: string, change: Partial<Line>) => set({ lines: r.lines.map((l) => (l.id === id ? { ...l, ...change } : l)) });
        const episode = episodes.find((e) => e.id === r.scope);
        const costs = money && episode ? planOf(episode).costs.map((c) => ({ id: c.id, label: c.name || "Unnamed cost" })) : [];
        const sets = may("Bookings", r.scope, "read") ? artists.bookings.filter((b) => b.scope === r.scope && (!b.ended || b.id === r.forBooking)) : [];
        return (
          <>
            {purchase?.state === "approved" ? <p className="quiet">A new budget, delivery place, day, file or line needs a new approval. Quotes for the old lines cannot be ordered.</p> : null}
            <div className="record-fields two stacked">
              <TextField label="What is it for" value={r.title} onChange={(title) => set({ title })} />
              <SelectField label="Type" value={r.kind} options={KINDS} onChange={(kind) => set({ kind: kind as Purchase["kind"] })} />
              {purchase ? null : <SelectField label="Episode" value={r.scope} options={scopes} onChange={(v) => set({ scope: v, forBooking: "", rider: 0, codes: {} })} />}
              <SelectField label="Department" value={r.department} options={OPTIONS.department} onChange={(d) => set({ department: d as Department })} />
              <SelectField label="Buyer" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
              <SelectField label="Approver" value={r.approverId} options={OPTIONS.people} onChange={(approverId) => set({ approverId })} />
              {sets.length ? <SelectField label="For an artist" value={r.forBooking ?? ""} empty="No artist" options={sets.map((b) => ({ id: b.id, label: b.artist }))} onChange={(forBooking) => set({ forBooking, rider: riderOf(sets.find((b) => b.id === forBooking), cases) })} /> : null}
              <TextField label="Delivery place" value={r.site} onChange={(site) => set({ site })} />
              <DateField label="Needed by" value={r.needBy} onSave={(needBy) => set({ needBy })} />
              {money ? <NumberField label="Budget in EUR, before tax" min={0} value={r.budget} onChange={(budget) => set({ budget })} /> : null}
              <FileField label="Link to drawings or a brief" value={r.link} onChange={(link) => set({ link })} />
            </div>
            <section className="record-section" aria-label="Lines">
              <h2>Lines</h2>
              {r.lines.map((l, i) => (
                <fieldset key={l.id} className="cost">
                  <legend className="quiet">Line {i + 1}</legend>
                  <div className="entry-row">
                    <TextField label="Item or service" value={l.item} onChange={(item) => line(l.id, { item })} />
                    <NumberField label="Quantity" min={0} value={l.quantity || null} onChange={(q) => line(l.id, { quantity: q ?? 0 })} />
                    <TextField label="Unit" value={l.unit} onChange={(unit) => line(l.id, { unit })} />
                    {costs.length ? <SelectField label="Budget line" value={r.codes?.[l.id] ?? ""} empty="Not chosen" options={costs} onChange={(code) => set({ codes: { ...r.codes, [l.id]: code } })} /> : null}
                    {r.lines.length > 1 ? <button type="button" className="text-button" onClick={() => set({ lines: r.lines.filter((x) => x.id !== l.id) })}>Remove line {i + 1}</button> : null}
                  </div>
                  <Area label="Size, material, colour" value={l.spec} onChange={(spec) => line(l.id, { spec })} />
                  <Area label="Accepted when" value={l.criteria} onChange={(criteria) => line(l.id, { criteria })} />
                </fieldset>
              ))}
              <button type="button" className="button button-small" onClick={() => set({ lines: [...r.lines, emptyLine(r.lines)] })}>Add a line</button>
            </section>
          </>
        );
      }}
    </FormModal>
  );
}
