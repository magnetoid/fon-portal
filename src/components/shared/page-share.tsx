"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { embedOf } from "@/data/embed";
import { useMedia } from "@/data/media-store";
import { editLink, hasFiles, heldParts, isBehind, linkState, makeLink, publishAgain, readLink, switchOff, type LinkInput, type PageLink, type SeenPage, type SeenPart } from "@/data/page-share";
import { isSharedId } from "@/data/numbering";
import { FUNCTIONS } from "@/data/settings";
import { useAccess } from "@/data/settings-store";
import type { Page } from "@/data/shared";
import { changeLinks, useShared } from "@/data/shared-store";
import { personName } from "@/data/work";
import { useToday } from "@/data/work-store";
import { When } from "../cases/parts";
import { CHANNEL_OPTIONS, Thumb } from "../media/parts";
import { Badge } from "../production/parts";
import { dateText, FileLink, Problem } from "../purchases/parts";
import { LinkOnce } from "../link-once";
import { FormModal } from "../settings/form-modal";
import { DateField, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";

const STATES = { open: ["Open", "done"], ended: ["Ended", ""], off: ["Switched off", "blocked"] } as const;
export const readHref = (code: string) => `/shared-page?link=${encodeURIComponent(code)}`;

/** Sharing belongs to the module of the page. A page without one follows any function the role may share. */
function useMayShare(page: Page) {
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  return FUNCTIONS.some((f) => (!page.module || f.module === page.module) && may(f.name, page.scope, "share"));
}

/** Links to this page for people outside. */
export function PageSharing({ page }: { page: Page }) {
  const links = (useShared().links ?? []).filter((x) => x.pageId === page.id).toReversed();
  const m = useMedia();
  const today = useToday();
  const mayShare = useMayShare(page);
  const [editing, setEditing] = useState<PageLink | "new" | null>(null);
  const [problem, setProblem] = useState(""), [linking, setLinking] = useState<PageLink | null>(null);
  if (!mayShare && !links.length) return null;
  const old = editing === "new" ? null : editing;
  const files = hasFiles(old ? old.copy.blocks : page.blocks);
  const start: LinkInput = old ? { audience: old.audience, channel: old.channel, download: old.download, until: old.until } : { audience: "", channel: "", download: false, until: null };
  return (
    <section className="page-sharing" aria-label="Shared outside">
      <header className="inline-actions wrap"><h2>Shared outside</h2>{mayShare ? <button type="button" className="button button-small" onClick={() => setEditing("new")}>Share this page</button> : null}</header>
      <Problem text={problem} />
      {links.length ? <ul className="rows">{links.map((x) => {
        const state = linkState(x, today);
        const [label, colour] = STATES[state];
        const held = state === "open" ? heldParts(m, x, page.scope, today) : [];
        const behind = state === "open" && isBehind(x, page);
        const whom = <span className="sr-only">for {x.audience}</span>;
        return (
          <li key={x.id} className="page-link">
            <div>
              <b>{x.audience}</b> <Badge colour={colour}>{label}</Badge>
              <small>{[x.code, `version ${x.copy.n}`, x.until ? `until ${dateText(x.until)}` : "no end date", hasFiles(x.copy.blocks) ? `${x.channel}, ${x.download ? "may download" : "may only look"}` : ""].filter(Boolean).join(" · ")}</small>
              {behind ? <p>The page changed since. They still see version {x.copy.n}.</p> : null}
              {held.length ? <ul className="warnings">{held.map((h) => <li key={h.id}>{h.name} is held back. {h.why}</li>)}</ul> : null}
              <details className="finance-more"><summary>History</summary><ul className="plain">{x.log.toReversed().map((l, i) => <li key={i}>{l.text}<small>{personName(l.by)}, <When at={l.at} /></small></li>)}</ul></details>
            </div>
            <span className="inline-actions wrap">
              {state === "open" ? <a className="button button-small" href={readHref(x.code)} target="_blank" rel="noopener">What they see {whom}</a> : null}
              {mayShare && state === "open" && isSharedId(x.id) ? <button type="button" className="button button-small" onClick={() => setLinking(x)}>Get the address {whom}</button> : null}
              {mayShare && behind ? <button type="button" className="button button-small" onClick={() => setProblem(changeLinks((all, act) => publishAgain(all, x.id, page, act)))}>Publish the changes {whom}</button> : null}
              {mayShare && state !== "off" ? <><button type="button" className="text-button" onClick={() => setEditing(x)}>Edit {whom}</button><button type="button" className="text-button" onClick={() => { if (window.confirm(`Switch off the link for ${x.audience}? It cannot be opened again. What somebody already saved stays with them.`)) setProblem(changeLinks((all, act) => switchOff(all, x.id, act))); }}>Switch off {whom}</button></> : null}
            </span>
          </li>
        );
      })}</ul> : <p className="quiet">Nobody outside can read this page.</p>}
      {linking ? <LinkOnce title={`Address for ${linking.audience}`} label="Address" ask={["/api/pages/link", { id: linking.id }]} page="/shared"
        intro={<>Whoever has the address reads version {linking.copy.n} of “{linking.copy.title}” without signing in.{linking.until ? ` It works until ${dateText(linking.until)}.` : ""}</>}
        after={() => "Send it yourself. You will not see it again. A new address ends this one, and switching the link off closes it at once."} onClose={() => setLinking(null)} /> : null}
      {editing ? (
        <FormModal title={old ? `Edit the link for ${old.audience}` : `Share “${page.title}”`} saveLabel={old ? "Save" : "Share"} initial={start} onClose={() => setEditing(null)} onSave={(r) => changeLinks((all, act) => (old ? editLink(all, old.id, r, today, act) : makeLink(all, page, r, today, act)))}>
          {(r, set) => (
            <>
              <p>They read a copy of the page as it is now. Later changes stay inside until you publish them. Comments are never shared.{(old ? old.copy.blocks : page.blocks).some((b) => b.type === "link" && embedOf(b.url ?? "")) ? " A linked design goes out as a link, without the preview. Its own site decides who can open it, and shows it as it is then." : ""}</p>
              <div className="record-fields two stacked">
                <TextField label="For whom" value={r.audience} onChange={(audience) => set({ audience })} />
                <DateField label="Last day" value={r.until} onSave={(until) => set({ until })} />
                {files ? <SelectField label="What the files are used for" value={r.channel} empty="Choose" options={CHANNEL_OPTIONS} onChange={(channel) => set({ channel })} /> : null}
              </div>
              {files ? <><label className="check stacked"><input type="checkbox" checked={r.download} onChange={(e) => set({ download: e.target.checked })} /> They may download the files</label><p className="quiet">A file without a permission for that use is held back.</p></> : null}
            </>
          )}
        </FormModal>
      ) : null}
    </section>
  );
}

export const PrintPage = () => <button type="button" className="button button-small" onClick={() => window.print()}>Print or save as PDF</button>;
/** The copy of a page, for staff who look at it first and for the reader with the address. */
export const PageOutside = ({ seen }: { seen: SeenPage }) => (
  <>
    <article><h1>{seen.title}</h1>{groups(seen.parts).map((g) => (Array.isArray(g) ? <ul key={g[0].id}>{g.map((p) => <li key={p.id}>{p.text}</li>)}</ul> : <Part key={g.id} p={g} />))}</article>
    <footer>Version {seen.n}, <When at={seen.at} />{seen.until ? ` · open until ${dateText(seen.until)}` : ""}</footer>
  </>
);

/** What a reader outside gets. It draws only what `readLink` returns. */
export function SharedPageScreen() {
  const code = useSearchParams().get("link");
  const { links = [], pages } = useShared();
  const m = useMedia();
  const today = useToday();
  const x = links.find((y) => y.code === code);
  const seen = readLink(m, x, pages.find((p) => p.id === x?.pageId), today);
  if (!today) return <main className="reader" aria-busy="true" />;
  return (
    <main className="reader" id="content">
      {seen.open ? (
        <>
          <header><p>Freaks of Nature</p><PrintPage /></header>
          <PageOutside seen={seen} />
        </>
      ) : <article><h1>This page is not open</h1><p>The link ended, was switched off, or is not complete. Ask the person who sent it.</p></article>}
      <p className="reader-note">Preview for staff. This address works only in this browser. People outside need the one from “Get the address”.</p>
    </main>
  );
}
/** Neighbouring list items become one list. */
function groups(parts: SeenPart[]): (SeenPart | SeenPart[])[] {
  const out: (SeenPart | SeenPart[])[] = [];
  for (const p of parts) {
    const last = out.at(-1);
    if (p.type !== "bullet") out.push(p);
    else if (Array.isArray(last)) last.push(p);
    else out.push([p]);
  }
  return out;
}
function Part({ p }: { p: SeenPart }) {
  if (p.file) return <figure><Thumb kind={p.file.kind} src={p.file.picture} /><figcaption>{p.text || p.file.name}{p.file.credit ? <small>{p.file.credit}</small> : null}{p.link ? <FileLink link={p.link}>Download {p.file.name}</FileLink> : null}</figcaption></figure>;
  if (p.type === "heading") return <h2>{p.text}</h2>;
  if (p.type === "divider") return <hr />;
  if (p.type === "table") return <div className="table-scroll" tabIndex={0} role="region" aria-label="Table"><table className="work-table"><tbody>{p.rows.map((r, i) => <tr key={i}>{r.map((c, n) => <td key={n}>{c}</td>)}</tr>)}</tbody></table></div>;
  if (p.type === "todo") return <p><span aria-hidden="true">{p.done ? "☑ " : "☐ "}</span><span className="sr-only">{p.done ? "Done: " : "To do: "}</span>{p.text}</p>;
  if (p.type === "link") return p.link ? <p><FileLink link={p.link}>{p.text || p.link}</FileLink></p> : null;
  return p.text ? <p>{p.text}</p> : null;
}
