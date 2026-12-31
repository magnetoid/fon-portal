"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { money as amount } from "@/data/artists";
import { checkRider, closePurchase, decidePurchase, leftToOrder, ordersOf, PURCHASE_STATUS, purchaseStatus, submitPurchase, vendorById, type Purchase, type Purchasing } from "@/data/purchases";
import { riderChanged, riderOf } from "@/data/artists";
import { changePurchasing, usePurchasing } from "@/data/purchases-store";
import { PARTY } from "@/data/cases";
import { useAccess } from "@/data/settings-store";
import { planOf } from "@/data/setup";
import { useScopes, useSetup } from "@/data/setup-store";
import { CURRENT_PERSON_ID, inEpisode, personName, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { Area, bookingHref, useArtistData } from "../artists/parts";
import { DueText, When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { OPTIONS, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { WaitsHere } from "../shared/waits-here";
import { usePurchaseSteps } from "./my-steps";
import { OrdersPanel } from "./orders";
import { dateText, FileLink, Problem, PurchaseBadge, purchaseHref, PurchasesPage } from "./parts";
import { PurchaseForm } from "./purchase-form";
import { QuotesPanel } from "./quotes";
import { SupplierPreview } from "./supplier-preview";
import { TabRow } from "../tab-row";

const DONE = ["complete", "closed"];

export function PurchasesScreen() {
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const router = useRouter();
  const params = useSearchParams();
  const s = usePurchasing();
  const [adding, setAdding] = useState(false);
  const [show, setShow] = useState("open");
  const [ownerId, setOwnerId] = useState("");
  const [filter, setFilter] = useState({ text: "", status: "", department: "", vendorId: "" });
  const steps = usePurchaseSteps(roleId, episodeId, "");
  const forMe = usePurchaseSteps(roleId, episodeId, CURRENT_PERSON_ID).length;
  const readable = s.purchases.filter((p) => may("Purchases", p.scope, "read"));
  const asked = params.get("purchase");
  const purchase = readable.find((p) => p.id === asked);
  const mine = scopes.filter((x) => may("Purchases", x.id, "edit"));
  const first = mine.find((x) => x.id === episodeId) ?? mine.at(-1);
  const list = readable.filter((p) => inEpisode(p, episodeId) && (!ownerId || p.ownerId === ownerId) && fits(s, p, filter) && (show === "all" || filter.status || !DONE.includes(purchaseStatus(s, p)))).toSorted((a, b) => (a.needBy ?? "9").localeCompare(b.needBy ?? "9"));
  return (
    <PurchasesPage title="Purchases" note="From the request to the matched invoice." action={first && !asked ? <button type="button" className="button button-primary" onClick={() => setAdding(true)}>New purchase request</button> : undefined}>
      {purchase ? <PurchaseView key={purchase.id} s={s} p={purchase} tab={params.get("tab") ?? ""} /> : asked ? <p className="empty">This purchase does not exist here, or your role cannot open it. <Link href="/purchases">All purchases</Link></p> : (
        <>
          <WaitsHere steps={steps} mine={forMe} />
          <div className="view-options">
            <SelectField label="Show" value={show} options={[{ id: "open", label: "Open purchases" }, { id: "all", label: "Also complete and closed" }]} onChange={setShow} />
            <SelectField label="Buyer" value={ownerId} empty="All buyers" options={OPTIONS.people} onChange={setOwnerId} />
            <TextField label="Search" type="search" value={filter.text} onChange={(text) => setFilter({ ...filter, text })} />
            <SelectField label="Status" value={filter.status} empty="Any status" options={Object.entries(PURCHASE_STATUS).map(([id, label]) => ({ id, label }))} onChange={(status) => setFilter({ ...filter, status })} />
            <SelectField label="Department" value={filter.department} empty="All departments" options={OPTIONS.department} onChange={(department) => setFilter({ ...filter, department })} />
            <SelectField label="Supplier" value={filter.vendorId} empty="All suppliers" options={s.vendors.filter((v) => readable.some((p) => p.invites.some((i) => i.vendorId === v.id))).map((v) => ({ id: v.id, label: v.name }))} onChange={(vendorId) => setFilter({ ...filter, vendorId })} />
          </div>
          {list.length ? (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Purchases">
              <table className="work-table entry">
                <thead><tr>{["Purchase", "Status", "Suppliers", "Needed by", "Buyer"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
                <tbody>{list.map((p) => {
                  const orders = ordersOf(s, p.id).filter((o) => !o.cancelled);
                  const quoted = p.invites.filter((i) => i.quotes.length).length;
                  return (
                    <tr key={p.id}>
                      <th scope="row"><Link href={purchaseHref(p.id)}>{p.title}</Link><small>{p.code} · {p.department} · {scopeLabel(scopes, p.scope)}</small></th>
                      <td><PurchaseBadge status={purchaseStatus(s, p)} /></td>
                      <td>{orders.length ? orders.map((o) => vendorById(s, o.vendorId).name).join(", ") : p.invites.length ? `${quoted} of ${p.invites.length} quotes received` : "–"}</td>
                      <td>{DONE.includes(purchaseStatus(s, p)) ? dateText(p.needBy) : <DueText due={p.needBy} />}</td>
                      <td>{personName(p.ownerId)}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          ) : <p className="empty">{ownerId || Object.values(filter).some(Boolean) ? "Nothing matches these filters." : "No purchases here."}</p>}
        </>
      )}
      {adding && first ? <PurchaseForm scope={first.id} money={may("Purchases", first.id, "finance")} onClose={() => setAdding(false)} onSaved={(id) => router.push(purchaseHref(id))} /> : null}
    </PurchasesPage>
  );
}

/** Looks in the title, the code, the lines, the orders and the names of the suppliers. */
function fits(s: Purchasing, p: Purchase, f: { text: string; status: string; department: string; vendorId: string }) {
  const orders = ordersOf(s, p.id);
  const words = [p.title, p.code, p.site, ...p.lines.map((l) => l.item), ...orders.flatMap((o) => [o.code, ...o.invoices.map((i) => i.number)]), ...p.invites.map((i) => vendorById(s, i.vendorId).name)].join(" ").toLowerCase();
  return words.includes(f.text.trim().toLowerCase()) && (!f.status || purchaseStatus(s, p) === f.status) && (!f.department || p.department === f.department) && (!f.vendorId || p.invites.some((i) => i.vendorId === f.vendorId));
}

const TABS = [{ id: "request", label: "Request" }, { id: "quotes", label: "Quotes" }, { id: "orders", label: "Orders & receiving" }, { id: "history", label: "History" }, { id: "supplier", label: "What they see" }];

function PurchaseView({ s, p, tab: asked }: { s: Purchasing; p: Purchase; tab: string }) {
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const today = useToday();
  const episode = useSetup().episodes.find((e) => e.id === p.scope);
  const codes = may("Purchases", p.scope, "finance") && episode && Object.keys(p.codes ?? {}).length ? planOf(episode).costs : null;
  const [form, setForm] = useState<"edit" | "return" | "close" | null>(null);
  const [problem, setProblem] = useState("");
  const canEdit = may("Purchases", p.scope, "edit") && !p.closed;
  const money = may("Purchases", p.scope, "finance");
  // An approval is about money, so the approver has to see it.
  const mayDecide = may("Purchases", p.scope, "approve") && money && p.state === "submitted" && !p.closed;
  const tab = TABS.find((t) => t.id === asked)?.id ?? "request";
  const ordered = leftToOrder(s, p);
  const { s: artists, cases } = useArtistData();
  const artist = p.forBooking && may("Bookings", p.scope, "read") ? artists.bookings.find((b) => b.id === p.forBooking) : undefined;
  const rider = riderOf(artist, cases);
  return (
    <div className="setup">
      <p className="record-path"><Link href="/purchases">Purchases</Link> / {p.code} / {scopeLabel(scopes, p.scope)}</p>
      <section className="panel" aria-label={p.title}>
        <header><div><h2>{p.title}</h2><p>{p.department} · Buyer: {personName(p.ownerId)} · Approver: {personName(p.approverId)}</p></div><PurchaseBadge status={purchaseStatus(s, p)} /></header>
        {canEdit || mayDecide ? (
          <div className="inline-actions wrap">
            {mayDecide ? <><button type="button" className="button button-small button-primary" onClick={() => setProblem(changePurchasing((x, act) => decidePurchase(x, p.id, p.spec, p.budget, true, "", act)))}>Approve up to {amount(p.budget!, "EUR")}</button><button type="button" className="button button-small" onClick={() => setForm("return")}>Return</button></> : null}
            {canEdit && (p.state === "draft" || p.state === "returned") ? <button type="button" className="button button-small button-primary" onClick={() => setProblem(changePurchasing((x, act) => submitPurchase(x, p.id, act)))}>Send for approval</button> : null}
            {canEdit ? <><button type="button" className="button button-small" onClick={() => setForm("edit")}>Edit request</button><button type="button" className="text-button" onClick={() => setForm("close")}>Close request</button></> : null}
          </div>
        ) : null}
        <Problem text={problem} />
        {artist && !p.closed && riderChanged(rider, p.rider) ? <div className="returned stacked"><b>The rider of {artist.artist} changed.</b> It has version {rider}, and this request was worked out from version {p.rider || 1}. Check the lines and the cost before anything is ordered or changed. {canEdit ? <button type="button" className="button button-small" onClick={() => setProblem(changePurchasing((x, act) => checkRider(x, p.id, rider, act)))}>I checked version {rider}</button> : null}</div> : null}
        {p.closed ? <p className="returned stacked"><b>Closed:</b> {p.closed}</p> : null}
        {p.state === "returned" ? <p className="returned stacked"><b>Returned:</b> {p.note}</p> : null}
      </section>
      <TabRow label="Purchase">{TABS.map((t) => <Link key={t.id} href={purchaseHref(p.id, t.id)} aria-current={t.id === tab ? "page" : undefined}>{t.label}</Link>)}</TabRow>
      {tab === "quotes" ? <QuotesPanel s={s} p={p} today={today} canEdit={canEdit} money={money} />
        : tab === "orders" ? <OrdersPanel s={s} p={p} canEdit={may("Purchases", p.scope, "edit")} money={money} />
        : tab === "supplier" ? <SupplierPreview s={s} p={p} today={today} canEdit={may("Purchases", p.scope, "edit")} money={money} />
        : tab === "history" ? <History s={s} p={p} />
        : (
          <section className="panel" aria-label="Request">
            <dl className="summary">
              <div><dt>Delivery place</dt><dd>{p.site || "To confirm"}</dd></div>
              {artist ? <div><dt>For</dt><dd><Link href={bookingHref(artist.id, "day")}>{artist.artist}</Link></dd></div> : null}
              <div><dt>Needed by</dt><dd>{dateText(p.needBy)}</dd></div>
              {money ? <div><dt>Budget before tax</dt><dd>{p.budget === null ? "Not set" : amount(p.budget, "EUR")}</dd></div> : null}
              <div><dt>Specification</dt><dd>Version {p.spec}{p.link ? <> · <FileLink link={p.link} /></> : null}</dd></div>
              {p.state === "approved" && p.approved ? <div><dt>Approved</dt><dd>{personName(p.approved.by)}, <When at={p.approved.at} /></dd></div> : null}
            </dl>
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Requested lines">
              <table className="work-table entry">
                <thead><tr>{["Item", "Requested", "Ordered", "Accepted when", ...(codes ? ["Budget line"] : [])].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
                <tbody>{ordered.map(({ line, left }) => <tr key={line.id}><th scope="row">{line.item}<small>{line.spec}</small></th><td>{line.quantity} {line.unit}</td><td>{line.quantity - left}</td><td>{line.criteria || "–"}</td>{codes ? <td>{p.codes![line.id] ? (codes.find((c) => c.id === p.codes![line.id])?.name || "No longer in the plan") : "–"}</td> : null}</tr>)}</tbody>
              </table>
            </div>
          </section>
        )}
      {form === "edit" ? <PurchaseForm purchase={p} scope={p.scope} money={money} onClose={() => setForm(null)} /> : form ? (
        <FormModal title={form === "return" ? "Return this request" : "Close this request"} saveLabel={form === "return" ? "Return" : "Close request"} initial={{ note: "" }} onClose={() => setForm(null)} onSave={(r) => changePurchasing((x, act) => (form === "return" ? decidePurchase(x, p.id, p.spec, p.budget, false, r.note, act) : closePurchase(x, p.id, r.note, act)))}>
          {(r, set) => <Area label={form === "return" ? "What should change" : "Why it is closed"} value={r.note} onChange={(note) => set({ note })} />}
        </FormModal>
      ) : null}
    </div>
  );
}

function History({ s, p }: { s: Purchasing; p: Purchase }) {
  // A supplier's own name is known only inside an order.
  const rows = [...p.history.map((e) => ({ ...e, id: `${p.id} ${e.id}`, where: "", supplier: "Supplier" })), ...ordersOf(s, p.id).flatMap((o) => o.history.map((e) => ({ ...e, id: `${o.id} ${e.id}`, where: `${o.code}: `, supplier: vendorById(s, o.vendorId).name })))].toSorted((a, b) => b.at.localeCompare(a.at));
  return (
    <section className="panel" aria-label="History"><h2>History</h2>
      <ul className="rows">{rows.map((e) => <li key={e.id}><div><b>{e.where}{e.text}</b><small>{e.by === PARTY ? e.supplier : personName(e.by)} <When at={e.at} /></small></div>{e.notify ? <span className="quiet">Notice to {e.notify === "them" ? "the supplier" : "FoN"} not sent</span> : null}</li>)}</ul>
    </section>
  );
}
