"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useArtists } from "@/data/artists-store";
import { useAllCases } from "@/data/cases-store";
import { downloadFile } from "@/data/csv";
import { usePress } from "@/data/marketing-store";
import { isSignedIn } from "@/data/me";
import { problemWith } from "@/data/media";
import { useMedia } from "@/data/media-store";
import { useProduction } from "@/data/production-store";
import { useAccess } from "@/data/settings-store";
import type { Episode } from "@/data/setup";
import { useScopes, useSetup } from "@/data/setup-store";
import { addEvent, addPost, addRecording, catalogue, changesOf, checkRecording, dateLine, docOf, drift, emptyEvent, freeTexts, fromEpisode, hasPage, isChanged, nameOf, newerText, PAGES, planPost, problemOf, publicSets, publish, published, removeRecording, restore, saveRecording, saveSeason, setOwner, stageOf, takeOffline, takeDetails, takeSets, takeText, type Around, type Doc, type EventContent, type List, type PageContent, type Post, type PostContent, type R, type Recording, type Website } from "@/data/website";
import { compareContent, versionsOf } from "@/data/website-more";
import { changeWebsite, resetWebsite, useWebsite } from "@/data/website-store";
import { CURRENT_PERSON_ID, personName, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { When } from "../cases/parts";
import { ModulePage } from "../module-page";
import { dateText, FileLink, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { EventForm, PageForm, PostForm } from "./cms-forms";
import { EventView } from "./event-view";
import { AboutView, HomeView, PostView, ReliveView } from "./pages";

const FN = "Website CMS";
const LINKS: [string, string, string][] = [["Website CMS", "/website-cms", FN], ["Customer service", "/service", "Customer service"], ["PR workspace", "/press", "PR workspace"], ["Media Library", "/media-library", "Media Library"]];
const VIEWS = [["pages", "Website content"], ["events", "Events"], ["posts", "Blog"], ["archive", "Archive"]] as const;
type AnyDoc = Doc<PageContent> | Doc<EventContent> | Post;

export function useAround(): Around {
  return { media: useMedia(), press: usePress(), names: { bookings: useArtists().bookings, cases: useAllCases() }, today: useToday() };
}

export function WebsiteCms() {
  const s = useWebsite();
  const asked = useSearchParams();
  const today = useToday();
  const [view, setView] = useState<string>(asked.get("view") ?? "events");
  const open = asked.get("open");
  useEffect(() => { if (open) document.querySelector(`[id$="-${CSS.escape(open)}"].panel`)?.scrollIntoView?.({ block: "start" }); }, [open]);
  return (
    <ModulePage module="Website" links={LINKS} needs={FN} title="Website CMS" note="One website for every event. Visitors see only what is published here."
      action={<div className="page-actions"><Link href="/website" className="button button-primary">View website</Link><button type="button" className="button" onClick={() => downloadFile("catalog", "json", "application/json", catalogue(s, today))}>Download the public content</button></div>}
      sample={isSignedIn() ? "What you write is shared with colleagues who may see it, and what you publish is public at once. The samples are in this browser only: visitors see them until the first real page is published. Pictures and films come from the Media Library, and visitors see one only while its permission for the website holds." : "Sample website with invented events, saved in this browser only. Nothing here is on the internet."} resetLabel="Reset website" onReset={resetWebsite}
      resetQuestion={isSignedIn() ? "Bring back the sample website? What you share with others stays, and so does everything that is public." : "Remove your changes to the website and bring back the sample? Files, press and visitor service stay as they are."}>
      <div className="view-tabs" role="group" aria-label="View">{VIEWS.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}</div>
      {view === "pages" ? <Shared /> : view === "posts" ? <Blog /> : view === "archive" ? <Archive /> : <Events />}
    </ModulePage>
  );
}

/* ---------- One page, event or article ---------- */

function Badge({ d }: { d: AnyDoc }) {
  const m = useMedia();
  const [text, colour] = d.live ? (isChanged(d as Doc<PageContent>, m) ? ["Public, with a newer draft", "review"] : [`Public, version ${d.live}`, "done"]) : d.releases.length ? ["Offline", "blocked"] : ["Draft, not public", ""];
  return <span className={`badge badge-${colour}`}>{text}</span>;
}
/** `hints` ask for something, `notes` only explain, and `extra` holds the buttons that one kind of page has. */
function DocCard({ list, d, note, href, hints = [], notes = [], extra, field }: { list: List; d: AnyDoc; note: string; href: string; hints?: string[]; notes?: string[]; extra?: ReactNode; /** Another field next to the owner. */ field?: ReactNode }) {
  const s = useWebsite();
  const a = useAround();
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  const [doing, setDoing] = useState("");
  const [preview, setPreview] = useState(false);
  const [problem, setProblem] = useState("");
  const scope = d.scope || "company";
  const doc = d as Doc<PageContent>;
  const [canEdit, canPublish] = [may(FN, scope, "edit"), may(FN, scope, "approve")];
  const live = published(doc);
  const name = nameOf(list, doc);
  const act = (f: Parameters<typeof changeWebsite>[0]) => { const no = changeWebsite(f); setProblem(no); return no; };
  const broken = live ? problemOf(s, list, doc, live, a) : "";
  const changed = isChanged(doc, a.media);
  const bad = changed ? problemOf(s, list, doc, d.draft as PageContent, a) : "";
  const close = () => setDoing("");
  return (
    <section className="panel stacked" aria-label={name} id={`${list}-${d.id}`}>
      <header><div><h2>{name}</h2><p>{note}</p></div><Badge d={d} /></header>
      {broken ? <p className="returned">The public page has a problem: {broken}</p> : null}
      {hints.map((h) => <p key={h} className="returned">{h}</p>)}
      {live && changed ? <p className="quiet">Not public yet: {changesOf(doc, a.media).join(", ")}.</p> : null}
      {changed && bad && bad !== broken ? <p className="quiet">Before publishing: {bad}</p> : null}
      <div className="view-options">{canEdit ? <SelectField label="Owner" value={d.ownerId} options={OPTIONS.people} onChange={(id) => act((x) => setOwner(x, list, d.id, id))} /> : <p>Owner: {personName(d.ownerId)}</p>}{field}</div>
      {notes.map((n) => <p key={n} className="quiet">{n}</p>)}
      <Problem text={problem} />
      <div className="inline-actions wrap stacked">
        {canPublish && changed ? <button type="button" className="button button-primary" onClick={() => (d.releases.length ? setDoing("publish") : act((x, by) => publish(x, list, d.id, "", a, by)))}>Publish<span className="sr-only"> {name}</span></button> : null}
        {canEdit ? <button type="button" className="button" onClick={() => setDoing("edit")}>Edit<span className="sr-only"> {name}</span></button> : null}
        {extra}
        {d.id === "site" ? null : <button type="button" className="button" aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? "Hide the preview" : "Preview the draft"}</button>}
        {live ? <Link className="button" href={href}>Open the public page</Link> : null}
        {d.releases.length ? <button type="button" className="text-button" onClick={() => setDoing("history")}>History<span className="sr-only"> of {name}</span></button> : null}
        {canPublish && d.live && list !== "pages" ? <button type="button" className="text-button" onClick={() => setDoing("offline")}>Take offline</button> : null}
      </div>
      {preview ? <div className="site site-frame" role="group" aria-label={`Preview of ${name}`}>{list === "events" ? <EventView c={d.draft as EventContent} /> : list === "posts" ? <PostView c={d.draft as PostContent} at={d.releases[0]?.at ?? ""} /> : d.id === "home" ? <HomeView c={d.draft as PageContent} /> : d.id === "about" ? <AboutView c={d.draft as PageContent} /> : <ReliveView c={d.draft as PageContent} />}</div> : null}
      {doing === "edit" ? (list === "events" ? <EventForm d={d as Doc<EventContent>} onClose={close} /> : list === "posts" ? <PostForm d={d as Post} onClose={close} /> : <PageForm d={d as Doc<PageContent>} onClose={close} />) : null}
      {doing === "publish" ? <FormModal title={`Publish ${name}`} saveLabel="Publish" initial={{ note: "" }} onClose={close} onSave={(r) => act((x, by) => publish(x, list, d.id, r.note, a, by))}>{(r, set) => <><p>Changed: {changesOf(doc, a.media).join(", ") || "it is offline now and comes back"}. Visitors see it at once, and the assistant answers from it.</p><TextField label="What changed" value={r.note} onChange={(note) => set({ note })} /></>}</FormModal> : null}
      {doing === "offline" ? <FormModal title={`Take ${name} offline`} saveLabel="Take offline" initial={{ why: "" }} onClose={close} onSave={(r) => act((x, by) => takeOffline(x, list, d.id, r.why, by))}>{(r, set) => <><p>Visitors who have the address see that there is no page. The history stays.</p><TextField label="Why" value={r.why} onChange={(why) => set({ why })} /></>}</FormModal> : null}
      {doing === "history" ? <History list={list} id={d.id} canPublish={canPublish} a={a} onClose={close} /> : null}
    </section>
  );
}
function History({ list, id, canPublish, a, onClose }: { list: List; id: string; canPublish: boolean; a: Around; onClose: () => void }) {
  const d = docOf(useWebsite(), list, id)!;
  const [problem, setProblem] = useState("");
  return (
    <FormModal title={`History of ${nameOf(list, d)}`} saveLabel="Done" initial={{}} onClose={onClose} onSave={() => undefined}>
      {() => (
        <>
          <p>An old version comes back as a new one, after its pictures and names are checked again. The draft stays as it is.</p>
          <ul className="rows">{d.releases.toReversed().map((r) => <li key={r.n}><div><b>Version {r.n}{r.n === d.live ? ", public now" : ""}</b><small>{r.note} · {personName(r.by)}, <When at={r.at} /></small></div>{canPublish && r.n !== d.live ? <button type="button" className="button button-small" onClick={() => setProblem(changeWebsite((s, act) => restore(s, list, id, r.n, a, act)))}>Put back version {r.n}</button> : null}</li>)}</ul>
          <Problem text={problem} />
          <Compare d={d} m={a.media} />
          <h3>Everything that happened</h3>
          <ul className="rows">{d.log.toReversed().map((l, i) => <li key={i}><div><b>{l.text}</b><small>{personName(l.by)}, <When at={l.at} /></small></div></li>)}</ul>
        </>
      )}
    </FormModal>
  );
}

/** The words of two versions, field by field. */
function Compare({ d, m }: { d: Doc<PageContent> | Doc<EventContent> | Post | NonNullable<ReturnType<typeof docOf>>; m: Around["media"] }) {
  const all = versionsOf(d);
  const [from, setFrom] = useState(String(all[2]?.n ?? all.at(-1)!.n));
  const [to, setTo] = useState(String(all[1]?.n ?? 0));
  const pick = (n: string) => all.find((x) => String(x.n) === n) ?? all[0];
  const options = all.map((x) => ({ id: String(x.n), label: x.label }));
  const list = compareContent(pick(from).content, pick(to).content, m);
  return (
    <section aria-label="Compare two versions">
      <h3>Compare two versions</h3>
      <div className="record-fields two"><SelectField label="Older" value={from} options={options} onChange={setFrom} /><SelectField label="Newer" value={to} options={options} onChange={setTo} /></div>
      {from === to ? <p className="quiet">Choose two different versions.</p> : list.length ? (
        <div className="table-scroll stacked" tabIndex={0} role="region" aria-label="Differences"><table className="work-table compared"><thead><tr><th scope="col">What</th><th scope="col">{pick(from).label}</th><th scope="col">{pick(to).label}</th></tr></thead><tbody>{list.map((x) => <tr key={x.label}><th scope="row">{x.label}</th><td>{x.was}</td><td>{x.now}</td></tr>)}</tbody></table></div>
      ) : <p className="quiet">Both say the same.</p>}
    </section>
  );
}

/* ---------- The four views ---------- */

function Shared() {
  const s = useWebsite();
  return <>{PAGES.map(([id, , note]) => <DocCard key={id} list="pages" d={s.pages.find((d) => d.id === id)!} note={note} href={id === "home" || id === "site" ? "/website" : `/website/${id}`} />)}</>;
}

function EventCard({ d, episode }: { d: Doc<EventContent>; episode?: Episode }) {
  const p = useProduction();
  const a = useAround();
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  const [problem, setProblem] = useState("");
  const c = d.draft;
  const sets = d.scope ? publicSets(p, d.scope, a) : null;
  const stage = stageOf(c, a.today);
  return (
    <DocCard list="events" d={d} href={`/website/events/${published(d)?.slug ?? c.slug}`} hints={drift(d, episode, p, a)}
      notes={stage === "event" && sets ? [...(c.from ? [`The draft has timetable version ${c.from}.`] : []), ...sets.held.map((x) => `Not in the lineup yet. ${x}`)] : []}
      note={`${episode ? `${episode.code}, run in the portal` : "Only on the website"} · Season ${c.season} · ${stage === "concept" ? "did not open" : dateLine(c)}`}
      extra={episode && stage === "event" && may(FN, d.scope, "edit") ? <><button type="button" className="button" onClick={() => setProblem(changeWebsite((s, act) => takeDetails(s, d.id, episode, act)))}>Take the details from Setup</button>{sets?.n ? <button type="button" className="button" onClick={() => setProblem(changeWebsite((s, act) => takeSets(s, d.id, p, a, act)))}>Take the timetable, version {sets.n}</button> : null}<Problem text={problem} /></> : null} />
  );
}
function Events() {
  const s = useWebsite();
  const today = useToday();
  const { episodes } = useSetup();
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  const [adding, setAdding] = useState<Episode | "alone" | null>(null);
  const season = s.seasons[0]?.n ?? 1;
  const without = episodes.filter((e) => e.status === "active" && !hasPage(s, e.id));
  const list = s.events.filter((d) => stageOf(d.draft, today) === "event");
  return (
    <>
      <p className="quiet stacked">Every event has its own versions and its own ticket link. The event chosen at the top of the portal changes nothing here.</p>
      {may(FN, "company", "edit") ? <div className="inline-actions wrap stacked"><button type="button" className="button" onClick={() => setAdding("alone")}>Add an event that is only on the website</button></div> : null}
      {without.length ? <section className="panel stacked" aria-label="Events without a page"><h2>Events without a page</h2><ul className="rows">{without.map((e) => <li key={e.id}><div><b>{e.name}</b><small>{e.code}{e.illustrative ? " · an example, do not publish it" : ""}</small></div>{may(FN, e.id, "edit") ? <button type="button" className="button button-small" onClick={() => setAdding(e)}>Set up the page<span className="sr-only"> of {e.name}</span></button> : null}</li>)}</ul></section> : null}
      {list.map((d) => <EventCard key={d.id} d={d} episode={episodes.find((e) => e.id === d.scope)} />)}
      {adding ? <EventForm initial={adding === "alone" ? emptyEvent(season) : fromEpisode(adding, season)} scope={adding === "alone" ? "" : adding.id} onAdd={(c, scope) => changeWebsite((x, act) => addEvent(x, scope, c, CURRENT_PERSON_ID, act))} onClose={() => setAdding(null)} /> : null}
    </>
  );
}

function Blog() {
  const s = useWebsite();
  const press = usePress();
  const scopes = useScopes();
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  const [adding, setAdding] = useState(false);
  const free = freeTexts(s, press).filter((r) => may(FN, r.scope, "edit"));
  return (
    <>
      <p className="quiet stacked">Articles are written and approved in the <Link href="/press">PR workspace</Link>. Here they get an address, a picture and a place on the website.</p>
      {free.length ? <button type="button" className="button stacked" onClick={() => setAdding(true)}>Add an issued article</button> : null}
      {s.posts.map((d) => { const n = newerText(d, press); return <DocCard key={d.id} list="posts" d={d} note={`${scopeLabel(scopes, d.scope)} · text version ${d.draft.issue}${d.draft.author ? ` · by ${d.draft.author}` : ""}`} field={d.releases.length ? null : may(FN, d.scope, "edit") ? <DateField label="Planned day" value={d.plannedAt ?? null} onSave={(day) => changeWebsite((x) => planPost(x, d.id, day))} /> : d.plannedAt ? <p>Planned for {dateText(d.plannedAt)}</p> : null} href={`/website/blog/${d.draft.slug}`} hints={n ? [`The PR workspace has version ${n} of the text.`] : []} extra={n && may(FN, d.scope, "edit") ? <button type="button" className="button" onClick={() => changeWebsite((x, act) => takeText(x, press, d.id, act))}>Take version {n} of the text</button> : null} />; })}
      {s.posts.length ? null : <p className="empty">No articles yet.</p>}
      {adding ? <FormModal title="Add an article" initial={{ id: "" }} onClose={() => setAdding(false)} onSave={(r) => changeWebsite((x, act) => addPost(x, press, r.id, act))}>{(r, set) => <SelectField label="Issued text" value={r.id} empty="Choose" options={free.map((x) => ({ id: x.id, label: x.issues.at(-1)!.title }))} onChange={(id) => set({ id })} />}</FormModal> : null}
    </>
  );
}

function Archive() {
  const s = useWebsite();
  const today = useToday();
  const { episodes } = useSetup();
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  const [canEdit, canPublish] = [may(FN, "company", "edit"), may(FN, "company", "approve")];
  const [season, setSeason] = useState<{ n: number | null; title: string } | null>(null);
  const [doing, setDoing] = useState("");
  const [recording, setRecording] = useState<Pick<Recording, "id" | "eventId" | "artist" | "link" | "ownerId"> | null>(null);
  const list = s.events.filter((d) => stageOf(d.draft, today) !== "event").toSorted((a, b) => b.draft.season - a.draft.season);
  const past = list.filter((d) => stageOf(d.draft, today) === "past");
  return (
    <>
      <div className="two-columns stacked">
        <section className="panel" aria-label="Seasons">
          <header><div><h2>Seasons</h2><p>A new title is public at once.</p></div>{canPublish ? <button type="button" className="button button-small" onClick={() => setSeason({ n: (s.seasons[0]?.n ?? 0) + 1, title: "" })}>Add a season</button> : null}</header>
          <ul className="rows">{s.seasons.map((x) => <li key={x.n}><div><b>Season {x.n}</b><small>{x.title} · {s.events.filter((d) => d.draft.season === x.n).length} events</small></div>{canPublish ? <button type="button" className="text-button" onClick={() => setSeason(x)}>Rename<span className="sr-only"> season {x.n}</span></button> : null}</li>)}</ul>
        </section>
        <section className="panel" aria-label="Recordings">
          <header><div><h2>Recordings</h2><p>Relive shows them after a check, while the page of the event is public.</p></div>{canEdit ? <button type="button" className="button button-small" onClick={() => setRecording({ id: "", eventId: "", artist: "", link: "", ownerId: CURRENT_PERSON_ID })}>Add a recording</button> : null}</header>
          {s.recordings.length ? <ul className="rows">{s.recordings.map((r) => { const d = s.events.find((x) => x.id === r.eventId); return (
            <li key={r.id}><div><b><FileLink link={r.link}>{r.artist}</FileLink></b><small>{d?.draft.name}{r.verified ? <> · checked by {personName(r.verified.by)}, <When at={r.verified.at} /></> : ""}{r.verified && d && !d.live ? " · hidden, the event page is not public" : ""}</small></div>
              {r.verified ? null : canPublish ? <button type="button" className="button button-small" onClick={() => changeWebsite((x, act) => checkRecording(x, r.id, act))}>It is right<span className="sr-only">, {r.artist}</span></button> : <span className="badge badge-review">Not checked</span>}
              {canEdit ? <button type="button" className="text-button" onClick={() => setRecording(r)}>Edit<span className="sr-only"> the recording of {r.artist}</span></button> : null}
              {canEdit ? <button type="button" className="text-button" onClick={() => window.confirm(`Remove the recording of ${r.artist}? The film itself stays where it is.`) && changeWebsite((x) => removeRecording(x, r.id))}>Remove<span className="sr-only"> {r.artist}</span></button> : null}</li>); })}</ul> : <p className="quiet">None yet.</p>}
        </section>
      </div>
      {canEdit ? <button type="button" className="button stacked" onClick={() => setDoing("event")}>Add a past event</button> : null}
      {list.map((d) => <EventCard key={d.id} d={d} episode={episodes.find((e) => e.id === d.scope)} />)}
      {season ? <FormModal title={s.seasons.some((x) => x.n === season.n) ? `Rename season ${season.n}` : "Add a season"} initial={season} onClose={() => setSeason(null)} onSave={(r) => changeWebsite((x, act) => saveSeason(x, r.n, r.title, act))}>{(r, set) => <div className="record-fields two">{s.seasons.some((x) => x.n === season.n) ? null : <NumberField label="Number" min={1} value={r.n} onChange={(n) => set({ n })} />}<TextField label="Title" value={r.title} onChange={(title) => set({ title })} /></div>}</FormModal> : null}
      {doing === "event" ? <EventForm initial={{ ...emptyEvent(s.seasons.at(-1)?.n ?? 1), kind: "past" }} scope="" onAdd={(c, scope) => changeWebsite((x, act) => addEvent(x, scope, c, CURRENT_PERSON_ID, act))} onClose={() => setDoing("")} /> : null}
      {recording ? <FormModal title={recording.id ? `Edit the recording of ${recording.artist}` : "Add a recording"} initial={{ eventId: recording.eventId, artist: recording.artist, link: recording.link, ownerId: recording.ownerId }} onClose={() => setRecording(null)} onSave={(r) => changeWebsite((x): R => (recording.id ? saveRecording(x, recording.id, r, today) : addRecording(x, r, today)))}>{(r, set) => <>{recording.id ? <p>Another link, artist or event has to be checked again before visitors see it.</p> : null}<SelectField label="Event" value={r.eventId} empty="Choose" options={past.map((d) => ({ id: d.id, label: d.draft.name }))} onChange={(eventId) => set({ eventId })} /><TextField label="Who plays" value={r.artist} onChange={(artist) => set({ artist })} /><TextField label="Link to the recording" type="url" placeholder="https://" value={r.link} onChange={(link) => set({ link })} /><SelectField label="Who checks it" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /></>}</FormModal> : null}
    </>
  );
}
