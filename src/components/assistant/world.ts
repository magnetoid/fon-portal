"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { offerGap } from "@/data/artists";
import type { Place, Waiting, World } from "@/data/assistant";
import { nextSteps } from "@/data/cases";
import { useCases } from "@/data/cases-store";
import { CHOICES, decisionFor } from "@/data/creative";
import { useCreative } from "@/data/creative-store";
import { searchItems, workspaceHref } from "@/data/dashboard";
import { usePurchasing } from "@/data/purchases-store";
import { useAccess, useSettings } from "@/data/settings-store";
import { useScopes, useSetup } from "@/data/setup-store";
import { inEpisode, isOverdue, type Scope } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { useAiSteps } from "../ai/my-steps";
import { useArtistSteps } from "../artists/my-steps";
import { bookingHref, useArtistData } from "../artists/parts";
import { useCommercialSteps } from "../commercial/my-steps";
import { useCreativeSteps } from "../creative/my-steps";
import { useFinanceSteps } from "../finance/my-steps";
import { useMarketingSteps } from "../marketing/my-steps";
import { useMerchSteps } from "../merchandise/my-steps";
import { useHiringSteps } from "../people/my-steps";
import { usePortalSteps } from "../portal/my-steps";
import { useProductionSteps } from "../production/my-steps";
import { usePurchaseSteps } from "../purchases/my-steps";
import { purchaseHref } from "../purchases/parts";
import { useReportSteps } from "../reports/my-steps";
import { useWebsiteSteps } from "../website/my-steps";

type Step = { id: string; text: string; title: string; scope: Scope; ownerId?: string | null; href?: string };
type Named = { id: string; name: string; scope: Scope };

