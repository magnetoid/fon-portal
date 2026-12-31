"use client";

/** Everything with a date, read from the record it belongs to. Nothing is copied, so a new date moves the entry. */
import { useMemo } from "react";
import { money, STATUS, statusOf, type Booking } from "@/data/artists";
import { itemState } from "@/data/cases";
import { useCases } from "@/data/cases-store";
import { useFinance, useSources } from "@/data/finance-store";
import { workerOn } from "@/data/hiring";
import { STATE } from "@/data/marketing";
import { entryHref, obligations, openParts } from "@/data/obligations";
import { useHiring, usePeopleAccess } from "@/data/people-store";
import { kindLabel } from "@/data/production";
import { useProduction } from "@/data/production-store";
import { current, ORDER_STATUS, orderStatus, vendorById } from "@/data/purchases";
import { usePurchasing } from "@/data/purchases-store";
import { useMarketing } from "@/data/marketing-store";
import type { CalendarDate } from "@/data/shared";
import { useShared } from "@/data/shared-store";
import { useAccess } from "@/data/settings-store";
import { useSetup } from "@/data/setup-store";
import { inEpisode, type WorkItem } from "@/data/work";
import { useToday } from "@/data/work-store";
import { useWebsite } from "@/data/website-store";
import { bookingHref, useArtistData } from "../artists/parts";
import { purchaseHref } from "../purchases/parts";
import { useWorkspace } from "../workspace";

export type Kind = "event" | "hold" | "milestone" | "work" | "case" | "set" | "schedule" | "shift" | "post" | "delivery" | "payment";
export type Entry = {
  id: string; date: string; title: string; kind: Kind; scope: string; href: string; /** Shown on the chosen day only, never in the file. */ note?: string; badge?: string;
  time?: { start: string; end: string; zone: string }; item?: WorkItem; caseItem?: { party: string; state: ReturnType<typeof itemState> }; own?: CalendarDate; booking?: Booking;
};
/** What the person chose to see. "work" is the calendar inside Projects & Tasks. Events, holds and milestones always show. */
export type Shown = "all" | "work" | "dates" | "project" | "task" | "case" | "set" | "schedule" | "shift" | "post" | "delivery" | "payment";

