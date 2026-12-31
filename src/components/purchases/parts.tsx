"use client";

import type { ReactNode } from "react";
import { isSignedIn } from "@/data/me";
import { ORDER_STATUS, PURCHASE_STATUS, STANDING, standingOf, type OrderStatus, type Papers, type PurchaseStatus, type Standing, type Vendor, type VendorDocument } from "@/data/purchases";
import { resetPurchasing } from "@/data/purchases-store";
import { formatDate } from "@/data/work";
import { ModulePage } from "../module-page";

export function PurchasesPage(props: { title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <ModulePage {...props} module="Procurement" needs="Purchases" links={[["Purchases", "/purchases", "Purchases"], ["Suppliers", "/suppliers", "Purchases"]]} onReset={resetPurchasing} resetLabel="Reset purchases"
      sample={isSignedIn() ? "Purchases and suppliers that you add are shared with colleagues who may see them. The samples are in this browser only. Nothing is ordered, sent or paid." : "Sample purchases with invented suppliers, saved in this browser only. Nothing is ordered, sent or paid."}
      resetQuestion={isSignedIn() ? "Bring back the sample purchases? What you share with others stays." : "Remove your changes to purchases and suppliers and bring back the samples?"} />
  );
}

export const purchaseHref = (id: string, tab?: string) => `/purchases?purchase=${id}${tab ? `&tab=${tab}` : ""}`;
export const supplierHref = (id: string) => `/suppliers?supplier=${id}`;
export const dateText = (d: string | null) => (d ? `${formatDate(d)} ${d.slice(0, 4)}` : "Not set");

const PURCHASE: Record<PurchaseStatus, string> = { draft: "", submitted: "review", returned: "blocked", approved: "in-progress", quotes: "in-progress", ordered: "in-progress", complete: "done", closed: "" };
export const PurchaseBadge = ({ status }: { status: PurchaseStatus }) => <span className={`badge badge-${PURCHASE[status]}`}>{PURCHASE_STATUS[status]}</span>;
const ORDER: Record<OrderStatus, string> = { sent: "review", exception: "blocked", confirmed: "in-progress", partly: "in-progress", received: "review", complete: "done", cancelled: "" };
export const OrderBadge = ({ status }: { status: OrderStatus }) => <span className={`badge badge-${ORDER[status]}`}>{ORDER_STATUS[status]}</span>;
const PAPERS: Record<Papers, [string, string]> = { none: ["No documents", ""], expired: ["A document has expired", "blocked"], soon: ["A document ends soon", "review"], valid: ["Documents valid", "done"] };
export const PapersBadge = ({ papers }: { papers: Papers }) => <span className={`badge badge-${PAPERS[papers][1]}`}>{PAPERS[papers][0]}</span>;

const STAND: Record<Standing, string> = { new: "", approved: "done", refused: "blocked" };
export const StandingBadge = ({ v }: { v: Vendor }) => <span className={`badge badge-${STAND[standingOf(v)]}`}>{STANDING[standingOf(v)]}</span>;
export const Changes = ({ title, list }: { title: string; list: string[] }) => (list.length ? <div className="stacked"><p className="quiet">{title}</p><ul className="warnings">{list.map((x) => <li key={x}>{x}</li>)}</ul></div> : null);

export const FileLink = ({ link, children = "Open the file" }: { link: string; children?: ReactNode }) => (link ? <a href={link} target="_blank" rel="noopener noreferrer">{children}</a> : null);
export const DocumentLink = ({ d }: { d: VendorDocument }) => <><FileLink link={d.link}><b>{d.title}</b></FileLink><small>{d.until ? `Valid until ${dateText(d.until)}` : "No end date"}</small></>;
export const Problem = ({ text }: { text: string }) => (text ? <p role="alert" className="field-error">{text}</p> : null);
