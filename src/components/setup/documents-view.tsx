"use client";

import { useState } from "react";
import { embedOf, isFigma } from "@/data/embed";
import { ownerOr, mayRun } from "@/data/me";
import { fieldLabel, fieldsIn, FIGMA_TEMPLATES, nextTemplate, templatesFor, wordingOf, type DraftDocument, type Stationery, type Template } from "@/data/setup";
import { saveFigma, saveLetterhead, saveSetup, useSetup } from "@/data/setup-store";
import { isBuiltIn } from "@/data/shared-setup";
import { fillIn } from "@/data/settings";
import { CURRENT_PERSON_ID, personName, safeLink } from "@/data/work";
import { When } from "../cases/parts";
import { PrintButton } from "../print-button";
import { Embed } from "../shared/embed";
import { FormModal } from "../settings/form-modal";
import { OPTIONS, SelectField, TextField } from "../work/fields";
import { useEpisode } from "./episode-parts";
import { LogoField } from "./logo-field";

const PAGES = [{ id: "of", label: "Page 1 of 2" }, { id: "number", label: "Page 1" }, { id: "none", label: "No page number" }];

export function Sheet({ id, stationery: s, body, values = {}, signers = [] }: { id?: string; stationery: Stationery; body: string; values?: Record<string, string>; signers?: string[] }) {
  const filled = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim()));
  return (
    <article id={id} className="sheet" aria-label="Preview">
      <header>{s.logo ? <img className="sheet-logo" src={s.logo} alt="" /> : null}<b>{s.company}</b><small>{[s.identity, s.header].filter(Boolean).join(" · ")}</small></header>
      <p>{fillIn(body, filled)}</p>
      {signers.length ? <div className="sheet-signers">{signers.map((x, i) => <div key={`${i} ${x}`}>{fillIn(x, filled)}<br />Name, date and signature</div>)}</div> : null}
      <footer><span>{s.footer}</span><span>{s.pages === "none" ? "" : PAGES.find((p) => p.id === s.pages)?.label}</span></footer>
    </article>
  );
}

