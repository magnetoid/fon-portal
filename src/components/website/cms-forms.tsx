"use client";

import { useState } from "react";
import { assetById, versionOf, type Ref } from "@/data/media";
import { isSignedIn } from "@/data/me";
import { useMedia } from "@/data/media-store";
import { isReal, MENU, NEWS, readAnswer, saveDraft, slugOf, type Doc, type EventContent, type Faq, type News, type PageContent, type Post, type SetTime } from "@/data/website";
import { factChoices } from "@/data/website-more";
import { changeWebsite, useWebsite } from "@/data/website-store";
import { useToday } from "@/data/work-store";
import { Area } from "../artists/parts";
import { PickFile, RefLine, Thumb } from "../media/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, SelectField, TextField } from "../work/fields";

/** The files of a page. They are picked in a second window, so they live next to the form and not in it. */
function useFiles(initial: { picture: Ref | null; film?: Ref | null }, scope: string, /** Shared with others. Files are not yet, so such a page has none. */ shared: boolean) {
  const m = useMedia();
  const today = useToday();
  const [files, setFiles] = useState({ picture: initial.picture, film: initial.film ?? null });
  const [picking, setPicking] = useState<"picture" | "film" | "">("");
  const field = (key: "picture" | "film", label: string) => {
    if (shared) return null;
    const r = files[key];
    const a = r && assetById(m, r.assetId);
    return (
      <div className="idea wide stacked">
        {a ? <Thumb v={versionOf(m, r!) ?? a.versions.at(-1)} kind={a.kind} /> : null}
        <div><b>{label}: {a ? a.name : "none"}</b>{a ? <RefLine m={m} r={r!} channel="Website" today={today} /> : null}<div className="inline-actions wrap"><button type="button" className="button button-small" onClick={() => setPicking(key)}>Choose a {key}</button>{a ? <button type="button" className="text-button" onClick={() => setFiles({ ...files, [key]: null })}>Remove<span className="sr-only"> the {key}</span></button> : null}</div></div>
      </div>
    );
  };
  const picker = picking ? <PickFile title={`Choose a ${picking}`} scope={scope || "company"} channel="Website" kinds={picking === "film" ? ["video"] : ["image", "design"]} whole onPick={(r) => setFiles({ ...files, [picking]: r })} onClose={() => setPicking("")} /> : null;
  const alt = (value: string, onChange: (v: string) => void) => (shared ? <p className="quiet">Pictures and films come when files are shared. Until then visitors see a drawing.</p> : <TextField label="What the picture shows, for people who cannot see it" value={value} onChange={onChange} />);
  return { files, field, alt, picker };
}

export function PageForm({ d, onClose }: { d: Doc<PageContent>; onClose: () => void }) {
  const { files, field, alt, picker } = useFiles(d.draft, "company", isSignedIn());
  const site = d.id === "site";
  return (
    <>
      <FormModal title={`Edit ${site ? "the site settings" : d.id === "home" ? "Home" : d.id === "about" ? "About us" : "Relive"}`} saveLabel="Save the draft" initial={d.draft} onClose={onClose} onSave={(r) => changeWebsite((s, act) => saveDraft(s, "pages", d.id, { ...r, ...files }, act))}>
        {(r, set) => (
          <>
            {site ? null : <TextField label="Line above the title" value={r.kicker} onChange={(kicker) => set({ kicker })} />}
            <TextField label={site ? "Name of the site" : "Title"} value={r.title} onChange={(title) => set({ title })} />
            <Area label={site ? "Text at the bottom of every page" : "Text"} rows={site ? 2 : 6} value={r.text} onChange={(text) => set({ text })} />
            {site ? <div className="record-fields two">{MENU.map((x, i) => <TextField key={x} label={`Menu: ${x}`} value={r.menu[i] ?? ""} onChange={(v) => set({ menu: MENU.map((_, j) => (j === i ? v : r.menu[j] ?? "")) })} />)}</div> : null}
            {["home", "about"].includes(d.id) ? <>{field("picture", "Picture")}{alt(r.alt, (alt) => set({ alt }))}</> : null}
            {d.id === "home" ? field("film", "Film behind the title") : null}
          </>
        )}
      </FormModal>
      {picker}
    </>
  );
}

