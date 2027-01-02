"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { isSignedIn, mayRun } from "@/data/me";
import { resetSettings } from "@/data/settings-store";
import { DefaultsView } from "./defaults-view";
import { EmailsView, OutboxView } from "./emails-view";
import { HistoryView } from "./history-view";
import { IntegrationsView } from "./integrations-view";
import { McpView } from "./mcp-view";
import { KnowledgeView } from "./knowledge-view";
import { PersonalDataView } from "./personal-data";
import { TeamsView } from "./people-views";
import { RolesScreen, UsersScreen } from "./real-access";

const VIEWS = [
  { id: "workspace", label: "Workspace defaults", company: true, View: DefaultsView },
  { id: "users", label: "Users", View: UsersScreen },
  { id: "teams", label: "Teams", company: true, View: TeamsView },
  { id: "roles", label: "Roles & permissions", View: RolesScreen },
  { id: "emails", label: "Lifecycle emails", company: true, View: EmailsView },
  { id: "outbox", label: "Local outbox", View: OutboxView },
  { id: "integrations", label: "Integrations & APIs", View: IntegrationsView },
  { id: "mcp", label: "AI & MCP", View: McpView },
  { id: "knowledge", label: "Company knowledge", View: KnowledgeView },
  { id: "personal", label: "Personal data", View: PersonalDataView },
  { id: "history", label: "Change history", View: HistoryView },
];

export function SettingsScreen() {
  const asked = useSearchParams().get("view");
  const { id, View, company } = VIEWS.find((v) => v.id === asked) ?? VIEWS[0];
  const locked = !!company && !mayRun("company");
  return (
    <div className="work">
      <div className="page-heading"><div><h1>Settings</h1><p>Workspace administration</p></div></div>
      <div className="settings">
        <nav aria-label="Settings">
          {VIEWS.map((v) => <Link key={v.id} href={{ query: { view: v.id } }} aria-current={v.id === id ? "page" : undefined}>{v.label}</Link>)}
        </nav>
        <div className="settings-view">
          {locked ? <p className="quiet">Only administrators and people with full access to the company can change this.</p> : null}
          <fieldset className="bare" disabled={locked}><View /></fieldset>
        </div>
      </div>
      <p className="sample-note">
        {isSignedIn() ? "The outbox is a sample in this browser only, and nothing is sent. The rest is shared." : "Sample settings, saved in this browser only. They protect and send nothing."}{" "}
        <button type="button" className="text-button" onClick={() => window.confirm(isSignedIn() ? "Remove your changes to the samples? Shared settings stay." : "Remove your changes and bring back the sample settings?") && resetSettings()}>Reset settings</button>
      </p>
    </div>
  );
}
