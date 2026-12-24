"use client";

import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ordersOf } from "@/data/credit";
import { useFinance } from "@/data/finance-store";
import { secretIn } from "@/data/marketing";
import { changeService, useService } from "@/data/marketing-store";
import { ask, assign, checkOrder, close, INBOXES, isOpenNow, needsPerson, queueOf, removeExample, reopen, reply, saveExample, saveHours, setEvent, type Conversation, type Example } from "@/data/service";
import { isPublic } from "@/data/settings";
import { saveRecord, useAccess, useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { siteFacts } from "@/data/website";
import { useWebsite } from "@/data/website-store";
import { useToday } from "@/data/work-store";
import { CURRENT_PERSON_ID, inEpisode, personName, scopeLabel } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { MarketingPage, nowIso, useMarketingData } from "./parts";

const FN = "Customer service";
const QUEUES = [["new", "Nobody has it"], ["mine", "Being answered"], ["waiting", "Waiting for the guest"], ["assistant", "Answered by the assistant"], ["closed", "Closed"], ["all", "All"]] as const;

export function ServiceScreen() {
  const d = useMarketingData(FN);
  const s = useService();
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const asked = useSearchParams().get("conversation") ?? "";
  const [open, setOpen] = useState(asked);
  const [picked, setQueue] = useState("");
  const [inbox, setInbox] = useState("");
  const [example, setExample] = useState<Example | null>(null);
  const [hours, setHours] = useState(false);
  const visible = s.conversations.filter((c) => (c.scope ? may(FN, c.scope, "read") && inEpisode(c, episodeId) : may(FN, "company", "read")) && (!inbox || c.inbox === inbox));
  const queue = picked || (asked ? "all" : visible.some((c) => queueOf(c) === "new") ? "new" : "all");
  // The oldest answer that is still owed comes first.
  const list = visible.filter((c) => queue === "all" || queueOf(c) === queue).toSorted((a, b) => Number(b.urgent && needsPerson(b)) - Number(a.urgent && needsPerson(a)) || (a.due || "9").localeCompare(b.due || "9"));
  const chosen = visible.find((c) => c.id === open);
  return (
    <MarketingPage d={{ ...d, picker: null }} title={FN} note="Questions from guests. The assistant uses only released public facts and hands over everything else.">
      <div className="view-options">
        <SelectField label="Queue" value={queue} options={QUEUES.map(([id, label]) => ({ id, label: `${label} (${visible.filter((c) => id === "all" || queueOf(c) === id).length})` }))} onChange={setQueue} />
        <SelectField label="Inbox" value={inbox} empty="All" options={INBOXES.map((x) => ({ id: x, label: x }))} onChange={setInbox} />
      </div>
      <div className="talk">
        <section className="panel" aria-label="Conversations">
          <h2>Conversations</h2>
          {list.length ? <ul className="rows">{list.map((c) => { const late = needsPerson(c) && queueOf(c) !== "waiting" && !!d.today && c.due < nowIso(); return <li key={c.id}><div><button type="button" className="text-button" aria-pressed={c.id === open} onClick={() => setOpen(c.id)}><b>{c.guest}</b></button><small>{c.lines.findLast((l) => l.from === "guest")?.text}</small><small>{c.inbox} · {c.scope ? scopeLabel(scopes, c.scope) : "Event not known"}{c.ownerId ? ` · ${personName(c.ownerId)}` : ""}</small></div>{c.urgent && !c.closed ? <span className="badge badge-blocked">Urgent</span> : late ? <span className="badge badge-blocked">Late</span> : c.topic ? <span className="badge">{c.topic}</span> : null}</li>; })}</ul> : <p className="empty">Nothing in this queue.</p>}
        </section>
        {chosen ? <Talk key={chosen.id} d={d} c={chosen} examples={s.examples} /> : <section className="panel" aria-label="Conversation"><p className="empty">Choose a conversation.</p></section>}
      </div>
      <GuestPreview key={d.scope} scope={d.scope} place={d.episode?.name ?? ""} />
      <div className="two-columns stacked">
        <section className="panel" aria-label="Good answers">
          <header><div><h2>Good answers</h2><p>Examples of how we write. Staff can start from them.</p></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => setExample({ id: "", question: "", reply: "" })}>Add an example</button> : null}</header>
          {s.examples.length ? <ul className="rows">{s.examples.map((x) => <li key={x.id}><div><b>{d.canEdit ? <button type="button" className="text-button" onClick={() => setExample(x)}>{x.question}</button> : x.question}</b><small>{x.reply}</small></div></li>)}</ul> : <p className="quiet">None yet.</p>}
        </section>
        <section className="panel" aria-label="Hours">
          <header><div><h2>Hours</h2><p>When a person answers</p></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => setHours(true)}>Change</button> : null}</header>
          <p>{s.hours.from}:00 to {s.hours.to}:00. {s.hours.contact ? `During the event: ${s.hours.contact}.` : "No contact for the event yet."}</p>
        </section>
      </div>
      {example ? <FormModal title={example.id ? "Edit the example" : "Add an example"} initial={example} onClose={() => setExample(null)} onSave={(r) => changeService((x) => saveExample(x, r))}>{(r, set) => <><TextField label="Question of a guest" value={r.question} onChange={(question) => set({ question })} /><Area label="How we answer" rows={4} value={r.reply} onChange={(text) => set({ reply: text })} />{r.id ? <button type="button" className="text-button" onClick={() => { changeService((x) => removeExample(x, r.id)); setExample(null); }}>Remove this example</button> : null}</>}</FormModal> : null}
      {hours ? <FormModal title="Hours" initial={{ from: s.hours.from as number | null, to: s.hours.to as number | null, contact: s.hours.contact }} onClose={() => setHours(false)} onSave={(r) => changeService((x) => saveHours(x, r))}>{(r, set) => <div className="record-fields two"><NumberField label="From, hour" min={0} max={24} value={r.from} onChange={(from) => set({ from })} /><NumberField label="Until, hour" min={0} max={24} value={r.to} onChange={(to) => set({ to })} /><TextField label="Where guests find us during the event" value={r.contact} onChange={(contact) => set({ contact })} /></div>}</FormModal> : null}
    </MarketingPage>
  );
}

