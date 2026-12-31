"use client";

import Link from "next/link";
import { useState } from "react";
import { money } from "@/data/artists";
import { downloadCsv } from "@/data/csv";
import { addHold, bookDelivery, canReverse, changeCondition, deliveries, holdsOf, KINDS, placeName, receiveGoods, releaseHold, reversed, reverseMovement, savePlace, stockAt, stockCsv, variantName, variants, type Delivery, type Movement, type Place } from "@/data/merchandise";
import { changeMerchandise } from "@/data/merchandise-store";
import { cents } from "@/data/obligations";
import { usePurchasing } from "@/data/purchases-store";
import { CURRENT_PERSON_ID, personName } from "@/data/work";
import { ownerOr } from "@/data/me";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { MoneyTable } from "../finance/parts";
import { dateText } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { WaitsHere } from "../shared/waits-here";
import { DateField, NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { useMerchSteps } from "./my-steps";
import { itemOptions, MerchPage, toLines, useMerchData, type Amounts, type MerchData } from "./parts";

const SHOWN = 40;
type Doing = "" | "receive" | "hold" | "condition" | Place | Delivery;
const CONDITIONS = [{ id: "damage", label: "Good goods got damaged" }, { id: "repair", label: "Damaged goods are fit to sell" }, { id: "write-off", label: "Write damaged goods off" }];

export function StockScreen() {
  const d = useMerchData();
  const { s, scope, today, places } = d;
  const [doing, setDoing] = useState<Doing>("");
  const [reversing, setReversing] = useState<Movement | null>(null);
  const close = () => setDoing("");
  const waiting = deliveries(s, usePurchasing()).filter((x) => x.scope === scope);
  const { roleId } = useWorkspace();
  const steps = useMerchSteps(roleId, scope, "");
  const mine = useMerchSteps(roleId, scope, CURRENT_PERSON_ID).length;
  const items = itemOptions(s);
  const spots = places.map((p) => ({ id: p.id, label: p.name }));
  const history = s.movements.filter((m) => m.scope === scope).toReversed();
  const holds = holdsOf(s, scope, today);
  return (
    <MerchPage d={d} title="Stock" note="What is where. Every number is the sum of recorded movements."
      action={d.canEdit ? <div className="inline-actions wrap"><button type="button" className="button button-primary" onClick={() => setDoing("receive")}>Receive goods</button><button type="button" className="button" onClick={() => setDoing("condition")}>Damaged goods</button><button type="button" className="button" onClick={() => setDoing("hold")}>Keep goods</button></div> : undefined}>
      <WaitsHere steps={steps} mine={mine} />
      {waiting.length ? (
        <section className="panel" aria-label="Delivered orders">
          <h2>Delivered orders to put in stock</h2>
          <ul className="rows">{waiting.map((x) => <li key={x.key}><div><b>{x.quantity} × {x.item}</b><small>Order {x.order}, delivery note {x.note}</small></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => setDoing(x)}>Put in stock</button> : null}</li>)}</ul>
        </section>
      ) : null}
      {places.map((p) => <PlacePanel key={p.id} d={d} p={p} onEdit={d.canEdit ? () => setDoing(p) : undefined} />)}
      {places.length ? null : <p className="empty">No places yet. Add a storage or a stand first.</p>}
      <div className="inline-actions wrap">
        {d.canEdit ? <button type="button" className="button button-small" onClick={() => setDoing({ id: "", name: "", kind: "stand", scope, ownerId: ownerOr("commercial-lead") })}>Add a place</button> : null}
        {places.length ? <button type="button" className="text-button" onClick={() => downloadCsv(`${d.episode!.name} stock`, stockCsv(s, scope, today))}>Download as a spreadsheet (CSV)</button> : null}
      </div>
      {holds.length ? (
        <section className="panel" aria-label="Kept goods">
          <h2>Kept goods</h2>
          <ul className="rows">{holds.map((h) => <li key={h.id}><div><b>{h.quantity} × {variantName(s, h.variantId)}</b><small>{placeName(s, h.placeId)} · {h.purpose} · until {dateText(h.until)}</small></div>{d.canEdit ? <button type="button" className="text-button" onClick={() => changeMerchandise((x) => releaseHold(x, h.id))}>Release</button> : null}</li>)}</ul>
        </section>
      ) : null}
      <section className="panel" aria-label="Movements">
        <h2>Movements</h2>
        <p>Nothing is deleted. A mistake is corrected with an opposite movement.</p>
        {history.length ? <ul className="rows">{history.slice(0, SHOWN).map((m) => (
          <li key={m.id}>
            <div><b>{KINDS[m.kind]}: {m.quantity} × {variantName(s, m.variantId)}</b><small>{[m.from && `from ${placeName(s, m.from.placeId)}`, m.to && `to ${placeName(s, m.to.placeId)}${m.to.condition === "damaged" ? " (damaged)" : ""}`].filter(Boolean).join(" ")} · {m.ref || "No document"}{m.reason ? ` · ${m.reason}` : ""} · {personName(m.by)}, <When at={m.when} /></small></div>
            {reversed(s, m) ? <span className="quiet">Reversed</span> : d.canEdit && canReverse(s, m) ? <button type="button" className="text-button" onClick={() => setReversing(m)}>Reverse</button> : null}
          </li>
        ))}</ul> : <p className="empty">No movements yet.</p>}
        {history.length > SHOWN ? <p className="quiet">The last {SHOWN} of {history.length}.</p> : null}
      </section>

      {doing === "receive" || (typeof doing === "object" && "key" in doing) ? <ReceiveForm d={d} delivery={typeof doing === "object" ? (doing as Delivery) : null} onClose={close} /> : null}
      {doing === "condition" ? (
        <FormModal title="Damaged goods" initial={{ kind: "damage", placeId: spots[0]?.id ?? "", variantId: "", quantity: null as number | null, reason: "" }} onClose={close} onSave={(r) => (r.kind === "write-off" && !d.canApprove ? "Your role cannot write goods off." : changeMerchandise((x, act) => changeCondition(x, scope, r.kind as "damage", r.placeId, r.variantId, r.quantity, r.reason, act)))}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                <SelectField label="What happened" value={r.kind} options={d.canApprove ? CONDITIONS : CONDITIONS.slice(0, 2)} onChange={(kind) => set({ kind })} />
                <SelectField label="Place" value={r.placeId} options={spots} onChange={(placeId) => set({ placeId })} />
                <SelectField label="Item" value={r.variantId} empty="Choose" options={items} onChange={(variantId) => set({ variantId })} />
                <NumberField label="How many" min={0} value={r.quantity} onChange={(quantity) => set({ quantity })} />
              </div>
              <Area label="Why" value={r.reason} onChange={(reason) => set({ reason })} />
            </>
          )}
        </FormModal>
      ) : null}
      {doing === "hold" ? (
        <FormModal title="Keep goods" initial={{ placeId: spots[0]?.id ?? "", variantId: "", quantity: null as number | null, purpose: "", until: null as string | null }} onClose={close} onSave={(r) => changeMerchandise((x) => addHold(x, { ...r, scope }, today))}>
          {(r, set) => (
            <>
              <p>Kept goods stay where they are, but nobody else can plan with them. They are free again after the last day.</p>
              <div className="record-fields two">
                <SelectField label="Place" value={r.placeId} options={spots} onChange={(placeId) => set({ placeId })} />
                <SelectField label="Item" value={r.variantId} empty="Choose" options={items} onChange={(variantId) => set({ variantId })} />
                <NumberField label="How many" min={0} value={r.quantity} onChange={(quantity) => set({ quantity })} />
                <DateField label="Last day" value={r.until} onSave={(until) => set({ until })} />
                <TextField label="For whom or what" value={r.purpose} onChange={(purpose) => set({ purpose })} />
              </div>
            </>
          )}
        </FormModal>
      ) : null}
      {typeof doing === "object" && "kind" in doing ? (
        <FormModal title={doing.id ? `Edit ${doing.name}` : "Add a place"} initial={doing} onClose={close} onSave={(r) => changeMerchandise((x) => savePlace(x, { ...r, scope }))}>
          {(r, set) => (
            <div className="record-fields two">
              <TextField label="Name" value={r.name} onChange={(name) => set({ name })} />
              <SelectField label="Kind" value={r.kind} options={[{ id: "stand", label: "Stand at this event" }, { id: "warehouse", label: "Storage, for every episode" }, { id: "online", label: "Online orders, for every episode" }]} onChange={(kind) => set({ kind: kind as Place["kind"] })} />
              <SelectField label="Who looks after it" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
            </div>
          )}
        </FormModal>
      ) : null}
      {reversing ? <FormModal title="Reverse this movement" saveLabel="Reverse" initial={{ reason: "" }} onClose={() => setReversing(null)} onSave={(r) => changeMerchandise((x, act) => reverseMovement(x, reversing.id, r.reason, act))}>{(r, set) => <><p>{KINDS[reversing.kind]}: {reversing.quantity} × {variantName(s, reversing.variantId)}. Both movements stay in the list.</p><Area label="What was wrong" value={r.reason} onChange={(reason) => set({ reason })} /></>}</FormModal> : null}
    </MerchPage>
  );
}

