"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { useWorkspace } from "./workspace";
import { TabRow } from "./tab-row";

/** Tells which functions the role may read in the chosen episode, or anywhere when all of them are shown. */
export function useReadable() {
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  return (name: string) => (episodeId === "all" ? scopes.some((s) => may(name, s.id, "read")) : may(name, episodeId, "read"));
}

/** The frame of every screen in a module. `needs` is the function that hides the screen from roles that cannot read it. A link without a function is for everybody. */
export function ModulePage({ module, links, title, note, needs, action, sample, resetLabel, resetQuestion, onReset, children }: {
  module: string; links: [label: string, href: string, needs?: string][]; title: string; note?: string; needs?: string; action?: ReactNode;
  /** Empty for a screen without samples of its own. */ sample: string; resetLabel: string; resetQuestion: string; onReset: () => void; children: ReactNode;
}) {
  const path = usePathname();
  const readable = useReadable();
  return (
    <div className="work">
      {links.length ? <TabRow className="people-nav" label={module}>{links.filter(([, , fn]) => !fn || readable(fn)).map(([label, href]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}</TabRow> : null}
      {needs && !readable(needs) ? <div className="notice"><h1>{title}</h1><p>Your role cannot open this here.</p><Link href="/" className="button">Company Home</Link></div> : (
        <>
          <div className="page-heading"><div><h1>{title}</h1>{note ? <p>{note}</p> : null}</div>{action}</div>
          {children}
          {sample ? <p className="sample-note">{sample} <button type="button" className="text-button" onClick={() => window.confirm(resetQuestion) && onReset()}>{resetLabel}</button></p> : null}
        </>
      )}
    </div>
  );
}