const FROM = { guest: "Guest", assistant: "Assistant", staff: "" };
const Lines = ({ c, guest = false }: { c: Conversation; guest?: boolean }) => <ol className="plain-list talk-lines">{c.lines.map((l, i) => <li key={i} className={l.from === (guest ? "guest" : "staff") ? "own" : undefined}><small>{l.from === "guest" ? c.guest : FROM[l.from] || (guest ? "Freaks of Nature" : personName(l.by))} · <When at={l.at} /></small><p>{l.text}</p>{l.source && !guest ? <small>From “{l.source.title}”, version {l.source.version}</small> : null}</li>)}</ol>;

function Talk({ d, c, examples }: { d: ReturnType<typeof useMarketingData>; c: Conversation; examples: Example[] }) {
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const { sales } = useFinance();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [doing, setDoing] = useState("");
  const orders = ordersOf(sales, c.scope).map((o) => o.ref);
  const can = may(FN, c.scope || "company", "edit");
  const mayTeach = may(FN, c.scope || "company", "approve");
  function send(e: FormEvent) {
    e.preventDefault();
    const no = changeService((s, act) => reply(s, c.id, text, orders, c.scope ? secretIn(text, c.scope, d.names, d.today) : "", act));
    setProblem(no);
    if (!no) setText("");
  }
  return (
    <section className="panel" aria-label="Conversation">
      <header><div><h2>{c.guest}</h2><p>{c.inbox}{c.page ? ` · asked on ${c.page}` : ""} · {c.topic || "Question"}{c.due && needsPerson(c) ? <> · answer by <When at={c.due} /></> : ""}</p></div>{c.closed ? <span className="badge">Closed</span> : null}</header>
      <Lines c={c} />
      {c.checked ? <p className="quiet">Order {c.checked.order} checked: {c.checked.how}, {personName(c.checked.by)}</p> : null}
      {c.closed ? <p>How it ended: {c.closed.note}</p> : null}
      {can ? (
        <>
          <div className="record-fields two">
            <SelectField label="Who answers" value={c.ownerId} empty="Nobody yet" options={OPTIONS.people} onChange={(id) => changeService((s) => assign(s, c.id, id))} />
            {c.scope ? null : <SelectField label="Event" value="" empty="Not known" options={scopes.filter((x) => x.id !== "company")} onChange={(scope) => changeService((s) => setEvent(s, c.id, scope))} />}
          </div>
          {c.closed ? <button type="button" className="button" onClick={() => changeService((s) => reopen(s, c.id))}>Open again</button> : (
            <form onSubmit={send} noValidate>
              {examples.length ? <SelectField label="Start from an example" value="" empty="Choose" options={examples.map((x) => ({ id: x.id, label: x.question }))} onChange={(id) => setText(examples.find((x) => x.id === id)?.reply ?? "")} /> : null}
              <Area label="Answer" rows={4} value={text} onChange={setText} />
              <Problem text={problem} />
              <p className="quiet">It is saved here. No inbox is connected, so copy it to the guest yourself. Never promise a refund: Finance decides that.</p>
              <div className="inline-actions wrap"><button className="button button-primary">Save the answer</button>{c.scope ? <button type="button" className="button" onClick={() => setDoing("order")}>Check an order</button> : null}{mayTeach && c.scope ? <button type="button" className="button" onClick={() => setDoing("fact")}>Suggest a public answer</button> : null}<button type="button" className="text-button" onClick={() => setDoing("close")}>Close</button></div>
            </form>
          )}
        </>
      ) : null}
      {doing === "order" ? <FormModal title="Check an order" initial={{ order: "", how: "" }} onClose={() => setDoing("")} onSave={(r) => changeService((s, act) => checkOrder(s, c.id, r.order, r.how, orders, act))}>{(r, set) => <><TextField label="Order number" value={r.order} onChange={(order) => set({ order })} /><TextField label="How the guest showed that it is theirs" value={r.how} onChange={(how) => set({ how })} /></>}</FormModal> : null}
      {doing === "close" ? <FormModal title="Close the conversation" saveLabel="Close it" initial={{ note: "" }} onClose={() => setDoing("")} onSave={(r) => changeService((s, act) => close(s, c.id, r.note, act))}>{(r, set) => <TextField label="How it ended" value={r.note} onChange={(note) => set({ note })} />}</FormModal> : null}
      {doing === "fact" ? <FormModal title="Suggest a public answer" saveLabel="Save as a draft" initial={{ title: "", text: "" }} onClose={() => setDoing("")} onSave={(r) => {
        if (!r.title.trim() || !r.text.trim()) return "Write a title and the answer.";
        saveRecord("knowledge", { id: `k-${crypto.randomUUID()}`, scope: c.scope, access: "public", rights: "internal", owner: personName(CURRENT_PERSON_ID), source: `Guest question ${c.id}`, reviewBy: null, title: r.title.trim(), text: r.text.trim(), version: 1, released: null });
      }}>{(r, set) => <><p>It goes to Settings, Company knowledge, as a draft. Guests see it only after somebody releases it there. Leave out everything about this guest.</p><TextField label="Title" value={r.title} onChange={(title) => set({ title })} /><Area label="Answer for every guest" rows={3} value={r.text} onChange={(x) => set({ text: x })} /></>}</FormModal> : null}
    </section>
  );
}

