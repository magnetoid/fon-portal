"use client";

import { useState } from "react";
import { cancelTransfer, levelOf, openIn, openOf, placeName, planTransfer, receiveTransfer, restock, sendTransfer, setLevels, settleMissing, stockAt, variantName, type Transfer } from "@/data/merchandise";
import { changeMerchandise } from "@/data/merchandise-store";
import { personName } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { MoneyTable } from "../finance/parts";
import { Badge } from "../production/parts";
import { Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { itemOptions, MerchPage, toLines, useMerchData, type Amounts, type MerchData } from "./parts";

export function TransfersScreen() {
  const d = useMerchData();
  const { s, scope, today, places } = d;
  const [adding, setAdding] = useState<{ from: string; to: string; amounts: Amounts } | null>(null);
  const [levels, setStand] = useState("");
  const low = restock(s, scope, today);
  const stands = places.filter((p) => p.kind === "stand");
  const list = s.transfers.filter((t) => t.scope === scope).toReversed();
  const spots = places.map((p) => ({ id: p.id, label: p.name }));
  const free = (from: string) => itemOptions(s).map((i) => ({ ...i, free: stockAt(s, from, i.id, today).free })).filter((i) => i.free > 0);
  return (
    <MerchPage d={d} title="Transfers" note="Goods leave one place when they are sent, and arrive only when somebody counts them." action={d.canEdit && places.length > 1 ? <button type="button" className="button button-primary" onClick={() => setAdding({ from: spots[0].id, to: "", amounts: {} })}>Plan a transfer</button> : undefined}>
      {stands.length ? (
        <section className="panel" aria-label="To bring to the stands">
          <h2>To bring to the stands</h2>
          <p>Items below the number a stand should have. Goods already planned or on the way count.</p>
          {low.length ? <MoneyTable label="Items to bring" head={["Stand", "Item", "Should have", "Free now", "Coming", "To bring", "Take it from", ...(d.canEdit ? [""] : [])]}>
            {low.map((x) => {
              const source = x.from[0];
              return <tr key={x.placeId + x.variantId}><th scope="row">{placeName(s, x.placeId)}</th><td>{variantName(s, x.variantId)}</td><td>{x.level}</td><td>{x.free}</td><td>{x.coming}</td><td><b>{x.need}</b></td><td>{x.from.length ? x.from.map((y) => `${placeName(s, y.placeId)}, ${y.free} free`).join("; ") : "None free anywhere"}</td>
                {d.canEdit ? <td>{source ? <button type="button" className="button button-small" aria-label={`Plan ${variantName(s, x.variantId)} for ${placeName(s, x.placeId)}`} onClick={() => setAdding({ from: source.placeId, to: x.placeId, amounts: Object.fromEntries(low.filter((y) => y.placeId === x.placeId).flatMap((y) => { const have = y.from.find((z) => z.placeId === source.placeId); return have ? [[y.variantId, Math.min(y.need, have.free)]] : []; })) })}>Plan</button> : null}</td> : null}</tr>;
            })}
          </MoneyTable> : <p className="empty">{s.levels?.some((l) => stands.some((p) => p.id === l.placeId)) ? "Every stand has what it should." : "Nobody said yet how many items a stand should have."}</p>}
          {d.canEdit ? <div className="inline-actions wrap">{stands.map((p) => <button key={p.id} type="button" className="text-button" onClick={() => setStand(p.id)}>Set numbers for {p.name}</button>)}</div> : null}
        </section>
      ) : null}
      {levels ? (
        <FormModal title={`What ${placeName(s, levels)} should have`} initial={{ amounts: Object.fromEntries(itemOptions(s).map((i) => [i.id, levelOf(s, levels, i.id) || null])) as Amounts }} onClose={() => setStand("")} onSave={(r) => changeMerchandise((x) => setLevels(x, levels, r.amounts))}>
          {(r, set) => <><p>Leave an item empty when this stand does not sell it.</p><div className="record-fields two">{itemOptions(s).map((i) => <NumberField key={i.id} label={i.label} min={0} value={r.amounts[i.id] ?? null} onChange={(n) => set({ amounts: { ...r.amounts, [i.id]: n } })} />)}</div></>}
        </FormModal>
      ) : null}
      {list.length ? list.map((t) => <TransferPanel key={t.id} d={d} t={t} />) : <p className="empty">No transfers yet.</p>}
      {adding ? (
        <FormModal title="Plan a transfer" saveLabel="Plan" initial={{ ...adding, ownerId: "production-lead", note: "" }} onClose={() => setAdding(null)} onSave={(r) => changeMerchandise((x, act) => planTransfer(x, { from: r.from, to: r.to, ownerId: r.ownerId, note: r.note, lines: toLines(r.amounts) }, scope, today, act))}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                <SelectField label="From" value={r.from} options={spots} onChange={(from) => set({ from, amounts: {} })} />
                <SelectField label="To" value={r.to} empty="Choose" options={spots.filter((p) => p.id !== r.from)} onChange={(to) => set({ to })} />
                <SelectField label="Who is responsible" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
                <TextField label="Note" value={r.note} onChange={(note) => set({ note })} />
                {free(r.from).map((i) => <NumberField key={i.id} label={`${i.label}, ${i.free} free`} min={0} max={i.free} value={r.amounts[i.id] ?? null} onChange={(n) => set({ amounts: { ...r.amounts, [i.id]: n } })} />)}
              </div>
              {free(r.from).length ? <p>The goods are kept from now on, until you send or cancel the transfer.</p> : <p>Nothing is free at this place.</p>}
            </>
          )}
        </FormModal>
      ) : null}
    </MerchPage>
  );
}

