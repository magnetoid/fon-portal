"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { mayOpen, ROLES } from "@/data/dashboard";
import { useWorkspace } from "./workspace";

/** Swaps the page for a notice when the previewed role has no workspace yet. */
export function StaffOnly({ children }: { children: ReactNode }) {
  const { roleId, setRoleId } = useWorkspace();
  const role = ROLES.find((r) => r.id === roleId);
  const allowed = mayOpen(roleId, usePathname());
  if (role?.staff && allowed) return children;
  return (
    <div className="notice">
      <h1>{role?.label} view</h1>
      <p>{allowed ? "This view is not built yet. Only the staff screens are available." : "This page needs full access."}</p>
      <button type="button" className="button button-primary" onClick={() => setRoleId("full")}>Back to full access</button>
    </div>
  );
}
