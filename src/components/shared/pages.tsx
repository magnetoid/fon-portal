"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { embedOf, linkCaption, PREVIEW_SIZES, type PreviewSize } from "@/data/embed";
import { rememberRecord } from "@/data/last-opened-store";
import { MODULE_NAMES } from "@/data/settings";
import { blockMenu, findPages, isWritten, moveBlock, newBlock, nextType, PAGE_TEMPLATES, threadsOf, type Block, type BlockType, type Page } from "@/data/shared";
import { removePage, saveShared, useShared } from "@/data/shared-store";
import { isSignedIn, mayRemove } from "@/data/me";
import { usePlaces } from "@/data/setup-store";
import { formatDate, safeLink, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { assetById, versionOf } from "@/data/media";
import { useMedia } from "@/data/media-store";
import { LibraryBlock, PickForPage } from "../media/in-place";
import { useWorkspace } from "../workspace";
import { InlineText, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { Embed } from "./embed";
import { PageComments, type About } from "./page-comments";
import { PageSharing } from "./page-share";
import { usePickList } from "./pick-list";
import { SharedNote } from "./sample-shared";

const modules = MODULE_NAMES.map((m) => ({ id: m, label: m }));
const pageHref = (id: string) => `/pages?page=${encodeURIComponent(id)}`;

export function PagesScreen() {
  const { pages } = useShared();
  const { episodeId } = useWorkspace();
  const scopes = usePlaces();
  const router = useRouter();
  const asked = useSearchParams().get("page");
  const [query, setQuery] = useState("");
  const [module, setModule] = useState("");
  const found = findPages(pages, { episodeId, module, query }).sort((a, b) => a.title.localeCompare(b.title));
  const page = pages.find((p) => p.id === asked);
  const opened = page?.id;
  useEffect(() => { if (opened) rememberRecord("page", opened); }, [opened]);

  function add(templateId: string) {
    const template = PAGE_TEMPLATES.find((t) => t.id === templateId)!;
    const id = crypto.randomUUID();
    saveShared("pages", {
      id, title: templateId === "blank" ? "Untitled page" : template.name, scope: scopes.some((s) => s.id === episodeId) ? episodeId : "company", module, updatedAt: new Date().toISOString(),
      blocks: template.blocks.map(([type, text]) => newBlock(type, text)),
    });
    router.push(pageHref(id));
  }
  return (
    <div className="work">
      <div className="page-heading"><h1>Pages &amp; guides</h1></div>
      <div className="notebook">
        <aside className="panel" aria-label="Pages">
          <TextField label="Search pages" type="search" placeholder="Title or content" value={query} onChange={setQuery} />
          <SelectField label="Module" value={module} empty="All modules" options={modules} onChange={setModule} />
          <nav aria-label="Pages">
            {found.map((p) => <Link key={p.id} href={pageHref(p.id)} aria-current={p.id === page?.id ? "page" : undefined}>{p.title}<small>{scopeLabel(scopes, p.scope)}</small></Link>)}
          </nav>
          {found.length ? null : <p className="quiet">No pages match.</p>}
          <div className="new-page">
            <b>New page</b>
            {PAGE_TEMPLATES.map((t) => <button key={t.id} type="button" className="button button-small" onClick={() => add(t.id)}>{t.name}</button>)}
          </div>
        </aside>
        {page ? <Editor key={page.id} page={page} onDeleted={() => router.push("/pages")} /> : (
          <section className="panel"><h2>{asked ? "This page is not available" : "Choose a page"}</h2><p>{asked ? (isSignedIn() ? "It may have been deleted, or it belongs to an event that is not yours." : "It may have been deleted, or the link belongs to another browser.") : "Or start a new one from the list of pages."}</p></section>
        )}
      </div>
      <SharedNote shared="Sample pages, comments on them and links for people outside stay in this browser only. Everything else is shared with the staff of its event, and company pages with all staff.">Sample pages, saved in this browser only.</SharedNote>
    </div>
  );
}

function Editor({ page, onDeleted }: { page: Page; onDeleted: () => void }) {
  const scopes = usePlaces();
  const today = useToday();
  const root = useRef<HTMLDivElement>(null);
  const focusNext = useRef("");
  const [about, setAbout] = useState<About>({ blockId: null, ask: 0 });
  const threads = threadsOf(useShared().comments ?? [], page);
  const openOn = (id: string) => threads.filter((t) => t.root.blockId === id && !t.root.resolved).length;
  const [removed, setRemoved] = useState<{ block: Block; index: number } | null>(null);
  const save = (change: Partial<Page>) => saveShared("pages", { ...page, ...change, updatedAt: new Date().toISOString() });
  const setBlocks = (blocks: Block[]) => save({ blocks });
  const change = (id: string, patch: Partial<Block>) => setBlocks(page.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  useEffect(() => {
    if (!focusNext.current) return;
    const box = root.current?.querySelector<HTMLElement>(`[data-block="${focusNext.current}"] :is(textarea, input:not([type=checkbox]))`);
    focusNext.current = "";
    box?.focus();
  });

  function insert(after: number, type: BlockType) {
    const block = newBlock(type);
    focusNext.current = block.id;
    setBlocks(page.blocks.toSpliced(after + 1, 0, block));
  }
  function remove(index: number) {
    const block = page.blocks[index];
    const rest = page.blocks.toSpliced(index, 1);
    if (block.text || block.url || block.assetId || block.rows) setRemoved({ block, index });
    const next = rest.length ? rest : [newBlock()];
    focusNext.current = next[Math.max(0, index - 1)].id;
    setBlocks(next);
  }
  /** Turns the block into the chosen kind, and gives a block without text a line below it. */
  function turnInto(index: number, type: BlockType) {
    const old = page.blocks[index];
    const block: Block = { ...newBlock(type), id: old.id };
    const below = type === "divider" && index === page.blocks.length - 1 ? [newBlock()] : [];
    focusNext.current = below[0]?.id ?? old.id;
    setBlocks(page.blocks.toSpliced(index, 1, block, ...below));
  }

  return (
    <article className="panel paper" ref={root}>
      <header className="paper-bar">
        <SelectField label="Episode" value={page.scope} options={scopes} onChange={(scope) => save({ scope })} />
        <SelectField label="Module" value={page.module} empty="None" options={modules} onChange={(module) => save({ module })} />
        <span className="inline-actions">
          <button type="button" className="button button-small" onClick={() => window.print()}>Print or save as PDF</button>
          {mayRemove(page) ? <button type="button" className="text-button" onClick={() => { if (window.confirm(`Delete “${page.title}” and its comments? Links to it stop working.`)) { removePage(page.id); onDeleted(); } }}>Delete page</button> : null}
        </span>
      </header>
      <h1 className="sr-only">{page.title}</h1>
      <div className="paper-title"><InlineText label="Page title" required value={page.title} onSave={(title) => save({ title })} /></div>
      <div className="blocks">
        {page.blocks.map((block, i) => (
          <div key={block.id} data-block={block.id} className={`line line-${block.type}${openOn(block.id) ? " has-comments" : ""}`}>
            <BlockEditor scope={page.scope} block={block} first={i === 0} onChange={(patch) => change(block.id, patch)} onEnter={() => insert(i, nextType(block.type))} onTurn={(type) => turnInto(i, type)} onEmptyDelete={() => (block.type === "text" ? page.blocks.length > 1 && remove(i) : turnInto(i, "text"))} />
            <span className="block-tools" onMouseDown={(e) => e.preventDefault() /* the line keeps the focus, so its tools stay */}>
              <button type="button" className="comment-tool" aria-label={openOn(block.id) ? `Comment, ${openOn(block.id)} open` : "Comment"} onClick={() => setAbout((x) => ({ blockId: block.id, ask: x.ask + 1 }))}>💬{openOn(block.id) || ""}</button>
              <button type="button" aria-label="Move up" disabled={!i} onClick={() => setBlocks(moveBlock(page.blocks, block.id, -1))}>↑</button>
              <button type="button" aria-label="Move down" disabled={i === page.blocks.length - 1} onClick={() => setBlocks(moveBlock(page.blocks, block.id, 1))}>↓</button>
              <button type="button" aria-label="Delete block" onClick={() => remove(i)}>×</button>
            </span>
          </div>
        ))}
      </div>
      <button type="button" className="text-button add-block" onClick={() => insert(page.blocks.length - 1, "text")}>Add a line</button>
      {removed ? <p role="status" className="save-bar"><b>Block deleted.</b><button type="button" className="button button-small" onClick={() => { setBlocks(page.blocks.toSpliced(removed.index, 0, removed.block)); setRemoved(null); }}>Undo</button></p> : null}
      <p className="quiet paper-foot">Last changed {today ? formatDate(page.updatedAt.slice(0, 10), today) : ""}. Type / at the start of an empty line for more.</p>
      <PageComments page={page} threads={threads} about={about} onAbout={(blockId) => setAbout({ blockId, ask: 0 })} />
      <PageSharing page={page} />
      <PrintCopy page={page} place={scopeLabel(scopes, page.scope)} />
    </article>
  );
}

function BlockEditor({ scope, block: b, first, onChange, onEnter, onTurn, onEmptyDelete }: { scope: string; block: Block; first: boolean; onChange: (patch: Partial<Block>) => void; onEnter: () => void; onTurn: (type: BlockType) => void; onEmptyDelete: () => void }) {
  const menu = usePickList("Insert", isWritten(b.type) ? blockMenu(b.text) : [], (id) => onTurn(id as BlockType));
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (menu.onKey(event) || event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!b.text && b.type !== "text") onTurn("text");
      else onEnter();
    } else if (event.key === "Backspace" && !b.text) {
      event.preventDefault();
      onEmptyDelete();
    }
  }
  if (b.type === "divider") return <hr />;
  if (b.type === "table") return <TableBlock rows={b.rows ?? [[""]]} onChange={(rows) => onChange({ rows })} />;
  if (b.assetId) return <LibraryBlock block={b} onChange={onChange} />;
  if (b.type === "image" || b.type === "link") return <LinkedBlock scope={scope} block={b} onChange={onChange} />;
  return (
    <>
      {b.type === "bullet" ? <span aria-hidden="true" className="mark">•</span> : b.type === "todo" ? <input type="checkbox" aria-label={b.text || "Checklist item"} checked={!!b.done} onChange={(e) => onChange({ done: e.target.checked })} /> : null}
      <span className="writer">
        <textarea rows={1} aria-label={{ text: "Text", heading: "Heading", bullet: "List item", todo: "Checklist text" }[b.type]} placeholder={b.type === "heading" ? "Heading" : first ? "Write, or type / for more" : ""} value={b.text} onKeyDown={onKeyDown} onChange={(e) => { menu.reopen(); onChange({ text: e.target.value }); }} />
        {menu.list}
      </span>
    </>
  );
}

function TableBlock({ rows, onChange }: { rows: string[][]; onChange: (rows: string[][]) => void }) {
  return (
    <div className="table-block">
      <table>
        <tbody>{rows.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c}><input aria-label={`Row ${r + 1}, column ${c + 1}`} value={cell} onChange={(e) => onChange(rows.with(r, row.with(c, e.target.value)))} /></td>)}</tr>)}</tbody>
      </table>
      <div className="inline-actions">
        <button type="button" className="text-button" onClick={() => onChange([...rows, rows[0].map(() => "")])}>Add row</button>
        <button type="button" className="text-button" onClick={() => onChange(rows.map((r) => [...r, ""]))}>Add column</button>
        <button type="button" className="text-button" disabled={rows.length < 2} onClick={() => (rows.at(-1)!.every((c) => !c) || window.confirm("Remove the last row and its text?")) && onChange(rows.slice(0, -1))}>Remove row</button>
        <button type="button" className="text-button" disabled={rows[0].length < 2} onClick={() => (rows.every((r) => !r.at(-1)) || window.confirm("Remove the last column and its text?")) && onChange(rows.map((r) => r.slice(0, -1)))}>Remove column</button>
      </div>
    </div>
  );
}

