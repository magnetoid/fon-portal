"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { isSignedIn } from "@/data/me";
import { conflicts, timetable, type Item } from "@/data/production";
import { resetProduction, useProduction } from "@/data/production-store";
import type { State } from "@/data/readiness";
import { useAccess } from "@/data/settings-store";
import { useSetup } from "@/data/setup-store";
import { formatDate } from "@/data/work";
import { useArtistData } from "../artists/parts";
import { ModulePage } from "../module-page";
import { SelectField } from "../work/fields";
import { useWorkspace } from "../workspace";

export type ProductionFunction = "Production overview" | "Stage scheduling" | "Show day" | "Readiness & documents" | "Vendors & venue" | "Accreditation planning";
export const PRODUCTION_LINKS: [string, string, ProductionFunction][] = [["Production overview", "/production", "Production overview"], ["Stage scheduling", "/schedule", "Stage scheduling"], ["Show day", "/show-day", "Show day"], ["Readiness & documents", "/readiness", "Readiness & documents"], ["Vendors & venue", "/venue", "Vendors & venue"], ["Accreditation planning", "/accreditation", "Accreditation planning"]];

export function ProductionPage(props: { title: string; note?: string; needs: ProductionFunction; action?: ReactNode; children: ReactNode }) {
  return (
    <ModulePage {...props} module="Production" links={PRODUCTION_LINKS} onReset={resetProduction} resetLabel="Reset production"
      sample={isSignedIn() ? "Production records that you add are shared with colleagues who may see them. The samples are in this browser only, and step aside in an event once it has records of its own. No timetable, pass or document is sent to anyone." : "Sample production records, saved in this browser only. No timetable, pass or document is sent to anyone."}
      resetQuestion={isSignedIn() ? "Bring back the sample production records? What you share with others stays." : "Remove your changes to production and bring back the samples? Bookings, crew and suppliers stay as they are."} />
  );
}

/** Production works in one episode at a time. The top bar decides, and when it shows all of them the screen asks. */
export function useProductionData(fn: ProductionFunction) {
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const { episodes } = useSetup();
  const s = useProduction();
  const { s: artists, cases, today } = useArtistData();
  const [chosen, setChosen] = useState(useSearchParams()?.get("episode") ?? "");
  const open = episodes.filter((e) => e.status === "active" && may(fn, e.id, "read"));
  const episode = open.find((e) => e.id === episodeId) ?? open.find((e) => e.id === chosen) ?? open.find((e) => !e.illustrative) ?? open[0];
  const scope = episode?.id ?? "";
  const seesHolds = may("Bookings", scope, "read");
  // A hold is not public knowledge, so its name shows only to people who may read bookings.
  const items = useMemo(() => timetable(s, artists, cases, today, scope).map((x): Item => (x.tentative && !seesHolds ? { ...x, title: "A set on hold" } : x)), [s, artists, cases, today, scope, seesHolds]);
  const found = useMemo(() => conflicts(items), [items]);
  return {
    s, artists, cases, today, episode, scope, items, found, zone: episode?.timeZone ?? "Europe/Lisbon", may,
    canEdit: may(fn, scope, "edit"), canApprove: may(fn, scope, "approve"),
    picker: open.length > 1 && !open.some((e) => e.id === episodeId) ? <SelectField label="Episode" value={scope} options={open.map((e) => ({ id: e.id, label: `${e.code} ${e.name}` }))} onChange={setChosen} /> : null,
  };
}
export type ProductionData = ReturnType<typeof useProductionData>;

const STATES: Record<State, string> = { missing: "blocked", submitted: "review", returned: "blocked", reviewed: "done", expired: "blocked", waived: "" };
export const stateColour = (s: State) => STATES[s];
export const Badge = ({ colour = "", children }: { colour?: string; children: ReactNode }) => <span className={`badge badge-${colour}`}>{children}</span>;
export const dayText = (d: string | null) => (d ? `${formatDate(d)} ${d.slice(0, 4)}` : "No date");