/** What waits comes from the same rules as My Work, for the same role and episode. The assistant has no list of its own. */
export function useWorld(roleId: string, episodeId: string): World & { named: Named[] } {
  const may = useAccess(roleId);
  const today = useToday();
  const scopes = useScopes();
  const { episodes } = useSetup();
  const work = useWork().filter((x) => inEpisode(x, episodeId));
  const { knowledge } = useSettings();
  const cases = useCases(roleId).filter((c) => inEpisode(c, episodeId));
  const { s: artists, cases: allCases } = useArtistData();
  const creative = useCreative();
  const purchases = usePurchasing().purchases.filter((p) => inEpisode(p, episodeId) && may("Purchases", p.scope, "read"));
  const bookings = artists.bookings.filter((b) => inEpisode(b, episodeId) && may("Bookings", b.scope, "read"));
  const artistSteps = useArtistSteps(roleId, episodeId, "");
  const purchaseSteps = usePurchaseSteps(roleId, episodeId, "");
  const hiring = useHiringSteps(roleId, episodeId, "");
  const portal = usePortalSteps(roleId, episodeId, "");
  const others: [string, Step[]][] = [
    ["Commercial partner sponsor", useCommercialSteps(roleId, episodeId, "")], ["Creative media file", useCreativeSteps(roleId, episodeId, "")], ["Finance money payment", useFinanceSteps(roleId, episodeId, "")],
    ["Marketing post press guest", useMarketingSteps(roleId, episodeId, "")], ["Merchandise shop stock", useMerchSteps(roleId, episodeId, "")], ["Production show", useProductionSteps(roleId, episodeId, "")], ["Website page", useWebsiteSteps(roleId, episodeId, "")], ["AI employee draft", useAiSteps(roleId, episodeId, "")], ["Report figures", useReportSteps(roleId, episodeId, "")],
  ];
  const wait = (area: string, x: Step, more: Partial<Waiting> = {}): Waiting => ({ id: x.id, text: x.text, title: x.title, name: "", area, scope: x.scope, ownerId: x.ownerId ?? null, who: "", due: null, href: x.href ?? "", records: Object.values(Object.fromEntries(new URLSearchParams((x.href ?? "").split("?")[1]))), ...more });

  const waiting: Waiting[] = [
    ...cases.flatMap((c) => nextSteps(c).map((x) => wait(`case ${c.typeId.replace("-", " ")}`, { id: `${c.id} ${x.itemId}`, text: x.text, title: `${c.party}, ${c.code}`, scope: c.scope, href: `/cases?case=${c.id}` }, { name: c.party, ownerId: x.personId, who: x.side === "them" ? c.party : "", due: x.due, records: [c.id, ...bookings.filter((b) => b.caseId === c.id).map((b) => b.id)] }))),
    ...bookings.flatMap((b) => { const gap = today ? offerGap(artists, b, allCases, today) : null; return gap ? [wait("artist offer booking", { id: `offer ${b.id}`, text: gap.text, title: `${b.artist}, offer`, scope: b.scope, ownerId: b.ownerId, href: bookingHref(b.id, "offer") }, { name: b.artist, who: gap.side === "them" ? b.artist : "", due: gap.due })] : []; }),
    ...artistSteps.map((x) => wait("artist offer booking", { ...x, title: x.artist, ownerId: artists.bookings.find((b) => b.id === x.bookingId)!.ownerId, href: bookingHref(x.bookingId) }, { name: x.artist })),
    ...purchaseSteps.map((x) => wait("purchase supplier order", { ...x, href: purchaseHref(x.purchaseId, x.tab) }, { name: x.title, records: [x.purchaseId] })),
    ...hiring.map((x) => wait("hiring crew people", { ...x, ownerId: "people-lead", href: `/crew?view=hiring&role=${x.vacancyId}` })),
    ...portal.map((x) => wait("outside access portal", { ...x, href: `/outside-access?episode=${x.scope}` })),
    ...others.flatMap(([area, steps]) => steps.map((x) => wait(area, x))),
    ...work.filter((x) => x.status !== "done" && (x.status === "blocked" || isOverdue(x, today))).map((x) => wait(`task ${x.department}`, { id: `work ${x.id}`, text: x.status === "blocked" ? "Blocked task" : "Overdue task", title: x.title, scope: x.scope, ownerId: x.ownerId, href: `/projects-tasks?record=${x.id}` }, { name: x.title, due: x.due, records: [x.id] })),
  ];
  return {
    today, scopes, waiting, work, knowledge, audience: roleId === "full" ? "admin" : "staff",
    editions: episodes.filter((e) => e.status === "active" || e.archived?.kind === "held").map((e) => ({ id: e.id, name: e.name, code: e.code, city: e.city, date: e.date, ...(e.status === "active" ? { href: workspaceHref(e.id), where: "Workspaces" } : { href: `/archive?episode=${e.id}`, where: "the Archive" }) })),
    screens: searchItems(roleId, episodes, episodeId, ""),
    choices: scopes.filter((x) => may("Episode DNA", x.id, "read")).flatMap((x) => CHOICES.flatMap((step) => { const d = decisionFor(creative, x.id, step.id); return d ? [{ scope: x.id, stepId: step.id, step: step.title, title: d.title, text: d.text }] : []; })),
    ideas: scopes.some((x) => x.id !== "company" && may("Episode DNA", x.id, "edit")),
    named: [...bookings.map((b) => ({ id: b.id, name: b.artist, scope: b.scope })), ...cases.map((c) => ({ id: c.id, name: `${c.party}, ${c.code}`, scope: c.scope })), ...purchases.map((p) => ({ id: p.id, name: p.title, scope: p.scope })), ...work.map((x) => ({ id: x.id, name: x.title, scope: x.scope }))],
  };
}

const RECORDS = ["record", "booking", "case", "purchase"];
/** The page and the record that are open now. A record decides the episode, whatever the top bar says. */
export function usePlace(world: ReturnType<typeof useWorld>, episodeId: string): Place {
  const path = usePathname();
  const params = useSearchParams();
  const id = RECORDS.map((k) => params.get(k)).find(Boolean) ?? "";
  const record = world.named.find((x) => x.id === id);
  const page = world.screens.find((x) => x.href === path)?.title ?? "";
  return { scope: record?.scope ?? (episodeId === "global" ? "company" : episodeId), path, page, record: record?.id ?? "", name: record?.name ?? "" };
}
