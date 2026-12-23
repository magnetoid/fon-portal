"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useCases } from "@/data/cases-store";
import { addVendorDocument, currentDocuments, emptyVendor, inviteOf, orderStatus, papersOf, purchaseStatus, saveVendor, VENDOR_CATEGORIES, type Purchasing, type Vendor } from "@/data/purchases";
import { changePurchasing, usePurchasing } from "@/data/purchases-store";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { caseHref } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { DocumentLink, OrderBadge, PapersBadge, PurchaseBadge, purchaseHref, PurchasesPage, supplierHref } from "./parts";

/** One record per company for every episode. Purchases show only where the role may read them. */
export function SuppliersScreen() {
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const router = useRouter();
  const today = useToday();
  const all = usePurchasing();
  const readable = (x: { scope: string }) => may("Purchases", x.scope, "read");
  const s: Purchasing = { ...all, purchases: all.purchases.filter(readable), orders: all.orders.filter(readable) };
  const canEdit = scopes.some((x) => may("Purchases", x.id, "edit"));
  const asked = useSearchParams().get("supplier");
  const vendor = s.vendors.find((v) => v.id === asked);
  const [editing, setEditing] = useState<Vendor | null>(null);
  return (
    <PurchasesPage title="Suppliers" note="One record per company, used in every episode." action={canEdit && !asked ? <button type="button" className="button button-primary" onClick={() => setEditing(emptyVendor())}>New supplier</button> : undefined}>
      {vendor ? <SupplierView s={s} v={vendor} today={today} canEdit={canEdit} onEdit={() => setEditing(vendor)} /> : asked ? <p className="empty">This supplier does not exist. <Link href="/suppliers">All suppliers</Link></p> : (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Suppliers">
          <table className="work-table entry">
            <thead><tr>{["Supplier", "Category", "Documents", "Open quotes", "Orders"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
            <tbody>{s.vendors.toSorted((a, b) => a.name.localeCompare(b.name)).map((v) => (
              <tr key={v.id}>
                <th scope="row"><Link href={supplierHref(v.id)}>{v.name}</Link><small>{v.city}</small></th><td>{v.category}</td><td><PapersBadge papers={papersOf(v, today)} /></td>
                <td>{s.purchases.filter((p) => inviteOf(p, v.id) && purchaseStatus(s, p) === "quotes").length}</td><td>{s.orders.filter((o) => o.vendorId === v.id && !o.cancelled).length}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {editing ? (
        <FormModal title={editing.id ? `Edit ${editing.name}` : "New supplier"} initial={editing} onClose={() => setEditing(null)} onSave={(r) => {
          let id = r.id;
          const failed = changePurchasing((x) => { const next = saveVendor(x, r); if (typeof next !== "string" && !id) id = next.vendors.at(-1)!.id; return next; });
          if (failed) return failed;
          if (!r.id) router.push(supplierHref(id));
        }}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                <TextField label="Company" value={r.name} onChange={(name) => set({ name })} />
                <SelectField label="Category" value={r.category} options={VENDOR_CATEGORIES} onChange={(category) => set({ category })} />
                <TextField label="Contact person" value={r.contact} onChange={(contact) => set({ contact })} />
                <TextField label="Email" type="email" value={r.email} onChange={(email) => set({ email })} />
                <TextField label="City" value={r.city} onChange={(city) => set({ city })} />
              </div>
              <p className="quiet stacked">Do not enter bank details here. They need the database and a login.</p>
            </>
          )}
        </FormModal>
      ) : null}
    </PurchasesPage>
  );
}

function SupplierView({ s, v, today, canEdit, onEdit }: { s: Purchasing; v: Vendor; today: string; canEdit: boolean; onEdit: () => void }) {
  const { roleId } = useWorkspace();
  const scopes = useScopes();
  const [adding, setAdding] = useState(false);
  const purchases = s.purchases.filter((p) => inviteOf(p, v.id));
  const cases = useCases(roleId).filter((c) => c.typeId === "vendor" && c.party.trim().toLowerCase() === v.name.toLowerCase());
  const now = currentDocuments(v);
  return (
    <div className="setup">
      <p className="record-path"><Link href="/suppliers">Suppliers</Link> / {v.category}</p>
      <section className="panel" aria-label={v.name}>
        <header><div><h2>{v.name}</h2><p>{[v.contact, v.city].filter(Boolean).join(" · ")}{v.email ? <> · <a href={`mailto:${v.email}`}>{v.email}</a></> : null}</p></div><PapersBadge papers={papersOf(v, today)} /></header>
        {canEdit ? <button type="button" className="button button-small" onClick={onEdit}>Edit supplier</button> : null}
      </section>
      <section className="panel" aria-label="Documents">
        <header><div><h2>Documents</h2><p>To renew a document, add it again under the same name.</p></div>{canEdit ? <button type="button" className="button button-small" onClick={() => setAdding(true)}>Add a document</button> : null}</header>
        {v.documents.length ? <ul className="rows">{v.documents.toReversed().map((d) => <li key={d.id}><div><DocumentLink d={d} /></div>{!now.includes(d) ? <span className="badge">Replaced</span> : d.until && today && d.until < today ? <span className="badge badge-blocked">Expired</span> : null}</li>)}</ul> : <p className="empty">No documents yet.</p>}
      </section>
      <section className="panel" aria-label="Purchases">
        <h2>Purchases</h2>
        {purchases.length ? <ul className="rows">{purchases.map((p) => { const o = s.orders.findLast((x) => x.purchaseId === p.id && x.vendorId === v.id); return <li key={p.id}><div><Link href={purchaseHref(p.id, o ? "orders" : "quotes")}><b>{p.title}</b></Link><small>{o?.code ?? p.code} · {scopeLabel(scopes, p.scope)}</small></div>{o ? <OrderBadge status={orderStatus(o)} /> : <PurchaseBadge status={purchaseStatus(s, p)} />}</li>; })}</ul> : <p className="empty">Not asked for a quote yet.</p>}
      </section>
      {cases.length ? <section className="panel" aria-label="Cases"><h2>Cases</h2><ul className="rows">{cases.map((c) => <li key={c.id}><div><Link href={caseHref(c.id)}><b>{c.code}</b></Link><small>{scopeLabel(scopes, c.scope)}</small></div></li>)}</ul></section> : null}
      {adding ? (
        <FormModal title="Add a document" initial={{ title: "", link: "", until: null as string | null }} onClose={() => setAdding(false)} onSave={(r) => changePurchasing((x) => addVendorDocument(x, v.id, r))}>
          {(r, set) => <div className="record-fields two"><TextField label="Name" placeholder="Liability insurance" value={r.title} onChange={(title) => set({ title })} /><TextField label="Link" type="url" value={r.link} onChange={(link) => set({ link })} /><DateField label="Valid until" value={r.until} onSave={(until) => set({ until })} /></div>}
        </FormModal>
      ) : null}
    </div>
  );
}