const PLACE = { warehouse: "Storage for every episode", online: "Online orders", stand: "Stand" };
function PlacePanel({ d, p, onEdit }: { d: MerchData; p: Place; onEdit?: () => void }) {
  const { s, today } = d;
  const rows = variants(s).map((v) => ({ v, x: stockAt(s, p.id, v.id, today) })).filter(({ x }) => x.good || x.held || x.coming || x.damaged);
  const costs = rows.filter(({ v }) => v.product.cost !== null);
  const value = [...new Set(costs.map(({ v }) => v.product.currency))].map((c) => money(cents(costs.filter(({ v }) => v.product.currency === c).reduce((n, { v, x }) => n + Math.max(0, x.good) * v.product.cost!, 0)), c));
  return (
    <section className="panel" aria-label={p.name}>
      <header><div><h2>{p.name}</h2><p>{PLACE[p.kind]} · {personName(p.ownerId)}{d.money && value.length ? ` · ${value.join(" + ")} at cost` : ""}</p></div>{onEdit ? <button type="button" className="text-button" onClick={onEdit}>Edit</button> : null}</header>
      {rows.length ? (
        <MoneyTable label={`Stock at ${p.name}`} head={["Item", "Good", "Kept", "Free", "On the way here", "Damaged"]}>
          {rows.map(({ v, x }) => <tr key={v.id}><th scope="row">{variantName(s, v.id)}<small>{v.sku}</small></th><td>{x.good < 0 ? <span className="loss">{x.good}</span> : x.good}</td><td>{x.held}</td><td><b>{x.free}</b></td><td>{x.coming}</td><td>{x.damaged}</td></tr>)}
        </MoneyTable>
      ) : <p className="quiet">Nothing here.</p>}
      {rows.some(({ x }) => x.good < 0) ? <p className="returned">More was sold here than was recorded as delivered. Check the <Link href={`/transfers?episode=${d.scope}`}>transfers</Link> or count the place.</p> : null}
    </section>
  );
}

