"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { money } from "@/data/artists";
import { creditTable, credits, modelOf, ordersOf } from "@/data/credit";
import { useFinance } from "@/data/finance-store";
import { campaignOf, figuresOf, lastImport, spentOn } from "@/data/marketing";
import { usePress, useService } from "@/data/marketing-store";
import { families } from "@/data/press";
import { needsPerson } from "@/data/service";
import { target, wants } from "@/data/audience";
import { addDays, CURRENT_PERSON_ID } from "@/data/work";
import { Counts, MoneyTable } from "../finance/parts";
import { dateText } from "../purchases/parts";
import { WaitsHere } from "../shared/waits-here";
import { useWorkspace } from "../workspace";
import { useMarketingSteps } from "./my-steps";
import { Figure, MarketingPage, NoMoney, useMarketingData, usePeople } from "./parts";
import { useReadable } from "../module-page";

export function PerformanceScreen() {
  const d = useMarketingData("Performance");
  const f = useFinance();
  const a = usePeople();
  const press = usePress();
  const service = useService();
  const readable = useReadable();
  const { roleId } = useWorkspace();
  const steps = useMarketingSteps(roleId, d.scope, "");
  const mine = useMarketingSteps(roleId, d.scope, CURRENT_PERSON_ID).length;
  const orders = ordersOf(f.sales, d.scope);
  const list = credits(d.s, f.sales, d.scope, modelOf(d.s, d.scope));
  const table = creditTable(list);
  const campaigns = d.s.campaigns.filter((c) => c.scope === d.scope);
  const people = a.people.filter((p) => wants(p, d.scope));
  const articles = press.coverage.filter((c) => c.scope === d.scope && c.state === "ours");
  const waiting = service.conversations.filter((c) => c.scope === d.scope && needsPerson(c));
  const next = d.s.placements.filter((p) => p.scope === d.scope && p.state === "scheduled").length;
  const tickets = orders.reduce((n, o) => n + o.tickets, 0);
  const ads = lastImport(d.s, d.scope, "ads");
  const count = lastImport(d.s, d.scope, "tiers");
  const lastOrder = f.sales.filter((x) => x.scope === d.scope && x.stream === "tickets").map((x) => x.date).toSorted().at(-1) ?? "";
  // A source that says nothing for three days may be broken, so old figures never look fresh.
  const old = (day: string) => !!d.today && day < addDays(d.today, -3);
  const sources: [string, string, string, string][] = [["Ticket orders", lastOrder, `/sales?episode=${d.scope}`, "Budgets, cash & settlements"], ["Counts from the ticket shop", count?.lastDay ?? "", "/tickets", "Ticket sales"], ["Ad reports", ads?.lastDay ?? "", "/ads", "Ads & decisions"]];
  const to = (href: string, fn: string, text: ReactNode) => (readable(fn) ? <Link href={href}>{text}</Link> : text);
  return (
    <MarketingPage d={d} title="Performance" note="One event at a time. Every figure leads to where it comes from.">
      <section className="panel" aria-label="Now">
        <h2>{d.episode?.name}</h2>
        <Counts items={[
          ["Paid tickets", to("/tickets", "Ticket sales", orders.length ? tickets : "No data")],
          ["People who asked for news", to("/audience", "Audience CRM", people.length)],
          ["May get email now", people.filter((p) => !target(a.s, p, { id: "", scope: d.scope, purpose: "promo", channel: "email", skipBuyers: false }, d.today).reason).length],
          ["Posts waiting to go out", to("/posts", "Posts & calendar", next)],
          ["Articles about us", to("/press?view=coverage", "PR workspace", `${articles.length} in ${families(articles).length} ${families(articles).length === 1 ? "story" : "stories"}`)],
          ["Guests waiting for an answer", to("/service", "Customer service", waiting.length)],
        ]} />
      </section>
      <div className="stacked"><WaitsHere steps={steps} mine={mine} /></div>
      <section className="panel stacked" aria-label="Campaigns">
        <h2>Campaigns</h2>
        {!d.seesMoney ? <NoMoney /> : campaigns.length ? (
          <MoneyTable label="Campaign results" head={["Campaign", "Spent on ads", "Limit", "Seen", "Clicks", "Sales we can trace", "Back for each 1 spent"]}>
            {campaigns.map((c) => {
              const ids = d.s.placements.filter((p) => p.campaignId === c.id).map((p) => p.id);
              const x = figuresOf(d.s, ids);
              const { spend } = spentOn(d.s, c);
              const value = Math.round(table.filter((r) => ids.includes(r.placementId) && r.currency === c.currency).reduce((n, r) => n + r.value * 100, 0)) / 100;
              return <tr key={c.id}><th scope="row">{to(`/campaigns?episode=${c.scope}`, "Campaign drafts", campaignOf(d.s, c.id)!.name)}<small>{c.objective}</small></th><td><Figure n={spend}>{money(spend ?? 0, c.currency)}</Figure></td><td>{c.ceiling === null ? "Not set" : money(c.ceiling, c.currency)}</td><td><Figure n={x.seen} /></td><td><Figure n={x.clicks} /></td><td>{money(value, c.currency)}</td><td>{spend ? (value / spend).toFixed(1) : "–"}</td></tr>;
            })}
          </MoneyTable>
        ) : <p className="empty">No campaigns yet.</p>}
        {d.seesMoney && campaigns.length ? <p className="quiet">The last column covers all sales we can trace to the campaign, also from posts and promoters, but only the spending on ads. We know a source for {list.filter((c) => c.shares.length).length} of {orders.length} orders. {to("/attribution", "Attribution", "See how sales are shared")}.</p> : null}
      </section>
      <section className="panel stacked" aria-label="How fresh the figures are">
        <h2>How fresh the figures are</h2>
        <ul className="rows">{sources.map(([name, day, href, fn]) => <li key={name}><div><b>{to(href, fn, name)}</b><small>{day ? `Up to ${dateText(day)}` : "Nothing yet"}</small></div>{day ? old(day) ? <span className="badge badge-blocked">Older than 3 days</span> : <span className="badge badge-done">Fresh</span> : <span className="badge">No data</span>}</li>)}</ul>
        <p className="quiet">No account is connected. Figures arrive when somebody adds a list.</p>
      </section>
    </MarketingPage>
  );
}