export function DocumentsView() {
  const { stationery, templates, documents } = useSetup();
  const { episode } = useEpisode();
  const [editing, setEditing] = useState<{ kind: "stationery" } | { kind: "template"; item: Template } | { kind: "document"; item: DraftDocument } | null>(null);
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = templatesFor(templates, episode.id).filter((t) => words.every((w) => `${t.name} ${t.type} ${t.ownerId ? personName(t.ownerId) : ""} ${t.body}`.toLowerCase().includes(w)));
  const places = [{ id: "company", label: "Every event" }, { id: episode.id, label: episode.name }].filter((x) => mayRun(x.id));
  const mine = documents.filter((d) => d.scope === episode.id);
  const close = () => setEditing(null);

  function use(t: Template) {
    const known: Record<string, string> = { company: stationery.company, event: episode.name, date: episode.date ?? "" };
    setEditing({ kind: "document", item: {
      id: crypto.randomUUID(), scope: episode.id, title: `${t.type}: ${episode.name}`, templateId: t.id, templateVersion: t.version, body: t.body, signers: t.signers, stationery, version: 0,
      values: Object.fromEntries(fieldsIn(wordingOf(t)).map((f) => [f, known[f] ?? ""])),
    } });
  }
  function saveTemplate(t: Template): string | void {
    const next = nextTemplate(templates.find((x) => x.id === t.id), t, { by: CURRENT_PERSON_ID, at: new Date().toISOString() });
    if (typeof next === "string") return next;
    saveSetup("templates", next);
  }

  return (
    <>
      <section className="panel">
        <h2>Drafts for {episode.name}</h2>
        <p>A draft keeps the wording and letterhead it started with, even when the template changes. Nothing is signed or sent.</p>
        {mine.length ? (
          <ul className="rows">
            {mine.map((d) => {
              const open = fieldsIn(wordingOf(d)).filter((f) => !d.values[f]?.trim()).length;
              return <li key={d.id}><div><b>{d.title}</b><small>Version {d.version} · from template version {d.templateVersion}</small></div><span className="badge">{open ? `${open} blank` : "Filled in"}</span><button type="button" className="button button-small" aria-label={`Edit ${d.title}`} onClick={() => setEditing({ kind: "document", item: d })}>Edit</button></li>;
            })}
          </ul>
        ) : <p className="empty">No drafts yet. Choose a template below.</p>}
      </section>
      <section className="panel">
        <header>
          <div><h2>Templates</h2><p>Changing a template affects new documents only.</p></div>
          {places.length ? <button type="button" className="button" onClick={() => setEditing({ kind: "template", item: { id: crypto.randomUUID(), name: "", type: "", body: "", version: 0, scope: places[0].id, ownerId: ownerOr("creative-lead") } })}>New template</button> : null}
        </header>
        <TextField label="Search templates" type="search" value={query} onChange={setQuery} />
        {shown.length ? null : <p className="empty stacked">No template has these words.</p>}
        <ul className="rows">
          {shown.map((t) => (
            <li key={t.id}>
              <div><b>{t.name}</b><small>{t.type} · version {t.version} · {t.scope && t.scope !== "company" ? episode.name : "every event"}{t.ownerId ? ` · ${personName(t.ownerId)}` : ""}</small></div>
              {mayRun(t.scope ?? "company") ? <button type="button" className="button button-small" aria-label={`Edit ${t.name}`} onClick={() => setEditing({ kind: "template", item: t })}>Edit</button> : null}
              {places.length ? <button type="button" className="button button-small" aria-label={`Copy ${t.name}`} onClick={() => setEditing({ kind: "template", item: { ...t, id: crypto.randomUUID(), name: `${t.name} (copy)`, version: 0, past: undefined, scope: places.some((x) => x.id === (t.scope ?? "company")) ? t.scope ?? "company" : places[0].id, ownerId: ownerOr("creative-lead") } })}>Copy</button> : null}
              <button type="button" className="button button-small button-primary" aria-label={`Use ${t.name}`} onClick={() => use(t)}>Use</button>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel">
        <header>
          <div><h2>Letterhead</h2><p>Used by every new document.</p></div>
          {mayRun("company") ? <button type="button" className="button" onClick={() => setEditing({ kind: "stationery" })}>Edit letterhead</button> : null}
        </header>
        <Sheet stationery={stationery} body="Your text goes here." />
      </section>

      {editing?.kind === "stationery" ? (
        <FormModal title="Letterhead" initial={stationery} saveLabel="Save letterhead" onClose={close} onSave={(s) => (s.company.trim() ? saveLetterhead(s) : "Enter the company name.")}>
          {(s, set) => (
            <>
              <div className="record-fields">
                <TextField label="Company name" value={s.company} onChange={(company) => set({ company })} />
                <TextField label="Line under the name" value={s.identity} onChange={(identity) => set({ identity })} />
                <TextField label="Header" value={s.header} onChange={(header) => set({ header })} />
                <TextField label="Footer" value={s.footer} onChange={(footer) => set({ footer })} />
                <SelectField label="Page numbers" value={s.pages} options={PAGES} onChange={(v) => set({ pages: v as Stationery["pages"] })} />
              </div>
              <LogoField logo={s.logo} onChange={(logo) => set({ logo })} />
              <Sheet stationery={s} body="Your text goes here." />
            </>
          )}
        </FormModal>
      ) : null}
      {editing?.kind === "template" ? (
        <FormModal title={editing.item.name || "New template"} initial={editing.item} saveLabel="Save template" onClose={close} onSave={saveTemplate}>
          {(t, set) => (
            <>
              <div className="record-fields two">
                <TextField label="Name" value={t.name} onChange={(name) => set({ name })} />
                <TextField label="Document type" value={t.type} onChange={(type) => set({ type })} />
                {isBuiltIn(t.id) ? null : <SelectField label="For" value={t.scope ?? "company"} options={places} onChange={(scope) => set({ scope })} />}
                <SelectField label="Owner" value={t.ownerId ?? ""} empty="Nobody yet" options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
              </div>
              <label className="field stacked"><span>Text</span><textarea rows={12} value={t.body} onChange={(e) => set({ body: e.target.value })} /></label>
              <label className="field stacked"><span>Lines to sign, one for each person</span><textarea rows={2} placeholder={"For {{company}}"} value={(t.signers ?? []).join("\n")} onChange={(e) => set({ signers: e.target.value ? e.target.value.split("\n") : [] })} /></label>
              <p className="quiet">Write a blank to fill in as {"{{fee}}"}. Blanks in this text: {fieldsIn(wordingOf(t)).map(fieldLabel).join(", ") || "none"}.</p>
              {t.past?.length ? <details><summary>Earlier versions ({t.past.length})</summary>{t.past.toReversed().map((p) => <div key={p.version} className="revision stacked"><p><b>Version {p.version}</b> <small>{p.name} · replaced by {personName(p.by)}, <When at={p.at} /></small></p><p>{p.body}</p>{p.signers?.length ? <p>To sign: {p.signers.join(", ")}</p> : null}<button type="button" className="button button-small" onClick={() => set({ name: p.name, type: p.type, body: p.body, signers: p.signers })}>Use the text of version {p.version}</button></div>)}</details> : null}
            </>
          )}
        </FormModal>
      ) : null}
      {editing?.kind === "document" ? (
        <FormModal title={editing.item.title} initial={editing.item} saveLabel="Save draft" onClose={close} onSave={(d) => (d.title.trim() ? saveSetup("documents", { ...d, version: d.version + 1 }) : "Enter a title.")}>
          {(d, set) => {
            const open = fieldsIn(wordingOf(d)).filter((f) => !d.values[f]?.trim());
            return (
              <>
                <TextField label="Title" value={d.title} onChange={(title) => set({ title })} />
                <div className="record-fields two stacked">
                  {fieldsIn(wordingOf(d)).map((f) => <TextField key={f} label={fieldLabel(f)} value={d.values[f] ?? ""} onChange={(v) => set({ values: { ...d.values, [f]: v } })} />)}
                </div>
                {open.length ? <p className="quiet stacked" role="status">Still blank: {open.map(fieldLabel).join(", ")}.</p> : null}
                <Sheet id="draft-on-paper" stationery={d.stationery} body={d.body} values={d.values} signers={d.signers} />
                <p className="stacked"><PrintButton target="draft-on-paper" about="Draft, not signed" /></p>
              </>
            );
          }}
        </FormModal>
      ) : null}
    </>
  );
}

export function FigmaView() {
  const { figma } = useSetup();
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <section className="panel">
      <p>Links to the design files. The portal does not change anything in Figma.</p>
      <ul className="rows">
        {FIGMA_TEMPLATES.map((t) => (
          <li key={t.id} className="figma-template">
            <div><b>{t.name}</b><small>{t.use}</small></div>
            {figma[t.id] ? null : <span className="badge">No link yet</span>}
            {mayRun("company") ? <button type="button" className="button button-small" aria-label={`Edit the link for ${t.name}`} onClick={() => setEditing(t.id)}>Edit link</button> : null}
            {figma[t.id] ? <Embed url={figma[t.id]} name={embedOf(figma[t.id])?.name || t.name} size="small" /> : null}
          </li>
        ))}
      </ul>
      {editing ? (
        <FormModal title={FIGMA_TEMPLATES.find((t) => t.id === editing)!.name} initial={{ url: figma[editing] ?? "" }} saveLabel="Save link" onClose={() => setEditing(null)} onSave={({ url }) => {
          const link = safeLink(url);
          if (url.trim() && (!link || !isFigma(link))) return "Enter a full https://www.figma.com address.";
          saveFigma(editing, link ?? "");
        }}>
          {({ url }, set) => <TextField label="Figma address" type="url" placeholder="https://www.figma.com/…" value={url} onChange={(v) => set({ url: v })} />}
        </FormModal>
      ) : null}
    </section>
  );
}