function TransferPanel({ d, t }: { d: MerchData; t: Transfer }) {
  const { s } = d;
  const [problem, setProblem] = useState("");
  const [doing, setDoing] = useState<"" | "receive" | "missing">("");
  const open = openOf(s, t);
  const left = t.lines.filter((l) => t.state === "sent" && openIn(s, t, l.variantId));
  const got = (id: string, kind: "good" | "damaged") => t.receipts.flatMap((r) => r.lines).filter((l) => l.variantId === id).reduce((n, l) => n + l[kind], 0);
  const [text, colour] = t.state === "planned" ? ["Planned", ""] : t.state === "cancelled" ? ["Cancelled", ""] : !open ? ["Done", "done"] : t.receipts.length ? [`${open} missing`, "blocked"] : ["On the way", "in-progress"];
  const close = () => setDoing("");
  return (
    <section className="panel" aria-label={t.code}>
      <header><div><h2>{placeName(s, t.from)} to {placeName(s, t.to)}</h2><p>{t.code} · {personName(t.ownerId)}, <When at={t.at} />{t.note ? ` · ${t.note}` : ""}</p></div><Badge colour={colour}>{text}</Badge></header>
      <MoneyTable label={`Goods of ${t.code}`} head={["Item", t.state === "sent" ? "Sent" : "Planned", "Arrived", "Arrived damaged", "Still open"]}>
        {t.lines.map((l) => <tr key={l.variantId}><th scope="row">{variantName(s, l.variantId)}</th><td>{l.quantity}</td><td>{got(l.variantId, "good")}</td><td>{got(l.variantId, "damaged")}</td><td>{t.state === "sent" ? openIn(s, t, l.variantId) : 0}</td></tr>)}
      </MoneyTable>
      {t.receipts.length ? <p className="quiet">{t.receipts.map((r) => `Delivery note ${r.note}, counted by ${personName(r.by)}`).join(". ")}.</p> : null}
      {s.movements.filter((m) => m.ref === t.code && m.reason).map((m) => <p key={m.id} className="quiet">{m.quantity} {m.kind === "lost" ? "written off" : "came back"}: {m.reason}</p>)}
      {d.canEdit && (t.state === "planned" || open) ? (
        <div className="inline-actions wrap">
          {t.state === "planned" ? <><button type="button" className="button button-small button-primary" onClick={() => setProblem(changeMerchandise((x, act) => sendTransfer(x, t.id, act)))}>Send</button><button type="button" className="text-button" onClick={() => setProblem(changeMerchandise((x) => cancelTransfer(x, t.id)))}>Cancel</button></> : (
            <><button type="button" className="button button-small button-primary" onClick={() => setDoing("receive")}>Count what arrived</button><button type="button" className="text-button" onClick={() => setDoing("missing")}>Explain what is missing</button></>
          )}
        </div>
      ) : null}
      <Problem text={problem} />
      {doing === "receive" ? (
        <FormModal title={`Receive ${t.code}`} saveLabel="Receive" initial={{ note: "", lines: left.map((l) => ({ variantId: l.variantId, good: null as number | null, damaged: null as number | null })) }} onClose={close} onSave={(r) => changeMerchandise((x, act) => receiveTransfer(x, t.id, { note: r.note, lines: r.lines.map((l) => ({ variantId: l.variantId, good: l.good ?? 0, damaged: l.damaged ?? 0 })) }, act))}>
          {(r, set) => (
            <>
              <p>Enter what you really counted. The rest stays open.</p>
              <div className="record-fields two"><TextField label="Delivery note number" value={r.note} onChange={(note) => set({ note })} /></div>
              {r.lines.map((l, i) => { const change = (c: Partial<typeof l>) => set({ lines: r.lines.map((y, n) => (n === i ? { ...y, ...c } : y)) }); const name = variantName(s, l.variantId); return <div key={l.variantId} className="entry-row" role="group" aria-label={name}><NumberField label={`${name}, ${openIn(s, t, l.variantId)} on the way`} min={0} value={l.good} onChange={(good) => change({ good })} /><NumberField label="Damaged" min={0} value={l.damaged} onChange={(n) => change({ damaged: n })} /></div>; })}
            </>
          )}
        </FormModal>
      ) : null}
      {doing === "missing" ? (
        <FormModal title={`Missing in ${t.code}`} initial={{ variantId: left[0].variantId, kind: "returned-transfer", quantity: openIn(s, t, left[0].variantId) as number | null, reason: "" }} onClose={close} onSave={(r) => (r.kind === "lost" && !d.canApprove ? "Your role cannot write goods off." : changeMerchandise((x, act) => settleMissing(x, t.id, r.variantId, r.kind as "lost", r.quantity, r.reason, act)))}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                <SelectField label="Item" value={r.variantId} options={left.map((l) => ({ id: l.variantId, label: variantName(s, l.variantId) }))} onChange={(variantId) => set({ variantId, quantity: openIn(s, t, variantId) })} />
                <NumberField label="How many" min={0} value={r.quantity} onChange={(quantity) => set({ quantity })} />
                <SelectField label="What happened" value={r.kind} options={[{ id: "returned-transfer", label: `They are back at ${placeName(s, t.from)}` }, ...(d.canApprove ? [{ id: "lost", label: "They are lost" }] : [])]} onChange={(kind) => set({ kind })} />
              </div>
              <Area label="Explanation" value={r.reason} onChange={(reason) => set({ reason })} />
            </>
          )}
        </FormModal>
      ) : null}
    </section>
  );
}
