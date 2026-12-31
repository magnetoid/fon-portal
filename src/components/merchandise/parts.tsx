"use client";

import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useFinance } from "@/data/finance-store";
import { isSignedIn } from "@/data/me";
import { closingOf, isClosed, placesOf, variantName, variants, type Merchandise } from "@/data/merchandise";
import { resetMerchandise, useMerchandise } from "@/data/merchandise-store";
import { useAccess } from "@/data/settings-store";
import { useSetup } from "@/data/setup-store";
import { useToday } from "@/data/work-store";
import Link from "next/link";
import { ModulePage } from "../module-page";
import { SelectField } from "../work/fields";
import { useWorkspace } from "../workspace";

export const MERCH = "Catalog, stock & orders";
const LINKS: [string, string, string][] = [["Stock", "/merchandise", MERCH], ["Products", "/products", MERCH], ["Transfers", "/transfers", MERCH], ["Sales & returns", "/stand-sales", MERCH], ["Counts & closing", "/stock-counts", MERCH]];

/** One episode at a time. A link decides first, then the top bar, and otherwise the screen asks. */
export function useMerchData() {
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const s = useMerchandise();
  const f = useFinance();
  const { episodes } = useSetup();
  const asked = useSearchParams().get("episode");
  const [chosen, setChosen] = useState("");
  const open = episodes.filter((e) => e.status === "active" && may(MERCH, e.id, "read"));
  const inBar = open.find((e) => e.id === episodeId);
  const episode = open.find((e) => e.id === chosen) ?? open.find((e) => e.id === asked) ?? inBar ?? open.find((e) => !e.illustrative) ?? open[0];
  const scope = episode?.id ?? "";
  const closed = isClosed(s, scope);
  const can = (right: Parameters<typeof may>[2]) => may(MERCH, scope, right);
  return {
    s, f, episode, scope, closed, today: useToday(), roleId, places: placesOf(s, scope),
    /** Costs, takings and the value of stock. */
    money: can("finance"), canEdit: can("edit") && !closed, canApprove: can("approve") && !closed, mayApprove: can("approve"),
    picker: open.length > 1 && (!inBar || inBar.id !== scope) ? <SelectField label="Episode" value={scope} options={open.map((e) => ({ id: e.id, label: `${e.code} ${e.name}` }))} onChange={setChosen} /> : null,
  };
}
export type MerchData = ReturnType<typeof useMerchData>;

export function MerchPage({ d, children, ...props }: { d: MerchData; title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <ModulePage {...props} action={d.episode ? props.action : undefined} needs={MERCH} module="Merchandise" links={LINKS} onReset={resetMerchandise} resetLabel="Reset merchandise"
      sample={isSignedIn() ? "What you add is shared with colleagues who may see it. The samples are in this browser only, and they step aside in an event that has its own records. No till or shop is connected." : "Sample products and sales with invented names, saved in this browser only. No till or shop is connected."}
      resetQuestion={isSignedIn() ? "Bring back the sample merchandise? What you share with others stays." : "Remove your changes to merchandise and bring back the samples? Orders and finance stay as they are."}>
      {d.picker ? <div className="view-options">{d.picker}</div> : null}
      {d.closed ? <p className="returned">Merchandise for {d.episode!.name} is closed with report {closingOf(d.s, d.scope)!.n}. Nothing changes here until it is <Link href={`/stock-counts?episode=${d.scope}`}>reopened</Link>.</p> : null}
      {children}
    </ModulePage>
  );
}

/** Drafts and archived products cannot be moved or sold, but keep their history. */
export const itemOptions = (s: Merchandise) => variants(s).filter((v) => v.product.status === "active").map((v) => ({ id: v.id, label: `${variantName(s, v.id)} (${v.sku})` }));

/** How many of each item. Empty means none. */
export type Amounts = Record<string, number | null>;
export const toLines = (a: Amounts) => Object.entries(a).filter(([, n]) => n).map(([variantId, quantity]) => ({ variantId, quantity: quantity! }));
