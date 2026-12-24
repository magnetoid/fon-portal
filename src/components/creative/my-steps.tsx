"use client";

import Link from "next/link";
import { creativeSteps } from "@/data/creative";
import { useCreative } from "@/data/creative-store";
import { mediaSteps } from "@/data/media";
import { useMedia } from "@/data/media-store";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { MEDIA } from "../media/parts";

/** Creative work and files that wait for one person, or for anybody when `personId` is empty. */
export function useCreativeSteps(roleId: string, episodeId: string, personId: string) {
  const may = useAccess(roleId);
  const today = useToday();
  const files = mediaSteps(useMedia(), today, personId).filter((x) => may(MEDIA, x.scope, x.right));
  return [...creativeSteps(useCreative(), useWork(), personId).filter((x) => may(x.fn, x.scope, "edit")), ...files].filter((x) => inEpisode(x, episodeId));
}
export function CreativeSteps({ steps }: { steps: ReturnType<typeof useCreativeSteps> }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From creative and media">
      <h2>From creative and media</h2>
      <ul className="rows">{steps.map((x) => <li key={x.id}><div><Link href={x.href}><b>{x.text}</b></Link><small>{x.title} · {scopeLabel(scopes, x.scope)}</small></div></li>)}</ul>
    </section>
  );
}