function LinkedBlock({ scope, block: b, onChange }: { scope: string; block: Block; onChange: (patch: Partial<Block>) => void }) {
  const url = safeLink(b.url ?? "");
  const [failed, setFailed] = useState("");
  return (
    <div className="linked-block">
      {url && b.type === "image" && failed !== url ? <img src={url} alt={b.text} referrerPolicy="no-referrer" onError={() => setFailed(url)} /> : null}
      {url && b.type === "image" && failed === url ? <a href={url} target="_blank" rel="noreferrer"><small>The image could not be shown</small> {b.text || url}</a> : null}
      {url && b.type === "link" ? <Embed url={url} name={b.text} size={b.preview} /> : null}
      <div className="entry-row">
        <FileField label={b.type === "image" ? "Image address" : "Address"} value={b.url ?? ""} onChange={(v) => onChange({ url: v })} />
        <TextField label={b.type === "image" ? "What the image shows" : "Name"} value={b.text} onChange={(text) => onChange({ text })} />
        {b.type === "link" && embedOf(b.url ?? "") ? <SelectField label="Preview" value={b.preview ?? ""} options={PREVIEW_SIZES} onChange={(v) => onChange({ preview: (v || undefined) as PreviewSize | undefined })} /> : null}
      </div>
      <PickForPage scope={scope} image={b.type === "image"} onChange={onChange} />
      {b.url && !url ? <p className="field-error">Enter a full https:// address.</p> : null}
    </div>
  );
}

/** What goes on paper: plain text instead of boxes, and captions for files that cannot be printed. */
function PrintCopy({ page, place }: { page: Page; place: string }) {
  const m = useMedia();
  return (
    <div className="print-copy" aria-hidden="true">
      <h1>{page.title}</h1>
      {page.blocks.map((b) => {
        const url = safeLink(b.url ?? "");
        if (b.type === "heading") return <h2 key={b.id}>{b.text}</h2>;
        if (b.type === "divider") return <hr key={b.id} />;
        if (b.type === "table") return <table key={b.id}><tbody>{b.rows?.map((r, i) => <tr key={i}>{r.map((c, n) => <td key={n}>{c}</td>)}</tr>)}</tbody></table>;
        if (b.assetId) return <p key={b.id}>{b.text} ({assetById(m, b.assetId)?.name ?? "File"}, version {versionOf(m, { assetId: b.assetId, pin: b.pin ?? null })?.n ?? "none"})</p>;
        if (b.type === "link") return <p key={b.id}>{linkCaption(b.url ?? "", b.text)}</p>;
        if (b.type === "image") return <p key={b.id}>{b.text} {url ? `(${url})` : ""}</p>;
        return <p key={b.id}>{b.type === "bullet" ? "• " : b.type === "todo" ? (b.done ? "☑ " : "☐ ") : ""}{b.text}</p>;
      })}
      <footer>{place} · Last changed {page.updatedAt.slice(0, 16).replace("T", " ")} UTC</footer>
    </div>
  );
}