export function useCalendarEntries(items: WorkItem[], shown: Shown): Entry[] {
  const { episodeId, roleId } = useWorkspace();
  const { episodes } = useSetup();
  const { dates } = useShared();
  const cases = useCases(roleId), artists = useArtistData(), production = useProduction(), hiring = useHiring(), marketing = useMarketing(), website = useWebsite(), purchasing = usePurchasing(), finance = useFinance(), sources = useSources();
  const may = useAccess(roleId), mayPeople = usePeopleAccess(roleId);
  const today = useToday();
  const show = (kind: Shown) => shown === "all" || shown === kind;
  const withMoney = show("payment");
  const owed = useMemo(() => (withMoney && today ? sources.episodes.filter((e) => e.status === "active" && inEpisode({ scope: e.id }, episodeId)).flatMap((e) => obligations(finance, sources, e.id, today)) : []), [withMoney, today, finance, sources, episodeId]);
  if (!today) return [];
  // An entry after midnight still belongs to the day it starts.
  const timed = (x: { start: string; end: string; zone: string }) => ({ date: x.start.slice(0, 10), time: { start: x.start, end: x.end, zone: x.zone } });
  return [
    ...episodes.filter((e) => (e.status === "active" || e.archived?.kind === "held") && e.date && inEpisode({ scope: e.id }, episodeId)).map((e): Entry => ({ id: e.id, date: e.date!, title: e.name, kind: "event", scope: e.id, href: "/setup?view=scope" })),
    ...dates.filter((d) => inEpisode(d, episodeId)).map((d): Entry => ({ id: d.id, date: d.date, title: d.title, kind: d.kind, own: d, scope: d.scope, href: "/calendar" })),
    ...items.filter((i) => i.due).map((i): Entry => ({ id: i.id, date: i.due!, title: i.title, kind: "work", item: i, scope: i.scope, href: `/projects-tasks?record=${i.id}` })),
    // Accepted and waived items have no deadline left.
    ...(show("case") ? cases : []).filter((c) => !c.outcome && inEpisode(c, episodeId)).flatMap((c) => c.items.filter((i) => i.due && !["accepted", "waived"].includes(itemState(i))).map((i): Entry => ({ id: i.id, date: i.due!, title: i.title, kind: "case", scope: c.scope, href: `/cases?case=${encodeURIComponent(c.id)}`, caseItem: { party: c.party, state: itemState(i) } }))),
    ...(show("set") ? artists.s.bookings : []).filter((b) => b.slot.start && inEpisode(b, episodeId) && may("Bookings", b.scope, "read")).flatMap((b): Entry[] => {
      const status = statusOf(b, artists.cases, today);
      return ["hold", "contracting", "confirmed"].includes(status) ? [{ id: b.id, ...(b.slot.end ? timed(b.slot) : { date: b.slot.start.slice(0, 10) }), title: status === "confirmed" ? b.artist : `${STATUS[status]}: ${b.artist}`, kind: status === "hold" ? "hold" : "set", booking: b, scope: b.scope, href: bookingHref(b.id), note: b.slot.stage }] : [];
    }),
    ...(show("schedule") ? production.blocks : []).filter((x) => inEpisode(x, episodeId) && may("Stage scheduling", x.scope, "read")).map((x): Entry => ({ id: x.id, ...timed(x), title: x.title, kind: "schedule", scope: x.scope, href: "/schedule", note: x.stage || "Whole site", badge: kindLabel(x.kind) })),
    ...(show("shift") ? hiring.shifts : []).filter((x) => inEpisode(x, episodeId) && mayPeople("Crew & freelancers", x.scope, "read")).map((x): Entry => { const who = workerOn(x, cases); return { id: x.id, ...timed(x), title: `${x.role}: ${who?.party ?? "nobody yet"}`, kind: "shift", scope: x.scope, href: "/crew?view=roster", note: x.worksite, badge: "Shift" }; }),
    ...(show("post") ? marketing.placements : []).filter((x) => (x.kind === "post" || x.kind === "ad") && x.when && inEpisode(x, episodeId) && may(x.kind === "ad" ? "Ads & decisions" : "Posts & calendar", x.scope, "read"))
      .map((x): Entry => ({ id: x.id, ...timed({ start: x.when!, end: x.when!, zone: x.zone }), title: x.title, kind: "post", scope: x.scope, href: x.kind === "ad" ? `/ads?ad=${x.id}` : `/posts?post=${x.id}`, note: x.channel, badge: STATE[x.state][0] })),
    ...(show("post") ? website.posts : []).filter((x) => x.plannedAt && !x.releases.length && inEpisode(x, episodeId) && may("Website CMS", x.scope, "read")).map((x): Entry => ({ id: `article ${x.id}`, date: x.plannedAt!, title: x.draft.title, kind: "post", scope: x.scope, href: `/website-cms?view=posts&open=${x.id}`, note: "Article on the website", badge: "Planned" })),
    // What arrived is no longer expected.
    ...(show("delivery") ? purchasing.orders : []).filter((o) => current(o).delivery && !["received", "complete", "cancelled"].includes(orderStatus(o)) && inEpisode(o, episodeId) && may("Purchases", o.scope, "read"))
      .map((o): Entry => ({ id: o.id, date: current(o).delivery!, title: `Delivery ${o.code}: ${vendorById(purchasing, o.vendorId).name}`, kind: "delivery", scope: o.scope, href: purchaseHref(o.purchaseId, "orders"), note: current(o).site, badge: ORDER_STATUS[orderStatus(o)] })),
    ...owed.filter((o) => may("Budgets, cash & settlements", o.scope, "read") && may("Budgets, cash & settlements", o.scope, "finance")).flatMap((o) => openParts(o).flatMap((p, i): Entry[] => (p.due ? [{ id: `${o.key}-${p.label || i}`, date: p.due, title: `${o.dir === "out" ? "Pay" : "Receive from"} ${o.party}`, kind: "payment", scope: o.scope, href: entryHref(o.scope, o.key), note: `${p.label}, ${money(p.amount, o.currency)}`, badge: "Payment" }] : []))),
  ];
}
