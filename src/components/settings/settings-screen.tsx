"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { resetSettings } from "@/data/settings-store";
import { DefaultsView } from "./defaults-view";
import { EmailsView, OutboxView } from "./emails-view";
import { IntegrationsView } from "./integrations-view";
import { KnowledgeView } from "./knowledge-view";
import { RolesView } from "./roles-view";
import { TeamsView, UsersView } from "./people-views";

const VIEWS = [
  { id: "workspace", label: "Workspace defaults", View: DefaultsView },
  { id: "users", label: "Users", View: UsersView },
  { id: "teams", label: "Teams", View: TeamsView },
  { id: "roles", label: "Roles & permissions", View: RolesView },
  { id: "emails", label: "Lifecycle emails", View: EmailsView },
  { id: "outbox", label: "Local outbox", View: OutboxView },
  { id: "integrations", label: "Integrations & APIs", View: IntegrationsView },
  { id: "knowledge", label: "Company knowledge", View: KnowledgeView },
];

export function SettingsScreen() {
  const asked = useSearchParams().get("view");
  const { id, View } = VIEWS.find((v) => v.id === asked) ?? VIEWS[0];
  return (
    <div className="work">
      <div className="page-heading"><div><h1>Settings</h1><p>Workspace administration</p></div></div>
      <div className="settings">
        <nav aria-label="Settings">
          {VIEWS.map((v) => <Link key={v.id} href={{ query: { view: v.id } }} aria-current={v.id === id ? "page" : undefined}>{v.label}</Link>)}
        </nav>
        <div className="settings-view"><View /></div>
      </div>
      <p className="sample-note">
        Sample settings, saved in this browser only. They protect and send nothing.{" "}
        <button type="button" className="text-button" onClick={() => window.confirm("Remove your changes and bring back the sample settings?") && resetSettings()}>Reset settings</button>
      </p>
    </div>
  );
}
