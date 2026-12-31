"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { PARTY } from "@/data/cases";
import { isStaff } from "@/data/dashboard";
import { isSignedIn } from "@/data/me";
import { isSharedId } from "@/data/numbering";
import { accessesOf, activate, portalView, roleLabel } from "@/data/portal";
import { changePortal, usePortalData } from "@/data/portal-store";
import { useNow } from "@/data/production-store";
import { useToday } from "@/data/work-store";
import { dateText, Problem } from "../purchases/parts";
import { TabRow } from "../tab-row";
import { useWorkspace } from "../workspace";
import { DeskProvider, LOOK_ONLY } from "./desk";
import { useGuest } from "./guest";
import { PortalPage } from "./portal-page";

type Data = ReturnType<typeof usePortalData>;
const portalHref = (id: string) => `/portal?open=${id}`;

/** For staff: what a person outside sees. They themselves get my-portal.tsx, where the server runs `portalView`. */
export function PortalScreen() {
  const query = useSearchParams();
  const { roleId, setRoleId, setGuestId } = useWorkspace();
  const { guest } = useGuest();
  const d = usePortalData();
  const today = useToday();
  const now = useNow();
  const asked = query.get("open") ?? "";
  if (isStaff(roleId)) {
    const access = d.portal.accesses.find((a) => a.id === asked && !a.ended);
    const contact = d.portal.contacts.find((c) => c.id === access?.contactId);
    return (
      <div className="notice">
        <h1>Portal</h1>
        <p>This is the page for people outside FoN. Choose whose portal you want to see.</p>
        {access && contact ? <button type="button" className="button button-primary" onClick={() => { setRoleId(access.role); setGuestId(contact.id); }}>Preview as {contact.name}</button> : null}
        <Link href="/outside-access" className="button">Outside access</Link>
      </div>
    );
  }
  if (!guest) return <div className="notice"><h1>Portal</h1><p>Nobody has access with this role yet.</p></div>;
  const places = accessesOf(d, guest.id, today);
  const active = places.filter((p) => p.state === "active");
  const waiting = places.filter((p) => p.state === "invited" || p.state === "expired");
  const invitation = waiting.find((p) => p.id === asked);
  const id = asked || (active.find((p) => p.role === roleId) ?? active[0])?.id || "";
  const view = invitation ? null : portalView(d, id, guest.id, today, now ? new Date(now).toISOString() : "");
  return (
    <div className="work portal">
      {active.length > 1 ? <TabRow className="people-nav" label="My events">{active.map((p) => <Link key={p.id} href={portalHref(p.id)} aria-current={p.id === view?.id ? "page" : undefined} onClick={() => setRoleId(p.role)}>{p.episode} · {roleLabel(p.role)}{p.title === guest.name || active.filter((x) => x.episode === p.episode && x.role === p.role).length < 2 ? "" : ` · ${p.title}`}</Link>)}</TabRow> : null}
      {waiting.map((p) => <Invitation key={p.id} d={d} place={p} n={p.id === asked && query.has("invitation") ? Number(query.get("invitation")) : p.n} today={today} />)}
      {view ? <Looking on={real(view.id)}><PortalPage key={view.id} view={view} /></Looking>
        : asked && !invitation ? <div className="notice"><h1>You do not have access to this</h1><p>It does not exist, or it is not yours. Ask your FoN contact if you expected to see it.</p><Link href="/portal" className="button">My portal</Link></div>
        : !waiting.length ? <div className="notice"><h1>Welcome</h1><p>Nothing is open for you right now.</p></div> : null}
      <p className="sample-note">{places.some((p) => real(p.id)) ? `You see what ${guest.name} sees. They open it with their own sign-in, and only they can answer.` : `Preview as ${guest.name}. Sample data in this browser only.`}</p>
    </div>
  );
}

/** Somebody who is really invited. Staff only look at their portal. */
const real = (id: string) => isSignedIn() && isSharedId(id);
const Looking = ({ on, children }: { on: boolean; children: ReactNode }) => (on ? <DeskProvider value={LOOK_ONLY}>{children}</DeskProvider> : children);

function Invitation({ d, place, n, today }: { d: Data; place: ReturnType<typeof accessesOf>[number]; n: number; today: string }) {
  const [problem, setProblem] = useState("");
  return (
    <section className="panel" aria-label="Invitation">
      <h2>You are invited</h2>
      <p className="stacked">{place.title}, {roleLabel(place.role)} at {place.episode}. Your FoN contact is {place.contact}.</p>
      {place.state === "expired" ? <p className="returned">This invitation ended on {dateText(place.until)}. Ask {place.contact} for a new one.</p>
        : real(place.id) ? <p className="quiet">Only they can accept it, with the link from Outside access.</p>
        : <><p className="quiet">It works once, until {dateText(place.until)}.</p><div className="inline-actions"><button type="button" className="button button-primary" onClick={() => setProblem(changePortal(d, (x, act) => activate(x.portal, place.id, n, today, act), PARTY))}>Accept the invitation</button></div></>}
      <Problem text={problem} />
    </section>
  );
}
