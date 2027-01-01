"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DEALS } from "@/data/setup";
import { isSignedIn } from "@/data/me";
import { resetSetup, useSetup } from "@/data/setup-store";
import { SelectField } from "../work/fields";
import { AiView } from "./ai-view";
import { DocumentsView, FigmaView } from "./documents-view";
import { useEpisode } from "./episode-parts";
import { NewEpisode } from "./new-episode";
import { BudgetView, IdeaView } from "./planner";
import { ResponsibilitiesView } from "./responsibilities-view";
import { ScopeView } from "./scope-view";
import { TasksView } from "./tasks-view";
import { TabRow } from "../tab-row";

const VIEWS = [
  { id: "overview", label: "Overview", title: "Setup", View: Overview },
  { id: "new", label: "New episode", View: NewEpisode },
  { id: "idea", label: "Evaluate an idea", View: IdeaView },
  { id: "ai", label: "Train an AI employee", View: AiView },
  { id: "responsibilities", label: "Responsibilities", View: ResponsibilitiesView, perEpisode: true },
  { id: "scope", label: "Episode scope", View: ScopeView, perEpisode: true },
  { id: "budget", label: "Budget & cash flow", View: BudgetView, perEpisode: true },
  { id: "tasks", label: "Task generator", View: TasksView, perEpisode: true },
  { id: "figma", label: "Figma templates", View: FigmaView },
  { id: "documents", label: "Documents & templates", View: DocumentsView },
];
export const setupHref = (view: string) => ({ pathname: "/setup", query: { view } });

export function SetupScreen() {
  const asked = useSearchParams().get("view");
  const { id, label, title, View, perEpisode } = VIEWS.find((v) => v.id === asked) ?? VIEWS[0];
  const { episode, active, choose } = useEpisode();
  return (
    <div className="work setup">
      <TabRow label="Setup">
        {VIEWS.map((v) => <Link key={v.id} href={setupHref(v.id)} aria-current={v.id === id ? "page" : undefined}>{v.label}</Link>)}
      </TabRow>
      <div className="page-heading">
        <div><h1>{title ?? label}</h1>{perEpisode ? <p>{episode.name} · {episode.code}</p> : null}</div>
        {perEpisode ? <SelectField label="Episode" value={episode.id} options={active.map((e) => ({ id: e.id, label: e.name }))} onChange={choose} /> : null}
      </div>
      <View key={perEpisode ? episode.id : id} />
      <p className="sample-note">
        {isSignedIn() ? "Templates, the letterhead and links to design files are shared with all staff. People with full access change them. Your drafts and ideas are seen by you and by people with full access. Examples stay in this browser." : "Sample setup, saved in this browser only."}{" "}
        <button type="button" className="text-button" onClick={() => window.confirm(isSignedIn() ? "Remove what is only in this browser, and bring back the samples? What is shared stays." : "Remove your episodes, ideas and documents, and bring back the sample setup?") && resetSetup()}>Reset setup</button>
      </p>
    </div>
  );
}

const CARDS = [
  { view: "new", title: "New episode", text: "Start with the deal. Venue and date can wait." },
  { view: "idea", title: "Evaluate an idea", text: "See profit, breakeven and the cash you need first." },
  { view: "ai", title: "Train an AI employee", text: "Prepare a role, its limits and its test questions." },
  { view: "responsibilities", title: "Partner responsibility matrix", text: "Agree who does what, and who earns what." },
];
const LINKS = [
  { view: "scope", title: "Episode scope", text: "Details and the work it needs" },
  { view: "budget", title: "Budget & cash flow", text: "Income, costs and payment days" },
  { view: "tasks", title: "Task generator", text: "Turn the chosen work into tasks" },
  { view: "documents", title: "Documents & templates", text: "Letterhead, outlines and drafts" },
  { view: "figma", title: "Figma templates", text: "Links to the design files" },
];
function Overview() {
  const { episodes } = useSetup();
  const drafts = episodes.filter((e) => e.status === "draft");
  return (
    <>
      <div className="setup-cards">
        {CARDS.map((c) => <Link key={c.view} href={setupHref(c.view)}><b>{c.title}</b>{" "}<small>{c.text}</small></Link>)}
      </div>
      {drafts.length ? (
        <section className="panel">
          <h2>Saved drafts</h2>
          <ul className="rows">
            {drafts.map((e) => (
              <li key={e.id}>
                <div><b>{e.name || "Unnamed episode"}</b><small>{e.code || "No ID yet"} · {DEALS.find((d) => d.id === e.dealId)?.label ?? "No deal yet"}</small></div>
                <Link className="button button-small" href={{ pathname: "/setup", query: { view: "new", draft: e.id } }}>Continue</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <div className="tiles">
          {LINKS.map((c) => <Link key={c.view} href={setupHref(c.view)} className="tile"><span><b>{c.title}</b>{" "}<small>{c.text}</small></span><span aria-hidden="true">›</span></Link>)}
          <Link href="/settings" className="tile"><span><b>Settings</b>{" "}<small>Users, permissions, emails and services</small></span><span aria-hidden="true">›</span></Link>
        </div>
      </section>
    </>
  );
}
