"use client";

import { useMemo, type ReactNode } from "react";
import { useArtists } from "@/data/artists-store";
import { peopleOf, type Orders } from "@/data/audience";
import { useAllCases } from "@/data/cases-store";
import { useConsent } from "@/data/commercial-store";
import { ordersOf } from "@/data/credit";
import { useFinance } from "@/data/finance-store";
import type { Names } from "@/data/marketing";
import { resetMarketing, useAudience, useMarketing } from "@/data/marketing-store";
import { useMedia } from "@/data/media-store";
import { useSetup } from "@/data/setup-store";
import { isSignedIn } from "@/data/me";
import { useToday } from "@/data/work-store";
import { useOneEpisode } from "../episode-choice";
import { ModulePage } from "../module-page";

export type MarketingFunction = "Performance" | "Customer journey" | "Campaign drafts" | "Audience CRM" | "Automated journeys" | "Posts & calendar" | "Promoter & creator links" | "Customer service" | "PR workspace" | "Ads & decisions" | "Attribution" | "Ticket sales";
const LINKS = ([["Performance", "/performance"], ["Customer journey", "/customer-journey"], ["Audience CRM", "/audience"], ["Automated journeys", "/journeys"], ["Campaign drafts", "/campaigns"], ["Posts & calendar", "/posts"], ["Ads & decisions", "/ads"], ["Promoter & creator links", "/promoters"], ["Attribution", "/attribution"], ["Ticket sales", "/tickets"], ["Customer service", "/service"], ["PR workspace", "/press"]] as [MarketingFunction, string][]).map(([name, href]): [string, string, string] => [name, href, name]);

export function useMarketingData(fn: MarketingFunction) {
  const one = useOneEpisode(fn);
  const names: Names = { bookings: useArtists().bookings, cases: useAllCases() };
  return { ...one, fn, s: useMarketing(), m: useMedia(), names, today: useToday(), canEdit: one.can("edit"), canApprove: one.can("approve"), seesMoney: one.can("finance") };
}
export type MarketingData = ReturnType<typeof useMarketingData>;

export function MarketingPage({ d, children, ...props }: { d: Pick<MarketingData, "fn"> & { picker: ReactNode }; title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <ModulePage {...props} needs={d.fn} module="Marketing & CRM" links={LINKS} onReset={resetMarketing} resetLabel="Reset marketing"
      sample={isSignedIn() ? "What you add is shared with colleagues who may see it. The samples are in this browser only, and they step aside in an event that has its own records. No account, ticket shop or sender is connected, so nothing is published or sent." : "Sample marketing with invented names, saved in this browser only. No account, ticket shop or sender is connected, so nothing is published or sent."}
      resetQuestion={isSignedIn() ? "Bring back the sample marketing, audience, press and visitor service? What you share with others stays." : "Remove your changes to marketing, the audience, press and visitor service and bring back the samples? Permissions, files and finance stay as they are."}>
      {d.picker}
      {children}
    </ModulePage>
  );
}
/** Ticket orders of every event, read from Finance. */
export function useOrders(): Orders {
  const { sales } = useFinance();
  const { episodes } = useSetup();
  return useMemo(() => episodes.flatMap((e) => ordersOf(sales, e.id).map((o) => ({ ...o, scope: e.id }))), [sales, episodes]);
}
export function usePeople() {
  const s = useAudience();
  const consent = useConsent();
  const orders = useOrders();
  return { s, orders, people: useMemo(() => peopleOf(s, consent, orders), [s, consent, orders]) };
}
/** A missing figure is not a zero. */
export const Figure = ({ n, children }: { n: number | null; children?: ReactNode }) => (n === null ? <span className="quiet">No data</span> : <>{children ?? n.toLocaleString("en-GB")}</>);
export const NoMoney = () => <p className="empty">Your role cannot see amounts here.</p>;
export const nowIso = () => new Date().toISOString();
/** Reads a CSV file, or lets people paste the rows. */
export function RowsField({ value, onChange, rows = 7 }: { value: string; onChange: (v: string) => void; rows?: number }) {
  return (
    <>
      <label className="field stacked"><span>File</span><input type="file" accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files?.[0]; if (file) onChange(await file.text()); }} /></label>
      <label className="field stacked"><span>Rows, with the names of the columns first</span><textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} /></label>
    </>
  );
}
