"use client";

import type { ReactNode } from "react";
import { changedTerms, CHANNELS, FINANCIAL, STATUS, TERM_LABELS, termText, type ApprovalState, type Status, type Terms, type Use } from "@/data/artists";
import { resetArtists, useArtists } from "@/data/artists-store";
import { useAllCases } from "@/data/cases-store";
import { isSignedIn } from "@/data/me";
import { formatDate } from "@/data/work";
import { useToday } from "@/data/work-store";
import { ModulePage } from "../module-page";

export type ArtistFunction = "Bookings" | "Offers" | "Advancing" | "Artist approvals" | "Visual production / LIVUALS";
const LINKS: [string, string, ArtistFunction][] = [["Bookings", "/bookings", "Bookings"], ["Offers", "/offers", "Offers"], ["Advancing", "/advancing", "Advancing"], ["Artist approvals", "/artist-approvals", "Artist approvals"], ["Visual production / LIVUALS", "/visuals", "Visual production / LIVUALS"]];

export function ArtistsPage(props: { title: string; note?: string; needs: ArtistFunction; action?: ReactNode; children: ReactNode }) {
  return (
    <ModulePage {...props} module="Artists" links={LINKS} onReset={resetArtists} resetLabel="Reset artists"
      sample={isSignedIn() ? "Bookings that you add are shared with colleagues who may see them. The sample artists are in this browser only. No artist is contacted, signed or paid." : "Sample artists with invented names, saved in this browser only. No artist is contacted, signed or paid."}
      resetQuestion={isSignedIn() ? "Bring back the sample artists? What you share with others stays." : "Remove your changes to bookings, approvals and visuals and bring back the samples? Cases stay as they are."} />
  );
}

/** The status depends on the signed contract, so it reads every case, also the ones the role may not open. */
export function useArtistData() {
  return { s: useArtists(), cases: useAllCases(), today: useToday() };
}

export const bookingHref = (id: string, tab?: string) => `/bookings?booking=${id}${tab ? `&tab=${tab}` : ""}`;

const COLOURS: Partial<Record<Status, string>> = { confirmed: "done", counter: "review", answered: "review", offer: "in-progress", contracting: "in-progress", "hold-expired": "blocked", "offer-expired": "blocked", cancelled: "blocked", declined: "blocked" };
export const BookingBadge = ({ status }: { status: Status }) => <span className={`badge badge-${COLOURS[status] ?? ""}`}>{STATUS[status]}</span>;

const APPROVAL: Record<ApprovalState, [string, string]> = { waiting: ["Waiting for the artist", "review"], changes: ["Changes asked", "blocked"], approved: ["Approved", "done"], expired: ["Expired", "blocked"], revoked: ["Permission ended", "blocked"] };
export const ApprovalBadge = ({ state }: { state: ApprovalState }) => <span className={`badge badge-${APPROVAL[state][1]}`}>{APPROVAL[state][0]}</span>;

/** `before` marks what changed since the earlier version. Without the financial right, nothing hints at the price. */
export function TermList({ terms, before, money }: { terms: Terms; before?: Terms; money: boolean }) {
  const changed = changedTerms(terms, before);
  const keys = (Object.keys(TERM_LABELS) as (keyof Terms)[]).filter((k) => k !== "currency" && (money || !FINANCIAL.includes(k)) && (terms[k] || before?.[k]));
  const isChanged = (k: keyof Terms) => changed.includes(k) || ((k === "fee" || k === "deposit") && changed.includes("currency"));
  return (
    <dl className="terms">
      {keys.map((k) => (
        <div key={k} className={isChanged(k) ? "changed" : undefined}>
          <dt>{TERM_LABELS[k]}</dt>
          <dd>{termText(terms, k)}{isChanged(k) && before ? <small>Before: {termText(before, k)}</small> : null}</dd>
        </div>
      ))}
    </dl>
  );
}

const date = (d: string) => `${formatDate(d)} ${d.slice(0, 4)}`;
export const usageText = (u: Use) => `${CHANNELS.filter((c) => u.channels.includes(c)).join(", ")} · ${u.territory}${u.from ? ` · from ${date(u.from)}` : ""}${u.until ? ` · until ${date(u.until)}` : ""}`;

export const Area = ({ label, value, onChange, rows = 2 }: { label: string; value: string; onChange: (v: string) => void; rows?: number }) => <label className="field stacked"><span>{label}</span><textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} /></label>;