export function PostForm({ d, onClose }: { d: Post; onClose: () => void }) {
  const { files, field, alt, picker } = useFiles(d.draft, d.scope, isReal(d));
  return (
    <>
      <FormModal title={`Edit ${d.draft.title}`} saveLabel="Save the draft" initial={d.draft} onClose={onClose} onSave={(r) => changeWebsite((s, act) => saveDraft(s, "posts", d.id, { ...r, author: r.author?.trim() || undefined, picture: files.picture }, act))}>
        {(r, set) => (
          <>
            <p className="quiet">The title and the text come from the PR workspace.</p>
            {d.releases.length ? null : <TextField label="Address, after /website/blog/" value={r.slug} onChange={(slug) => set({ slug })} />}
            <TextField label="Written by, as visitors see it" value={r.author ?? ""} onChange={(author) => set({ author })} />
            <TextField label="Summary for the list" value={r.summary} onChange={(summary) => set({ summary })} />
            {field("picture", "Picture")}
            {alt(r.alt, (alt) => set({ alt }))}
          </>
        )}
      </FormModal>
      {picker}
    </>
  );
}

const newRow = <T extends { id: string }>(rows: T[], letter: string, row: Omit<T, "id">) => [...rows, { ...row, id: `${letter}${Math.max(0, ...rows.map((x) => Number(x.id.slice(1)) || 0)) + 1}` } as T];
/** Edits an existing event page, or sets up a new one when `onAdd` is given. */
export function EventForm({ d, initial = d!.draft, scope = d!.scope, onAdd, onClose }: { d?: Doc<EventContent>; initial?: EventContent; scope?: string; onAdd?: (c: EventContent, scope: string) => string; onClose: () => void }) {
  const { seasons } = useWebsite();
  const { files, field, alt, picker } = useFiles(initial, scope, d ? isReal(d) : isSignedIn());
  return (
    <>
      <FormModal title={d ? `Edit ${d.draft.name}` : initial.name ? `Set up the page of ${initial.name}` : "Add an event"} saveLabel="Save the draft" initial={initial} onClose={onClose}
        onSave={(r) => { const c = { ...r, ...files }; return onAdd ? onAdd(c, scope) : changeWebsite((s, act) => saveDraft(s, "events", d!.id, c, act)); }}>
        {(r, set) => {
          const setTime = (id: string, change: Partial<SetTime>) => set({ sets: r.sets.map((x) => (x.id === id ? { ...x, ...change } : x)) });
          const setFaq = (id: string, change: Partial<Faq>) => set({ faq: r.faq.map((x) => (x.id === id ? { ...x, ...change } : x)) });
          return (
            <>
              <TextField label="Public name" value={r.name} onChange={(name) => set({ name, ...(d || (r.slug && r.slug !== slugOf(r.name)) ? {} : { slug: slugOf(name) }) })} />
              <Area label="Summary" rows={2} value={r.summary} onChange={(summary) => set({ summary })} />
              <div className="record-fields two">
                {d?.releases.length ? null : <TextField label="Address, after /website/events/" value={r.slug} onChange={(slug) => set({ slug })} />}
                <SelectField label="Season" value={String(r.season)} options={seasons.map((x) => ({ id: String(x.n), label: `Season ${x.n} · ${x.title}` }))} onChange={(n) => set({ season: Number(n) })} />
                <SelectField label="Kind" value={r.kind} options={[{ id: "event", label: "Event" }, { id: "past", label: "Past event" }, { id: "concept", label: "Concept that did not open" }]} onChange={(kind) => set({ kind: kind as EventContent["kind"] })} />
                <TextField label="City" value={r.city} onChange={(city) => set({ city })} />
                <TextField label="Venue" value={r.venue} onChange={(venue) => set({ venue })} />
                <DateField label="First day" value={r.start} onSave={(start) => set({ start })} />
                <DateField label="Last day, if it is another" value={r.end} onSave={(end) => set({ end })} />
                {r.kind === "event" ? <TextField label="Doors open" type="time" value={r.doors} onChange={(doors) => set({ doors })} /> : <TextField label="Month, when the day is not known" value={r.when} onChange={(when) => set({ when })} />}
              </div>
              {r.kind === "event" ? <><SelectField label="What visitors have to know first" value={r.news ?? ""} empty="Goes on as planned" options={NEWS} onChange={(news) => set({ news: (news || undefined) as News | undefined })} />{r.news ? <p className="quiet">{r.news === "sold-out" ? "The page says it is sold out and has no ticket button." : "The page and the assistant say so, without tickets, times or a countdown."} Take this away when it is no longer true.</p> : null}<TextField label="Ticket link of this event" type="url" placeholder="https://" value={r.tickets} onChange={(tickets) => set({ tickets })} /><p className="quiet">Without a link, the page says “Explore events”. The countdown shows only before a real date.</p><Area label="Access and entrance" rows={2} value={r.access} onChange={(access) => set({ access })} /></> : null}
              {field("picture", "Picture")}
              {alt(r.alt, (alt) => set({ alt }))}
              {field("film", "Film behind the title")}
              <h3>Lineup and times</h3>
              {scope ? <p className="quiet">They come from the released timetable. Use “Take the timetable” on the card.</p> : (
                <>
                  {r.sets.map((x, i) => <fieldset key={x.id} className="plain record-fields two stacked"><legend className="sr-only">Set {i + 1}</legend><TextField label="Artist" value={x.artist} onChange={(artist) => setTime(x.id, { artist })} /><TextField label="Stage" value={x.stage} onChange={(stage) => setTime(x.id, { stage })} /><TextField label="Starts, if it is public" type="datetime-local" value={x.start} onChange={(start) => setTime(x.id, { start })} /><TextField label="Ends" type="datetime-local" value={x.end} onChange={(end) => setTime(x.id, { end })} /><button type="button" className="text-button" onClick={() => set({ sets: r.sets.filter((y) => y.id !== x.id) })}>Remove {x.artist || `set ${i + 1}`}</button></fieldset>)}
                  <button type="button" className="button button-small stacked" onClick={() => set({ sets: newRow<SetTime>(r.sets, "s", { artist: "", stage: "", start: "", end: "" }) })}>Add a set</button>
                </>
              )}
              <h3>Questions</h3>
              <p className="quiet">A fact in an answer follows the page. When the time or the ticket link changes, the answer changes with the next version.</p>
              {r.faq.map((x, i) => <fieldset key={x.id} className="plain stacked"><legend className="sr-only">Question {i + 1}</legend><TextField label={`Question ${i + 1}`} value={x.q} onChange={(q) => setFaq(x.id, { q })} /><Area label={`Answer ${i + 1}`} rows={2} value={x.a} onChange={(a) => setFaq(x.id, { a })} /><SelectField label={`Add a fact of this page to answer ${i + 1}`} value="" empty="Choose a fact" options={factChoices(r)} onChange={(id) => id && setFaq(x.id, { a: `${x.a}${x.a && !/\s$/.test(x.a) ? " " : ""}{${id}}` })} />{/\{[a-z]+(:[^{}]+)?\}/.test(x.a) ? <p className="quiet">{readAnswer(x.a, r).missing ? `This page does not have this fact yet: ${readAnswer(x.a, r).missing}.` : `Visitors read: ${readAnswer(x.a, r).text}`}</p> : null}<button type="button" className="text-button" onClick={() => set({ faq: r.faq.filter((y) => y.id !== x.id) })}>Remove question {i + 1}</button></fieldset>)}
              <button type="button" className="button button-small stacked" onClick={() => set({ faq: newRow<Faq>(r.faq, "q", { q: "", a: "" }) })}>Add a question</button>
            </>
          );
        }}
      </FormModal>
      {picker}
    </>
  );
}
