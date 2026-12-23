"use client";

import type { ReactNode } from "react";
import { ROLES } from "@/data/dashboard";
import { useWorkspace } from "./workspace";

/** Swaps the page for a notice when the previewed role has no workspace yet. */
export function StaffOnly({ children }: { children: ReactNode }) {
  const { roleId, setRoleId } = useWorkspace();
  const role = ROLES.find((r) => r.id === roleId);
  if (role?.staff) return children;
  return (
    <div className="notice">
      <h1>{role?.label} view</h1>
      <p>This view is not built yet. Only the staff dashboard is available.</p>
      <button type="button" className="button button-primary" onClick={() => setRoleId("full")}>Back to full access</button>
    </div>
  );
}