/** What a guest would see on the website. It writes into the same conversations, so staff can try the whole path. */
function GuestPreview({ scope, place }: { scope: string; place: string }) {
  const s = useService();
  const settings = useSettings();
  const knowledge = [...settings.knowledge, ...siteFacts(useWebsite(), useToday())];
  const scopes = useScopes();
  const [id, setId] = useState("");
  const [text, setText] = useState("");
  const [event, setEventId] = useState(scope);
  const [problem, setProblem] = useState("");
  const c = s.conversations.find((x) => x.id === id);
  const facts = knowledge.filter((k) => isPublic(k) && (k.scope === event || k.scope === "company"));
  function send(e: FormEvent) {
    e.preventDefault();
    let made = "";
    const no = changeService((x, act) => { const next = ask(x, knowledge, { id, scope: event, guest: "", inbox: "Website live chat", text }, act); if (typeof next !== "string") made = id || next.conversations.at(-1)!.id; return next; });
    setProblem(no);
    if (!no) { setId(made); setText(""); }
  }
  return (
    <section className="panel outside stacked" aria-label="Website chat">
      <p className="quiet">Try the assistant. It reads the released facts and the public page of the event, like the chat on the website.</p>
      <h2>Ask {place || "us"}</h2>
      {c ? <Lines c={c} guest /> : null}
      <form onSubmit={send} noValidate>
        {c?.scope ? null : <SelectField label="Which event?" value={event} empty="I am on the home page" options={scopes.filter((x) => x.id !== "company")} onChange={setEventId} />}
        <TextField label="Your question" value={text} onChange={setText} />
        <Problem text={problem} />
        <div className="inline-actions wrap"><button className="button button-small">Ask</button>{c ? <button type="button" className="text-button" onClick={() => setId("")}>Start again</button> : null}</div>
      </form>
      <p className="quiet">{facts.length ? `The assistant knows ${facts.length} public ${facts.length === 1 ? "fact" : "facts"} about this.` : "Nothing public is released for this event yet, so every question goes to a person."} {typeof window !== "undefined" && isOpenNow(s, new Date().getHours()) ? "Our team is here now." : `Our team answers from ${s.hours.from}:00 to ${s.hours.to}:00.`}</p>
    </section>
  );
}