function ReceiveForm({ d, delivery, onClose }: { d: MerchData; delivery: Delivery | null; onClose: () => void }) {
  const purchasing = usePurchasing();
  const items = itemOptions(d.s);
  return (
    <FormModal title={delivery ? "Put a delivery in stock" : "Receive goods"} saveLabel="Put in stock" initial={{ placeId: d.places[0]?.id ?? "", ref: "", amounts: {} as Amounts }} onClose={onClose}
      onSave={(r) => changeMerchandise((x, act) => (delivery ? bookDelivery(x, purchasing, delivery.key, r.placeId, toLines(r.amounts), act) : receiveGoods(x, d.scope, r.placeId, toLines(r.amounts), r.ref, act)))}>
      {(r, set) => (
        <>
          <p>{delivery ? `Divide the ${delivery.quantity} accepted × ${delivery.item} over sizes and colours.` : <>For goods without an order in the portal. Orders are received in <Link href="/purchases">Purchases</Link>.</>}</p>
          <div className="record-fields two">
            <SelectField label="Place" value={r.placeId} options={d.places.map((p) => ({ id: p.id, label: p.name }))} onChange={(placeId) => set({ placeId })} />
            {delivery ? null : <TextField label="Delivery note number" value={r.ref} onChange={(ref) => set({ ref })} />}
            {items.map((i) => <NumberField key={i.id} label={i.label} min={0} value={r.amounts[i.id] ?? null} onChange={(n) => set({ amounts: { ...r.amounts, [i.id]: n } })} />)}
          </div>
          {items.length ? null : <p>There are no active products yet. Add them in <Link href="/products">Products</Link>.</p>}
        </>
      )}
    </FormModal>
  );
}
