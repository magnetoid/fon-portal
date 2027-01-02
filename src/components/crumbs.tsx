"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { crumbsFor } from "@/data/crumbs";
import { useSetup } from "@/data/setup-store";
import { useShared } from "@/data/shared-store";

/** Where you are, and the way back up. */
export const Crumbs = () => <Suspense fallback={<Line path={usePathname()} />}><Here /></Suspense>;

function Here() {
  const path = usePathname(), asked = useSearchParams(), { pages } = useShared(), { episodes } = useSetup();
  const open = path === "/pages" ? pages.find((p) => p.id === asked.get("page"))?.title : path === "/workspaces" || path === "/archive" ? episodes.find((e) => e.id === asked.get("episode"))?.name : "";
  return <Line path={path} view={asked.get("view") ?? ""} open={open} />;
}

function Line(at: { path: string; view?: string; open?: string }) {
  const all = crumbsFor(at.path, at.view, at.open);
  return (
    <nav className="crumbs" aria-label="Where you are"><ol>
      {all.map((c, i) => <li key={`${i} ${c.label}`}>{c.href ? <Link href={c.href} title={c.label}>{c.label}</Link> : <span title={c.label} aria-current={i === all.length - 1 ? "page" : undefined}>{c.label}</span>}</li>)}
    </ol></nav>
  );
}
