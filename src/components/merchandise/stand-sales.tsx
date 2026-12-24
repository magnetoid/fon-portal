"use client";

import Link from "next/link";
import { useState } from "react";
import { money } from "@/data/artists";
import { downloadCsv, toCsv } from "@/data/csv";
import { importTill, lineKey, METHODS, openToReturn, placeName, priceOf, readTill, returnByHand, reportOf, saveMatch, sellByHand, stockAt, TILL_COLUMNS, variantName, variants, waiting, type Condition, type Match, type TillLine } from "@/data/merchandise";
import { changeMerchandise } from "@/data/merchandise-store";
import { cents } from "@/data/obligations";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { Amount, MoneyTable } from "../finance/parts";
import { FormModal } from "../settings/form-modal";
import { NumberField, SelectField, TextField } from "../work/fields";
import { itemOptions, MerchPage, useMerchData } from "./parts";

const SHOWN = 50;
const EXAMPLE = [TILL_COLUMNS, ["sale", "2001", "1", "", "TEE-BLK-M", "TILL-1", "2027-03-13T21:40", 2, 25, 0, 9.35, 0.7, "Card", "EUR", "", ""], ["return", "2002", "1", "2001/1", "TEE-BLK-M", "TILL-1", "2027-03-13T22:10", 1, 25, 0, 4.67, 0, "Card", "EUR", "damaged", "Print came off"]];
const NOW = { by: "", at: "" };

