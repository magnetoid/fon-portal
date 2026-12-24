"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { CHANNELS, clashes, emptyPlacement, placementProblem, STATE, type Placement } from "@/data/marketing";
import { useAccess } from "@/data/settings-store";
import { useScopes, useSetup } from "@/data/setup-store";
import { addDays, addMonths, formatDate, inEpisode, monthGrid, scopeLabel, weekOf } from "@/data/work";
import { SelectField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { MarketingPage, useMarketingData } from "./parts";
import { PlacementBadge, PlacementForm, PlacementRecord, PlacementThumb, whenText } from "./placement";

const FN = "Posts & calendar";
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ANY = { scope: "", channel: "", account: "", state: "", campaignId: "", ownerId: "" };

export function PostsScreen() {
  const d = useMarketingData(FN);
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const { episodes } = useSetup();
  const router = useRouter();
  const asked = useSearchParams().get("post");
  const [open, setOpen] = useState("");
  const [adding, setAdding] = useState<Placement | null>(null);
  const [filter, setFilter] = useState(ANY);
  const [view, setView] = useState("month");
  const [shift, setShift] = useState(0);
  const mine = d.s.placements.filter((p) => p.kind === "post" && may(FN, p.scope, "read") && inEpisode(p, episodeId));
  const campaign = (id: string) => d.s.campaigns.find((c) => c.id === id);
  const list = mine.filter((p) => (!filter.scope || p.scope === filter.scope) && (!filter.channel || p.channel === filter.channel) && (!filter.account || p.account === filter.account) && (!filter.state || p.state === filter.state) && (!filter.campaignId || p.campaignId === filter.campaignId) && (!filter.ownerId || campaign(p.campaignId)?.ownerId === filter.ownerId));
  const chosen = d.s.placements.find((p) => p.id === (open || asked) && p.kind === "post" && may(FN, p.scope, "read"));
  const options = (list2: string[]) => [...new Set(list2)].filter(Boolean).map((x) => ({ id: x, label: x }));
  const month = d.today ? addMonths(d.today, view === "month" ? shift : 0) : "";
  const days = !d.today ? [] : view === "month" ? monthGrid(month) : weekOf(addDays(d.today, shift * 7));
  const bar = view === "month" ? month && new Date(`${month}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) : days.length ? `${formatDate(days[0])} to ${formatDate(days[6])}` : "";
  const unplanned = list.filter((p) => !p.when);
  const filtered = Object.values(filter).some(Boolean);
  const text = (p: Placement) => `${p.when!.slice(11)} ${p.title}`;
  return (
    <MarketingPage d={{ ...d, picker: null }} title={FN} note="Every event in one calendar. Each post is shown in the time zone of its event." action={d.canEdit ? <button type="button" className="button button-primary" onClick={() => setAdding(emptyPlacement(d.scope, d.episode!.timeZone, "post", d.s.campaigns.find((c) => c.scope === d.scope)?.id))}>New post</button> : undefined}>
      <div className="view-options">
        {episodeId === "all" ? <SelectField label="Event" value={filter.scope} empty="All events" options={episodes.filter((e) => e.status === "active" && may(FN, e.id, "read")).map((e) => ({ id: e.id, label: e.name }))} onChange={(scope) => setFilter({ ...filter, scope })} /> : null}
        <SelectField label="Channel" value={filter.channel} empty="All channels" options={CHANNELS.filter((c) => mine.some((p) => p.channel === c)).map((c) => ({ id: c, label: c }))} onChange={(channel) => setFilter({ ...filter, channel })} />
        <SelectField label="Account" value={filter.account} empty="All accounts" options={options(mine.map((p) => p.account))} onChange={(account) => setFilter({ ...filter, account })} />
        <SelectField label="State" value={filter.state} empty="All" options={Object.entries(STATE).map(([id, [label]]) => ({ id, label }))} onChange={(state) => setFilter({ ...filter, state })} />
        <SelectField label="Campaign" value={filter.campaignId} empty="All campaigns" options={d.s.campaigns.filter((c) => mine.some((p) => p.campaignId === c.id)).map((c) => ({ id: c.id, label: c.name }))} onChange={(campaignId) => setFilter({ ...filter, campaignId })} />
        {filtered ? <button type="button" className="text-button" onClick={() => setFilter(ANY)}>Show all</button> : null}
      </div>
      <div className="timeline-bar">
        <h2 aria-live="polite">{bar}</h2>
        <button type="button" className="toggle" aria-pressed={view === "month"} onClick={() => { setView("month"); setShift(0); }}>Month</button>
        <button type="button" className="toggle" aria-pressed={view === "week"} onClick={() => { setView("week"); setShift(0); }}>Week</button>
        <button type="button" className="toggle" disabled={!shift} onClick={() => setShift(0)}>Today</button>
        <button type="button" className="toggle" aria-label={`Previous ${view}`} onClick={() => setShift(shift - 1)}>‹</button>
        <button type="button" className="toggle" aria-label={`Next ${view}`} onClick={() => setShift(shift + 1)}>›</button>
      </div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Post calendar">
        <table className="month">
          <thead><tr>{DAYS.map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead>
          <tbody>{Array.from({ length: days.length / 7 }, (_, w) => <tr key={days[w * 7]}>{days.slice(w * 7, w * 7 + 7).map((day) => (
            <td key={day} className={view === "week" || day.slice(0, 7) === month.slice(0, 7) ? "" : "other-month"}>
              <span className="day-number" aria-current={day === d.today ? "date" : undefined}><span className="sr-only">{formatDate(day)}</span><span aria-hidden="true">{Number(day.slice(8))}</span></span>
              <ul>{list.filter((p) => p.when?.startsWith(day)).toSorted((a, b) => a.when!.localeCompare(b.when!)).map((p) => <li key={p.id} className={`entry-${p.state === "live" ? "set" : p.state === "failed" || p.state === "unsure" ? "hold" : "event"}`}><button type="button" className="text-button" onClick={() => setOpen(p.id)}>{text(p)}</button></li>)}</ul>
            </td>
          ))}</tr>)}</tbody>
        </table>
      </div>
      <section className="panel stacked" aria-label="Posts">
        <h2>Posts</h2>
        {list.length ? (
          <div className="gallery">{[...unplanned, ...list.filter((p) => p.when).toSorted((a, b) => b.when!.localeCompare(a.when!))].map((p) => {
            const bad = p.state === "live" ? "" : placementProblem(d.s, d.m, p, d.names, d.today);
            return <article key={p.id} className="tile-file"><PlacementThumb d={d} p={p} /><span><button type="button" className="text-button" onClick={() => setOpen(p.id)}><b>{p.title}</b></button></span><small>{scopeLabel(scopes, p.scope)} · {p.channel} {p.account}</small><small>{whenText(p)}</small><PlacementBadge p={p} />{bad ? <small className="loss">{bad}</small> : null}{clashes(d.s, p).length ? <small className="loss">Close to another post on this account</small> : null}</article>;
          })}</div>
        ) : <p className="empty">No posts match.{filtered ? " Choose Show all to see the rest." : ""}</p>}
      </section>
      {chosen ? <PlacementRecord key={chosen.id} d={d} p={chosen} onClose={() => { setOpen(""); if (asked) router.replace("/posts"); }} /> : null}
      {adding ? <PlacementForm d={d} initial={adding} onClose={() => setAdding(null)} /> : null}
    </MarketingPage>
  );
}
