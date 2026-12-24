"use client";

import { useState } from "react";
import { money } from "@/data/artists";
import { emptyProduct, priceOf, saveProduct, setPrice, stockEverywhere, type Product } from "@/data/merchandise";
import { changeMerchandise } from "@/data/merchandise-store";
import { CURRENCIES } from "@/data/plan";
import { FileLink } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { NumberField, SelectField, TextField } from "../work/fields";
import { MerchPage, useMerchData } from "./parts";

const STATUS: Record<Product["status"], [string, string]> = { draft: ["Draft", ""], active: ["Active", "done"], archived: ["Archived", ""] };
const CURRENCY = CURRENCIES.map((c) => ({ id: c, label: c }));

export function ProductsScreen() {
  const d = useMerchData();
  const { s, scope } = d;
  const [editing, setEditing] = useState<Product | null>(null);
  const [pricing, setPricing] = useState<Product | null>(null);
  const now = pricing ? priceOf(s, scope, pricing.id) : undefined;
  return (
    <MerchPage d={d} title="Products" note="Products are shared by every episode. Each episode has its own price." action={d.canEdit ? <button type="button" className="button button-primary" onClick={() => setEditing(emptyProduct())}>Add a product</button> : undefined}>
      {s.products.length ? s.products.toSorted((a, b) => Number(a.status === "archived") - Number(b.status === "archived")).map((p) => {
        const price = priceOf(s, scope, p.id);
        return (
          <section key={p.id} className="panel" aria-label={p.name}>
            <header>
              <div><h2>{p.name}</h2><p>{price ? `${money(price.price, price.currency)} with ${price.taxRate}% tax in ${d.episode!.name}` : `No price in ${d.episode!.name}`}{d.money && p.cost !== null ? ` · costs ${money(p.cost, p.currency)}` : ""}</p></div>
              <span className={`badge badge-${STATUS[p.status][1]}`}>{STATUS[p.status][0]}</span>
            </header>
            {p.variants.length ? <ul className="rows">{p.variants.map((v) => <li key={v.id}><div><b>{[v.colour, v.size].filter(Boolean).join(", ") || p.name}</b><small>{v.sku}{v.barcode ? ` · barcode ${v.barcode}` : ""}</small></div><span>{stockEverywhere(s, v.id)} in stock</span></li>)}</ul> : <p className="quiet">No sizes or colours yet.</p>}
            <div className="inline-actions wrap">{d.canEdit ? <><button type="button" className="button button-small" onClick={() => setPricing(p)}>{price ? "Change the price" : "Set the price"}</button><button type="button" className="text-button" onClick={() => setEditing(p)}>Edit</button></> : null}<FileLink link={p.artwork}>Open the artwork</FileLink></div>
          </section>
        );
      }) : <p className="empty">No products yet.</p>}
      {editing ? (
        <FormModal title={editing.id ? `Edit ${editing.name}` : "Add a product"} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeMerchandise((x) => saveProduct(x, r))}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                <TextField label="Name" value={r.name} onChange={(name) => set({ name })} />
                <SelectField label="Status" value={r.status} options={Object.entries(STATUS).map(([id, [label]]) => ({ id, label }))} onChange={(status) => set({ status: status as Product["status"] })} />
                {d.money ? <><NumberField label="Cost of one" min={0} step="0.01" value={r.cost} onChange={(cost) => set({ cost })} /><SelectField label="Currency of the cost" value={r.currency} options={CURRENCY} onChange={(currency) => set({ currency })} /></> : null}
                <TextField label="Unit" value={r.unit} onChange={(unit) => set({ unit })} />
                <TextField label="Link to the artwork" placeholder="https://" value={r.artwork} onChange={(artwork) => set({ artwork })} />
              </div>
              <h3>Sizes and colours</h3>
              {r.variants.map((v, i) => {
                const change = (c: Partial<typeof v>) => set({ variants: r.variants.map((x, n) => (n === i ? { ...x, ...c } : x)) });
                return <div key={v.id || `new${i}`} className="entry-row" role="group" aria-label={`Line ${i + 1}`}><TextField label="Size" value={v.size} onChange={(size) => change({ size })} /><TextField label="Colour" value={v.colour} onChange={(colour) => change({ colour })} /><TextField label="Code (SKU)" value={v.sku} onChange={(sku) => change({ sku })} /><TextField label="Barcode" value={v.barcode} onChange={(barcode) => change({ barcode })} /><button type="button" className="text-button" onClick={() => set({ variants: r.variants.filter((_, n) => n !== i) })}>Remove</button></div>;
              })}
              <p><button type="button" className="text-button" onClick={() => set({ variants: [...r.variants, { id: "", sku: "", size: "", colour: r.variants.at(-1)?.colour ?? "", barcode: "" }] })}>Add a size or colour</button></p>
            </>
          )}
        </FormModal>
      ) : null}
      {pricing ? (
        <FormModal title={`Price of ${pricing.name}`} initial={{ price: (now?.price ?? null) as number | null, currency: now?.currency ?? "EUR", taxRate: (now?.taxRate ?? null) as number | null }} onClose={() => setPricing(null)} onSave={(r) => changeMerchandise((x, act) => setPrice(x, { ...r, scope, productId: pricing.id }, act))}>
          {(r, set) => (
            <>
              <p>For {d.episode!.name}. Earlier sales keep the price they were made at.</p>
              <div className="record-fields two"><NumberField label="Price, tax included" min={0} step="0.01" value={r.price} onChange={(price) => set({ price })} /><SelectField label="Currency" value={r.currency} options={CURRENCY} onChange={(currency) => set({ currency })} /><NumberField label="Tax in %" min={0} max={100} value={r.taxRate} onChange={(taxRate) => set({ taxRate })} /></div>
            </>
          )}
        </FormModal>
      ) : null}
    </MerchPage>
  );
}