export function StandSalesScreen() {
  const d = useMerchData();
  const { s, scope, places } = d;
  const [doing, setDoing] = useState<"" | "sale" | "list" | TillLine>("");
  const [matching, setMatching] = useState<Match | null>(null);
  const close = () => setDoing("");
  const lines = s.till.filter((x) => x.scope === scope).toReversed();
  const items = itemOptions(s);
  const spots = places.map((p) => ({ id: p.id, label: p.name }));
  const open = waiting(s, scope);
  // One question for each unknown name, however many lines use it.
  const questions = [...new Map(open.flatMap((x) => [...(x.variantId ? [] : [["item", x.item]]), ...(x.placeId ? [] : [["place", x.place]])].map(([kind, code]) => [`${kind}|${x.provider}|${code}`, { provider: x.provider, kind: kind as Match["kind"], code, id: "", scope }] as const))).values()];
  const uses = (q: Match) => open.filter((x) => x.provider === q.provider && (q.kind === "item" ? !x.variantId && x.item === q.code : !x.placeId && x.place === q.code));
  const report = reportOf(s, d.f, scope).money;
  return (
    <MerchPage d={d} title="Sales & returns" note="Every till line moves stock once and shows in Finance once." action={d.canEdit ? <div className="inline-actions wrap"><button type="button" className="button button-primary" onClick={() => setDoing("sale")}>Record a sale</button><button type="button" className="button" onClick={() => setDoing("list")}>Add a till list</button></div> : undefined}>
      {questions.length ? (
        <section className="panel" aria-label="Lines to match">
          <h2>Lines to match</h2>
          <p>The money already counts. Stock moves when the portal knows the item and the place.</p>
          <ul className="rows">{questions.map((q) => <li key={q.kind + q.provider + q.code}><div><b>{q.kind === "item" ? "Item" : "Place"} “{q.code}”</b><small>{q.provider} · {uses(q).length} {uses(q).length === 1 ? "line" : "lines"}</small></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => setMatching(q)}>Match</button> : null}</li>)}</ul>
        </section>
      ) : null}
      {d.money ? (
        <section className="panel" aria-label="Takings">
          <h2>Takings</h2>
          <p>Payouts and handed-in cash are recorded in <Link href={`/sales?episode=${scope}`}>Finance</Link>.</p>
          {report.length ? <MoneyTable label="Takings by till" head={["Till", "Sold", "Discounts", "Refunds", "Tax", "Fees", "Net sales", "Paid out", "Open"]}>{report.map((m) => <tr key={m.provider + m.currency}><th scope="row">{m.provider}<small>{m.currency}</small></th>{[m.gross, m.discount, m.refunds, m.tax, m.fees, m.net, m.payout, m.open].map((n, i) => <td key={i}><Amount n={n} currency={m.currency} /></td>)}</tr>)}</MoneyTable> : <p className="quiet">None yet.</p>}
        </section>
      ) : null}
      <section className="panel" aria-label="Sales and returns">
        <h2>Lines</h2>
        {lines.length ? <ul className="rows">{lines.slice(0, SHOWN).map((x) => {
          const left = x.kind === "sale" ? openToReturn(s, x) : 0;
          return (
            <li key={x.provider + lineKey(x)}>
              <div><b>{x.kind === "return" ? "Returned" : "Sold"}: {x.quantity} × {x.variantId ? variantName(s, x.variantId) : `“${x.item}”`}{d.money ? `, ${money(cents(x.quantity * x.price - x.discount), x.currency)}` : ""}</b><small>{x.placeId ? placeName(s, x.placeId) : `Place “${x.place}”`} · {x.provider} {lineKey(x)} · {x.method} · <When at={x.when} />{x.kind === "return" ? ` · for ${x.of}, ${x.condition === "good" ? "fit to sell" : "damaged"}${x.reason ? `: ${x.reason}` : ""}` : ""}</small></div>
              {d.canEdit && left && x.variantId ? <button type="button" className="text-button" onClick={() => setDoing(x)}>Return</button> : null}
            </li>
          );
        })}</ul> : <p className="empty">No sales yet.</p>}
        {lines.length > SHOWN ? <p className="quiet">The last {SHOWN} of {lines.length}.</p> : null}
      </section>

      {doing === "sale" ? (
        <FormModal title="Record a sale" saveLabel="Record" initial={{ placeId: places.find((p) => p.kind === "stand")?.id ?? spots[0]?.id ?? "", variantId: "", quantity: 1 as number | null, discount: null as number | null, method: "Card" }} onClose={close} onSave={(r) => changeMerchandise((x, act) => sellByHand(x, scope, r, act))}>
          {(r, set) => {
            const v = variants(s).find((x) => x.id === r.variantId);
            const price = v ? priceOf(s, scope, v.product.id) : undefined;
            return (
              <>
                <p>Only for sales that are not in a till list. A list brings its own lines.</p>
                <div className="record-fields two">
                  <SelectField label="Place" value={r.placeId} options={spots} onChange={(placeId) => set({ placeId })} />
                  <SelectField label="Item" value={r.variantId} empty="Choose" options={items} onChange={(variantId) => set({ variantId })} />
                  <NumberField label="How many" min={1} value={r.quantity} onChange={(quantity) => set({ quantity })} />
                  <NumberField label="Discount, in total" min={0} step="0.01" value={r.discount} onChange={(discount) => set({ discount })} />
                  <SelectField label="Paid with" value={r.method} options={METHODS} onChange={(method) => set({ method })} />
                </div>
                {v && r.placeId ? <p role="status">{stockAt(s, r.placeId, v.id, d.today).good} here. {price ? <>To pay: <b>{money(cents((r.quantity ?? 0) * price.price - (r.discount ?? 0)), price.currency)}</b></> : "No price for this episode yet."}</p> : null}
              </>
            );
          }}
        </FormModal>
      ) : null}
      {typeof doing === "object" ? (
        <FormModal title="Record a return" saveLabel="Record" initial={{ quantity: 1 as number | null, refund: cents(doing.price - doing.discount / doing.quantity) as number | null, reason: "", condition: "good" as Condition, placeId: doing.placeId }} onClose={close} onSave={(r) => changeMerchandise((x, act) => returnByHand(x, doing, r, act))}>
          {(r, set) => (
            <>
              <p>{variantName(s, doing.variantId)} from sale {lineKey(doing)}. {openToReturn(s, doing)} can still be returned.</p>
              <div className="record-fields two">
                <NumberField label="How many" min={1} value={r.quantity} onChange={(quantity) => set({ quantity, refund: cents((quantity ?? 0) * (doing.price - doing.discount / doing.quantity)) })} />
                <NumberField label={`Refund in ${doing.currency}`} min={0} step="0.01" value={r.refund} onChange={(refund) => set({ refund })} />
                <SelectField label="Condition" value={r.condition} options={[{ id: "good", label: "Fit to sell again" }, { id: "damaged", label: "Damaged" }]} onChange={(condition) => set({ condition: condition as Condition })} />
                <SelectField label="Returned at" value={r.placeId} options={spots} onChange={(placeId) => set({ placeId })} />
              </div>
              <Area label="Why" value={r.reason} onChange={(reason) => set({ reason })} />
            </>
          )}
        </FormModal>
      ) : null}
      {doing === "list" ? (
        <FormModal title="Add a till list" saveLabel="Add" initial={{ provider: s.matches.find((m) => m.scope === scope)?.provider ?? "", text: "" }} onClose={close} onSave={(r) => changeMerchandise((x, act) => importTill(x, scope, r.provider, r.text, act))}>
          {(r, set) => {
            const read = r.text.trim() && r.provider.trim() ? readTill(s, scope, r.provider, r.text, NOW) : null;
            const unknown = read?.fresh.filter((x) => !x.variantId || !x.placeId).length;
            return (
              <>
                <p>Paste the rows of a spreadsheet, or choose a CSV file. An offline till may send the same list again: known lines are skipped. <button type="button" className="text-button" onClick={() => downloadCsv("till list example", toCsv(EXAMPLE))}>Download an example</button></p>
                <div className="record-fields two">
                  <TextField label="Name of the till" value={r.provider} onChange={(provider) => set({ provider })} />
                  <label className="field"><span>File</span><input type="file" accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files?.[0]; if (file) set({ text: await file.text() }); }} /></label>
                </div>
                <Area label="Rows, with the names of the columns first" rows={7} value={r.text} onChange={(text) => set({ text })} />
                {read?.errors.length ? <ul className="warnings" role="status">{read.errors.slice(0, 6).map((x) => <li key={x}>{x}</li>)}{read.errors.length > 6 ? <li>And {read.errors.length - 6} more.</li> : null}</ul> : read ? <p role="status">{read.fresh.length} new, {read.known} already here{unknown ? `, ${unknown} to match afterwards` : ""}.</p> : null}
              </>
            );
          }}
        </FormModal>
      ) : null}
      {matching ? (
        <FormModal title={`What is “${matching.code}”?`} saveLabel="Match" initial={{ id: "" }} onClose={() => setMatching(null)} onSave={(r) => changeMerchandise((x, act) => saveMatch(x, { ...matching, id: r.id }, act))}>
          {(r, set) => <><p>The portal remembers the answer for later lists from {matching.provider}.</p><div className="record-fields two"><SelectField label={matching.kind === "item" ? "Item" : "Place"} value={r.id} empty="Choose" options={matching.kind === "item" ? items : spots} onChange={(id) => set({ id })} /></div></>}
        </FormModal>
      ) : null}
    </MerchPage>
  );
}
