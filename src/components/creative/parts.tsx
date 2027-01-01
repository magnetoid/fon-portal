"use client";

import type { ReactNode } from "react";
import { resetCreative, useCreative } from "@/data/creative-store";
import { isSignedIn } from "@/data/me";
import { useMedia } from "@/data/media-store";
import { useToday, useWork } from "@/data/work-store";
import { useOneEpisode } from "../episode-choice";
import { ModulePage } from "../module-page";

export type CreativeFunction = "Creative production" | "Episode DNA" | "Reference bank" | "Creative direction" | "Moodboard" | "Hosted guide" | "Creative learning";
const LINKS: [string, string, string][] = [["Creative production", "/creative-production", "Creative production"], ["Episode DNA", "/episode-dna", "Episode DNA"], ["Reference bank", "/references", "Reference bank"], ["Creative direction", "/creative-direction", "Creative direction"], ["Moodboard", "/moodboard", "Moodboard"], ["Media & assets", "/media-library", "Media & assets"], ["Hosted guide", "/guides", "Hosted guide"], ["Creative learning", "/creative-learning", "Creative learning"]];

export function useCreativeData(fn: CreativeFunction) {
  const one = useOneEpisode(fn);
  return { ...one, fn, s: useCreative(), m: useMedia(), work: useWork(), today: useToday(), canEdit: one.can("edit"), canApprove: one.can("approve") };
}
export type CreativeData = ReturnType<typeof useCreativeData>;

export function CreativePage({ d, children, ...props }: { d: CreativeData; title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <ModulePage {...props} needs={d.fn} module="Creative & Content" links={LINKS} onReset={resetCreative} resetLabel="Reset creative work"
      sample={isSignedIn() ? "What you add is shared with colleagues who may see it. The samples are in this browser only, and they step aside in an event that has work of its own. No design tool or AI is connected." : "Sample ideas with invented names, saved in this browser only. No design tool or AI is connected."}
      resetQuestion={isSignedIn() ? "Bring back the sample ideas, guides and lessons? What you share with others stays." : "Remove your changes to ideas, decisions, guides and lessons and bring back the samples? Tasks and files stay as they are."}>
      {d.picker}
      {children}
    </ModulePage>
  );
}
