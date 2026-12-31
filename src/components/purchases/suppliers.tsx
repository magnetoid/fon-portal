"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useCases } from "@/data/cases-store";
import { addVendorDocument, currentDocuments, decideVendor, emptyVendor, inviteOf, orderStatus, papersOf, purchaseStatus, reviewDocument, saveVendor, STANDING, standingOf, toReview, VENDOR_CATEGORIES, type Purchasing, type Vendor, type VendorDocument } from "@/data/purchases";
import { changePurchasing, usePurchasing } from "@/data/purchases-store";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { personName, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { Area } from "../artists/parts";
import { caseHref, When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { useWorkspace } from "../workspace";
import { DocumentLink, OrderBadge, PapersBadge, Problem, PurchaseBadge, purchaseHref, PurchasesPage, StandingBadge, supplierHref } from "./parts";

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
  const [filter, setFilter] = useState({ text: "", standing: "", papers: "" });
  const list = s.vendors.filter((v) => [v.name, v.city, v.category, v.contact].join(" ").toLowerCase().includes(filter.text.trim().toLowerCase()) && (!filter.standing || standingOf(v) === filter.standing) && (!filter.papers || (filter.papers === "check" ? toReview(v).length > 0 : papersOf(v, today) === filter.papers))).toSorted((a, b) => a.name.localeCompare(b.name));
  return (
    <PurchasesPage title="Suppliers" note="One record per company, used in every episode." action={canEdit && !asked ? <button type="button" className="button button-primary" onClick={() => setEditing(emptyVendor())}>New supplier</button> : undefined}>
      {vendor ? <SupplierView s={s} v={vendor} today={today} canEdit={canEdit} canApprove={scopes.some((x) => may("Purchases", x.id, "approve"))} onEdit={() => setEditing(vendor)} /> : asked ? <p className="empty">This supplier does not exist. <Link href="/suppliers">All suppliers</Link></p> : (
        <>
        <div className="view-options">
          <TextField label="Search" type="search" value={filter.text} onChange={(text) => setFilter({ ...filter, text })} />
          <SelectField label="Approval" value={filter.standing} empty="All" options={Object.entries(STANDING).map(([id, label]) => ({ id, label }))} onChange={(standing) => setFilter({ ...filter, standing })} />
          <SelectField label="Documents" value={filter.papers} empty="All" options={[{ id: "check", label: "Documents to check" }, { id: "expired", label: "Expired" }, { id: "none", label: "No documents" }]} onChange={(papers) => setFilter({ ...filter, papers })} />
        </div>
        {list.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="Suppliers">
          <table className="work-table entry">
            <thead><tr>{["Supplier", "Category", "Approval", "Documents", "Open quotes", "Orders"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
            <tbody>{list.map((v) => (
              <tr key={v.id}>
                <th scope="row"><Link href={supplierHref(v.id)}>{v.name}</Link><small>{v.city}</small></th><td>{v.category}</td><td><StandingBadge v={v} /></td><td><PapersBadge papers={papersOf(v, today)} />{toReview(v).length ? <small>{toReview(v).length} to check</small> : null}</td>
                <td>{s.purchases.filter((p) => inviteOf(p, v.id) && purchaseStatus(s, p) === "quotes").length}</td><td>{s.orders.filter((o) => o.vendorId === v.id && !o.cancelled).length}</td>
              </tr>
            ))}</tbody>
          </table>
        </div> : <p className="empty">Nothing matches these filters.</p>}
        </>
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

function SupplierView({ s, v, today, canEdit, canApprove, onEdit }: { s: Purchasing; v: Vendor; today: string; canEdit: boolean; canApprove: boolean; onEdit: () => void }) {
  const { roleId } = useWorkspace();
  const scopes = useScopes();
  const [adding, setAdding] = useState(false);
  const [returning, setReturning] = useState<VendorDocument | "supplier" | null>(null);
  const [problem, setProblem] = useState("");
  const decision = v.decisions?.at(-1);
  const purchases = s.purchases.filter((p) => inviteOf(p, v.id));
  const cases = useCases(roleId).filter((c) => c.typeId === "vendor" && c.party.trim().toLowerCase() === v.name.toLowerCase());
  const now = currentDocuments(v);
  return (
    <div className="setup">
      <p className="record-path"><Link href="/suppliers">Suppliers</Link> / {v.category}</p>
      <section className="panel" aria-label={v.name}>
        <header><div><h2>{v.name}</h2><p>{[v.contact, v.city].filter(Boolean).join(" · ")}{v.email ? <> · <a href={`mailto:${v.email}`}>{v.email}</a></> : null}</p></div><div className="inline-actions wrap"><StandingBadge v={v} /><PapersBadge papers={papersOf(v, today)} /></div></header>
        {decision ? <p className={decision.ok ? "quiet" : "returned"}>{decision.ok ? "Approved" : "Not approved"} by {personName(decision.by)} <When at={decision.at} />{decision.note ? `: ${decision.note}` : ""}</p> : null}
        <div className="inline-actions wrap">
          {canApprove && standingOf(v) !== "approved" ? <button type="button" className="button button-small button-primary" onClick={() => setProblem(changePurchasing((x, act) => decideVendor(x, v.id, true, "", act)))}>Approve supplier</button> : null}
          {canApprove && standingOf(v) !== "refused" ? <button type="button" className="button button-small" onClick={() => setReturning("supplier")}>Do not approve</button> : null}
          {canEdit ? <button type="button" className="button button-small" onClick={onEdit}>Edit supplier</button> : null}
        </div>
        <Problem text={problem} />
        {v.decisions && v.decisions.length > 1 ? <details className="finance-more"><summary>Earlier decisions</summary><ul className="rows">{v.decisions.slice(0, -1).toReversed().map((x) => <li key={x.at}><div><b>{x.ok ? "Approved" : "Not approved"}{x.note ? `: ${x.note}` : ""}</b><small>{personName(x.by)} <When at={x.at} /></small></div></li>)}</ul></details> : null}
      </section>
      <section className="panel" aria-label="Documents">
        <header><div><h2>Documents</h2><p>To renew a document, add it again under the same name.</p></div>{canEdit ? <button type="button" className="button button-small" onClick={() => setAdding(true)}>Add a document</button> : null}</header>
        {v.documents.length ? <ul className="rows">{v.documents.toReversed().map((d) => <li key={d.id}><div><DocumentLink d={d} />{d.review ? <small className={d.review.ok ? undefined : "loss"}>{d.review.ok ? "Checked" : "Returned"} by {personName(d.review.by)} <When at={d.review.at} />{d.review.note ? `: ${d.review.note}` : ""}</small> : null}</div>{canEdit && now.includes(d) && !d.review ? <span className="inline-actions"><button type="button" className="button button-small" aria-label={`${d.title} is in order`} onClick={() => setProblem(changePurchasing((x, act) => reviewDocument(x, v.id, d.id, true, "", act)))}>In order</button><button type="button" className="text-button" aria-label={`Return ${d.title}`} onClick={() => setReturning(d)}>Return</button></span> : null}{!now.includes(d) ? <span className="badge">Replaced</span> : d.until && today && d.until < today ? <span className="badge badge-blocked">Expired</span> : null}</li>)}</ul> : <p className="empty">No documents yet.</p>}
      </section>
      <section className="panel" aria-label="Purchases">
        <h2>Purchases</h2>
        {purchases.length ? <ul className="rows">{purchases.map((p) => { const o = s.orders.findLast((x) => x.purchaseId === p.id && x.vendorId === v.id); return <li key={p.id}><div><Link href={purchaseHref(p.id, o ? "orders" : "quotes")}><b>{p.title}</b></Link><small>{o?.code ?? p.code} · {scopeLabel(scopes, p.scope)}</small></div>{o ? <OrderBadge status={orderStatus(o)} /> : <PurchaseBadge status={purchaseStatus(s, p)} />}</li>; })}</ul> : <p className="empty">Not asked for a quote yet.</p>}
      </section>
      {cases.length ? <section className="panel" aria-label="Cases"><h2>Cases</h2><ul className="rows">{cases.map((c) => <li key={c.id}><div><Link href={caseHref(c.id)}><b>{c.code}</b></Link><small>{scopeLabel(scopes, c.scope)}</small></div></li>)}</ul></section> : null}
      {returning ? (
        <FormModal title={returning === "supplier" ? `Do not approve ${v.name}` : `Return ${returning.title}`} saveLabel={returning === "supplier" ? "Do not approve" : "Return"} initial={{ note: "" }} onClose={() => setReturning(null)}
          onSave={(r) => changePurchasing((x, act) => (returning === "supplier" ? decideVendor(x, v.id, false, r.note, act) : reviewDocument(x, v.id, returning.id, false, r.note, act)))}>
          {(r, set) => <>{returning === "supplier" ? <p>Nobody can ask this supplier for quotes or place an order until somebody approves it. The supplier does not see the reason.</p> : null}<Area label={returning === "supplier" ? "Why" : "What is wrong. The supplier reads this"} value={r.note} onChange={(note) => set({ note })} /></>}
        </FormModal>
      ) : null}
      {adding ? (
        <FormModal title="Add a document" initial={{ title: "", link: "", until: null as string | null }} onClose={() => setAdding(false)} onSave={(r) => changePurchasing((x) => addVendorDocument(x, v.id, r))}>
          {(r, set) => <div className="record-fields two"><TextField label="Name" placeholder="Liability insurance" value={r.title} onChange={(title) => set({ title })} /><FileField label="Link" value={r.link} onChange={(link) => set({ link })} /><DateField label="Valid until" value={r.until} onSave={(until) => set({ until })} /></div>}
        </FormModal>
      ) : null}
    </div>
  );
}
