"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { crumbsFor, type Crumb } from "@/data/crumbs";
import { useSetup } from "@/data/setup-store";
import { useShared } from "@/data/shared-store";
import { Select } from "./select";

type Way = { /** The step before all others: the choice of the episode. */ first?: ReactNode; may?: (path: string) => boolean };

/** Where you are. A name goes back up, and the arrow next to it lists what else there is at that step. */
export const Crumbs = (way: Way) => <Suspense fallback={<Line {...way} all={crumbsFor(usePathname(), "", way.may)} />}><Here {...way} /></Suspense>;

function Here(way: Way) {
  const path = usePathname(), asked = useSearchParams(), { pages } = useShared(), { episodes } = useSetup();
  const page = path === "/pages" ? pages.find((p) => p.id === asked.get("page")) : undefined;
  const past = path === "/archive" ? episodes.find((e) => e.id === asked.get("episode") && e.status === "archived") : undefined;
  const pageHref = (id: string) => `/pages?page=${encodeURIComponent(id)}`, pastHref = (id: string) => `/archive?episode=${encodeURIComponent(id)}`;
  const inside = page ? { label: page.title, list: "Pages next to this one", at: pageHref(page.id), places: pages.filter((p) => p.scope === page.scope).map((p) => ({ label: p.title, href: pageHref(p.id) })) }
    : past ? { label: past.name, list: "Past episodes", at: pastHref(past.id), places: episodes.filter((e) => e.status === "archived").map((e) => ({ label: e.name, href: pastHref(e.id) })) } : undefined;
  return <Line {...way} all={crumbsFor(path, asked.get("view") ?? "", way.may, inside)} />;
}

function Line({ first, all }: Way & { all: Crumb[] }) {
  const router = useRouter();
  return (
    <nav className="crumbs" aria-label="Where you are"><ol>
      {first ? <li>{first}</li> : null}
      {all.map((c, i) => {
        const groups = [...new Set(c.places.map((p) => p.group ?? ""))];
        const names = (group: string) => c.places.filter((p) => (p.group ?? "") === group).map((p) => <option key={p.href} value={p.href}>{p.label}</option>);
        return (
          <li key={i}><span className={c.href ? "crumb" : "crumb crumb-whole"}>
            {c.href ? <Link className="crumb-name" href={c.href} title={c.label}>{c.label}</Link> : <span className="crumb-name" title={c.label} aria-current="page">{c.label}</span>}
            {c.places.length > 1 ? <Select className="crumb-pick" aria-label={c.list} value={c.at} onChange={(e) => router.push(e.target.value)}>
              {groups.map((g) => (g ? <optgroup key={g} label={g}>{names(g)}</optgroup> : names(g)))}
            </Select> : null}
          </span></li>
        );
      })}
    </ol></nav>
  );
}
