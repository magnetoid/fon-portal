"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import type { ReactNode } from "react";
import { isStaff, mayOpen, ROLES } from "@/data/dashboard";
import { useWorkspace } from "./workspace";

/** Swaps the page for a notice when the previewed role may not open it. */
export function StaffOnly({ children }: { children: ReactNode }) {
  const { me, mayPreview, roleId, setRoleId } = useWorkspace();
  const role = ROLES.find((r) => r.id === roleId);
  if (me && !mayPreview && !me.events.length) return <div className="notice"><h1>No events yet</h1><p>You are signed in, but nobody has added you to an event. Ask an administrator.</p></div>;
  if (mayOpen(roleId, usePathname())) return children;
  const staff = isStaff(roleId);
  return (
    <div className="notice">
      <h1>{role?.label} view</h1>
      <p>{staff ? "This page needs full access." : "This page is for FoN staff."}</p>
      {staff ? null : <Link href="/portal" className="button button-primary">Go to the portal</Link>}
      {mayPreview ? <button type="button" className={staff ? "button button-primary" : "button"} onClick={() => setRoleId("full")}>Back to full access</button> : null}
    </div>
  );
}
