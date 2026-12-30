"use client";

import { useMemo } from "react";
import { threadKey, type Figure } from "@/data/assistant";
import { saveDraft } from "@/data/assistant-store";
import { metric, REPORTS, valueText } from "@/data/metrics";
import { known, reportHref, valuesOf } from "@/data/reports";
import { useReports } from "@/data/reports-store";
import { useWorkspace } from "../workspace";
import { upTo, useFigures } from "./parts";

/** The figures the role may see for one event, as short lines for the assistant. */
export function useFigureLines(roleId: string, scope: string): Figure[] {
  const s = useReports();
  const { d, may } = useFigures(roleId);
  return useMemo(() => {
    if (!d.today || !d.src.episodes.some((e) => e.id === scope && e.status === "active")) return [];
    return valuesOf(s, d, { scope, from: null, to: null, channel: "" }, may).filter((v) => v.state !== "hidden").map((v) => {
      const m = metric(v.id)!;
      return { name: m.name, report: REPORTS.find((r) => r.id === m.report)!.label, value: valueText(v, m.unit), known: known(v), note: [v.state === "partial" && "Incomplete", v.asOf && `Up to ${upTo(v.asOf)}`, ...v.notes].filter(Boolean).join(" · "), href: reportHref(scope, m.report, m.id) };
    });
  }, [s, d, may, scope]);
}

/** Opens the assistant for this event with a question already typed. The person sends it. */
export function AskIntelligence({ scope, about }: { scope: string; about: string }) {
  const { roleId, setEpisodeId, setAssistantOpen } = useWorkspace();
  return (
    <button type="button" className="button button-primary" onClick={() => {
      setEpisodeId(scope);
      saveDraft(threadKey(roleId, scope), about ? `What do the figures of ${about} say?` : "What do the figures say?");
      setAssistantOpen(true);
    }}>Ask Intelligence</button>
  );
}
