"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { aiHref, aiKey, AI_ROLES, roleOf, STAGE_LABEL, stageOf } from "@/data/ai";
import { useAi } from "@/data/ai-store";
import { useScopes } from "@/data/setup-store";
import { Training } from "../ai/training";
import { SelectField } from "../work/fields";

export function AiView() {
  const s = useAi();
  const scopes = useScopes();
  const params = useSearchParams();
  const [roleId, setRoleId] = useState(roleOf(params.get("role") ?? "")?.id ?? AI_ROLES[0].id);
  const [scope, setScope] = useState(params.get("scope") ?? "company");
  return (
    <>
      <div className="view-options">
        <SelectField label="AI employee" value={roleId} options={AI_ROLES.map((r) => ({ id: r.id, label: r.id }))} onChange={setRoleId} />
        <SelectField label="Works for" value={scope} options={scopes} onChange={setScope} />
        <span className="badge">{STAGE_LABEL[stageOf(s, aiKey(roleId, scope))]}</span>
        <Link href={aiHref(roleId, scope)}>Open in AI employees</Link>
      </div>
      <Training key={`${roleId}|${scope}`} roleId={roleId} scope={scope} />
    </>
  );
}
