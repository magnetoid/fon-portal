"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { isSignedIn } from "@/data/me";
import {
  CATEGORIES, firstChoice, keyOf, kindLabel, linkOf, PERIODS, REASONS, SAMPLE_FOUND, SAMPLE_PERSON, SAMPLE_STATE, termsOf, whyOf, withRest, type Found, type FoundList, type KnownPerson, type Period, type PersonalState, type Terms,
} from "@/data/personal";
import { useScopes } from "@/data/setup-store";
import { personName, scopeLabel } from "@/data/work";
import { When } from "../cases/parts";
import { Problem } from "../purchases/parts";
import { SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { askPortal } from "./google-access";

const WHAT: Record<Found["action"], [string, string]> = { delete: ["Delete", "badge badge-blocked"], clean: ["Remove the details", "badge badge-review"], keep: ["Stays", "badge"] };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const CONFIRM = "DELETE";

/** Everything about one person in one place: look, download, delete. Only administrators, and the database checks it again. */
export function PersonalDataView() {
  const me = useWorkspace().me, on = isSignedIn(), may = !on || !!me?.isAdmin;
  const [state, setState] = useState<PersonalState | null>(on ? null : SAMPLE_STATE), [problem, setProblem] = useState("");
  const [asked, setAsked] = useState<{ n: number; person: KnownPerson } | null>(null);
  const load = useCallback(async () => {
    const r = await askPortal<PersonalState>("/api/personal");
    if ("data" in r) { setState(r.data); setProblem(""); } else setProblem(r.problem);
  }, []);
  useEffect(() => { if (on && may) void load(); }, [on, may, load]);
  if (!may) return <section className="panel"><h2>Personal data</h2><p className="empty">Only administrators can look up and delete personal data. Ask one of them.</p></section>;
  return (
    <section>
      <FindPerson on={on} asked={asked} onDone={load} />
      <section className="panel" aria-labelledby="periods">
        <h2 id="periods">How long we keep things</h2>
        <p>Choose a period, and who looks after it. That person sees a reminder in My Work. Nothing is ever deleted by itself.</p>
        <Problem text={problem} />
        {state ? <ul className="rows periods">{CATEGORIES.map((c) => { const p = state.periods.find((x) => x.category === c.id); return p ? <PeriodRow key={c.id} {...c} p={p} admins={state.admins} on={on} onSaved={load} onLook={(person) => { setAsked((a) => ({ n: (a?.n ?? 0) + 1, person })); document.getElementById("find-person")?.scrollIntoView({ block: "start" }); }} /> : null; })}</ul> : null}
      </section>
      <section className="panel" aria-labelledby="erased">
        <h2 id="erased">What was deleted</h2>
        <p>The number is all that is left of the person. It stands in the records as “Deleted person 1”.</p>
        {state && !state.past.length ? <p className="empty">Nothing was deleted yet.</p> : null}
        <ul className="rows">{state?.past.map((e) => (
          <li key={e.number}>
            <div><b>Deleted person {e.number}</b><small>{REASONS.find((r) => r.id === e.reason)?.label}{e.by ? ` · by ${personName(e.by)}` : ""}</small>
              <small>{e.deleted} deleted, {e.cleaned} without the details, {plural(e.history, "line", "lines")} of the history cleared</small>
              {e.offsite ? <small>{plural(e.offsite, "file is", "files are")} still in the backup at Cloudflare. It lets go of them after 30 days.</small> : null}</div>
            <When at={e.at} />
          </li>
        ))}</ul>
        <p className="quiet">Backups of the database cannot be changed. They disappear after 14 days on the server and after 90 days at Cloudflare. Emails that were sent, and files in Google Drive, are not part of the portal: delete them there.</p>
      </section>
    </section>
  );
}

function FindPerson({ on, asked, onDone }: { on: boolean; asked: { n: number; person: KnownPerson } | null; onDone: () => Promise<void> }) {
  const [words, setWords] = useState(""), [people, setPeople] = useState<KnownPerson[] | null>(null), [problem, setProblem] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState("");
  const [names, setNames] = useState(""), [emails, setEmails] = useState(""), [phones, setPhones] = useState(""), [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ terms: Terms; list: FoundList } | null>(null);
  const choose = useCallback((p: KnownPerson) => { setNames(p.name); setEmails(p.email); setPhones(p.phone); setOpen(true); setFound(null); setProblem(""); setDone(""); }, []);
  useEffect(() => { if (asked) choose(asked.person); }, [asked, choose]);
  async function search() {
    setProblem(""); setDone(""); setFound(null);
    if (words.trim().length < 3) return setProblem("Enter at least 3 letters.");
    if (!on) return setPeople([SAMPLE_PERSON]);
    setBusy(true);
    const r = await askPortal<KnownPerson[]>("/api/personal", "POST", { do: "people", words });
    setBusy(false);
    if ("data" in r) setPeople(r.data); else setProblem(r.problem);
  }
  async function look() {
    const terms = termsOf(names, emails, phones);
    setProblem(""); setFound(null);
    if (!on) return setFound({ terms, list: SAMPLE_FOUND });
    setBusy(true);
    const r = await askPortal<FoundList>("/api/personal", "POST", { do: "find", terms });
    setBusy(false);
    if ("data" in r) setFound({ terms, list: r.data }); else setProblem(r.problem);
  }
  return (
    <section className="panel" aria-labelledby="find-person">
      <header><div><h2 id="find-person">Find a person</h2><p>See everything that the portal knows about somebody. Then give them a copy, or delete it.</p></div></header>
      {on ? null : <p className="quiet">This is a sample with an invented person. It deletes nothing.</p>}
      <form className="copy-line" noValidate onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <TextField label="Name, email or phone number" value={words} onChange={setWords} autoComplete="off" />
        <button className="button button-primary" disabled={busy}>Search</button>
      </form>
      {people && !people.length ? <p className="empty">Nobody was found in the lists of people. They may still be named in a text. <button type="button" className="text-button" onClick={() => choose(words.includes("@") ? { name: "", email: words.trim(), phone: "", kinds: [] } : /\d{5}/.test(words.replace(/\D/g, "")) ? { name: "", email: "", phone: words.trim(), kinds: [] } : { name: words.trim(), email: "", phone: "", kinds: [] })}>Look everywhere</button></p> : null}
      {people?.length ? <ul className="rows">{people.map((p) => (
        <li key={`${p.name} ${p.email}`}><div><b>{p.name || p.email}</b><small>{[p.name ? p.email : "", p.phone].filter(Boolean).join(" · ")}</small><small>{p.kinds.map(kindLabel).join(", ")}</small></div>
          <button type="button" className="button" aria-label={`Choose ${p.name || p.email}`} onClick={() => choose(p)}>Choose</button></li>
      ))}</ul> : null}
      {open ? (
        <form className="person-terms" noValidate onSubmit={(e) => { e.preventDefault(); void look(); }}>
          <p>Add every other spelling, such as a maiden name or a second email, separated by commas.</p>
          <div className="record-fields">
            <TextField label="Names" value={names} onChange={(v) => { setNames(v); setFound(null); }} autoComplete="off" />
            <TextField label="Emails" value={emails} onChange={(v) => { setEmails(v); setFound(null); }} autoComplete="off" />
            <TextField label="Phone numbers" value={phones} onChange={(v) => { setPhones(v); setFound(null); }} autoComplete="off" />
          </div>
          <div className="form-actions"><button className="button button-primary" disabled={busy}>{busy ? "Looking…" : "Show everything"}</button></div>
        </form>
      ) : null}
      <Problem text={problem} />
      {done ? <p role="status" className="notice">{done}</p> : null}
      {found ? <FoundRows key={found.list.seen} on={on} {...found} onErased={async (n) => { setFound(null); setOpen(false); setPeople(null); setWords(""); setDone(`Done. What had to stay now says “Deleted person ${n}”.`); await onDone(); }} onAgain={look} /> : null}
    </section>
  );
}

function FoundRows({ on, terms, list, onErased, onAgain }: { on: boolean; terms: Terms; list: FoundList; onErased: (n: number) => Promise<void>; onAgain: () => Promise<void> }) {
  const scopes = useScopes(), { rows, seen } = list;
  const [chosen, setChosen] = useState(() => firstChoice(rows)), [sure, setSure] = useState(""), [reason, setReason] = useState("asked"), [problem, setProblem] = useState(""), [busy, setBusy] = useState("");
  const all = useMemo(() => new Set(withRest(rows, chosen)), [rows, chosen]), marked = rows.filter((r) => all.has(keyOf(r)));
  const order = (r: Found) => (r.action === "keep" ? 3 : !r.sure ? 0 : r.action === "delete" ? 1 : 2);
  const n = (f: (r: Found) => boolean) => marked.filter(f).length, removed = n((r) => r.action === "delete"), cleaned = n((r) => r.action === "clean"), kept = rows.filter((r) => r.action === "keep").length, open = rows.filter((r) => !r.sure && !all.has(keyOf(r))).length;
  async function download() {
    setProblem(""); setBusy("download");
    const r = await fetch("/api/personal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ do: "download", terms, rows: rows.filter((x) => x.sure || all.has(keyOf(x))).map(({ place, id }) => ({ place, id })) }) }).catch(() => null);
    const file = r?.ok ? await r.blob().catch(() => null) : null;
    if (file) {
      const a = document.createElement("a"), url = URL.createObjectURL(file);
      a.href = url; a.download = "Personal data.zip"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } else setProblem(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "The portal does not answer right now.");
    setBusy("");
  }
  async function erase() {
    setProblem(""); setBusy("erase");
    const r = await askPortal<{ number: number }>("/api/personal", "POST", { do: "erase", terms, rows: marked.map(({ place, id }) => ({ place, id })), seen, reason });
    setBusy("");
    if ("data" in r) await onErased(r.data.number); else setProblem(r.problem);
  }
  if (!rows.length) return <p className="empty">The portal knows nothing about this person.</p>;
  return (
    <section className="import-list" aria-label="What was found">
      <h3>{plural(rows.length, "record", "records")}</h3>
      <p className="import-counts"><span className={WHAT.delete[1]}>Delete: {removed}</span><span className={WHAT.clean[1]}>Remove the details: {cleaned}</span>{kept ? <span className={WHAT.keep[1]}>Stays: {kept}</span> : null}{open ? <span className="badge badge-in-progress">Left out, please look: {open}</span> : null}</p>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Records of this person">
        <table className="work-table entry import-table person-table">
          <thead><tr><th scope="col">Include</th><th scope="col">Kind</th><th scope="col">Record</th><th scope="col">What happens</th><th scope="col">Note</th></tr></thead>
          <tbody>{rows.toSorted((a, b) => order(a) - order(b)).map((r) => {
            const k = keyOf(r), title = r.title || (r.kind === "private message" || r.kind === "janus" ? "Only its people can read it" : kindLabel(r.kind)), link = on ? linkOf(r) : "", brought = all.has(k) && !chosen.includes(k);
            return (
              <tr key={k}>
                <td>{r.action === "keep" ? null : <input type="checkbox" aria-label={`Include ${kindLabel(r.kind)}: ${title}`} checked={all.has(k)} disabled={brought} onChange={(e) => setChosen(e.target.checked ? [...chosen, k] : chosen.filter((x) => x !== k))} />}</td>
                <td>{kindLabel(r.kind)}</td>
                <th scope="row">{link ? <Link href={link} target="_blank">{title}</Link> : title}{r.scope ? <small>{scopeLabel(scopes, r.scope)}</small> : null}</th>
                <td><span className={WHAT[r.action][1]}>{WHAT[r.action][0]}</span></td>
                <td>{whyOf(r)}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <div className="form-actions"><button type="button" className="button" disabled={!on || !!busy} onClick={() => void download()}>{busy === "download" ? "One moment…" : "Download a copy"}</button></div>
      <p className="quiet">Read the copy before you send it to the person. It can also name others. Private messages between colleagues are not in it.</p>
      <form className="erase-form" noValidate onSubmit={(e) => { e.preventDefault(); void erase(); }}>
        <p><b>Deleting cannot be undone.</b> A name that is written differently, such as only the first name, stays in the text. Pictures are not searched.</p>
        <div className="record-fields">
          <SelectField label="Why" value={reason} options={REASONS} onChange={setReason} />
          <TextField label={`Type ${CONFIRM} to confirm`} value={sure} onChange={setSure} autoComplete="off" />
        </div>
        <Problem text={problem} />
        <div className="form-actions">
          {problem ? <button type="button" className="button" disabled={!!busy} onClick={() => void onAgain()}>Look again</button> : null}
          <button className="button button-primary erase-button" disabled={!on || !!busy || !marked.length || sure.trim() !== CONFIRM}>{busy === "erase" ? "Deleting…" : `Delete ${plural(removed, "record", "records")} and clean ${cleaned}`}</button>
        </div>
      </form>
    </section>
  );
}

function PeriodRow({ id, label, about, p, admins, on, onSaved, onLook }: { id: string; label: string; about: string; p: Period; admins: string[]; on: boolean; onSaved: () => Promise<void>; onLook: (p: KnownPerson) => void }) {
  const [problem, setProblem] = useState(""), [now, setNow] = useState(p);
  useEffect(() => setNow(p), [p]);
  async function save(next: Partial<Period>) {
    const all = { ...now, ...next };
    setNow(all); setProblem("");
    if (!on) return;
    const r = await askPortal<object>("/api/personal", "PUT", { category: id, months: all.months, ownerId: all.ownerId });
    if ("problem" in r) { setNow(p); setProblem(r.problem); } else await onSaved();
  }
  return (
    <li>
      <div><b>{label}</b><small>{about}</small>
        {now.months && p.older ? (
          <details className="finance-more stacked"><summary>{p.older} older than this</summary>
            <ul className="rows">{p.oldest.map((o) => <li key={o.id}><div><b>{o.title || o.name || "Without a title"}</b><small>{o.name && o.name !== o.title ? `${o.name} · ` : ""}<When at={o.at} /></small></div>
              {o.name || o.email ? <button type="button" className="text-button" aria-label={`Look up ${o.name || o.email}`} onClick={() => onLook({ name: o.name ?? "", email: o.email ?? "", phone: "", kinds: [] })}>Look up</button> : null}</li>)}</ul>
            {p.older > p.oldest.length ? <p className="quiet">These are the {p.oldest.length} oldest.</p> : null}
          </details>
        ) : null}
        <Problem text={problem} />
      </div>
      <div className="period-fields" role="group" aria-label={label}>
        <SelectField label="Keep for" value={now.months ? String(now.months) : ""} empty="Not decided" options={now.months && !PERIODS.some((x) => x.id === String(now.months)) ? [{ id: String(now.months), label: `${now.months} months` }, ...PERIODS] : PERIODS} onChange={(v) => void save({ months: v ? Number(v) : null })} />
        <SelectField label="Looked after by" value={now.ownerId ?? ""} empty="Every administrator" options={admins.map((a) => ({ id: a, label: personName(a) }))} onChange={(v) => void save({ ownerId: v || null })} />
      </div>
    </li>
  );
}

/** In My Work of whoever looks after a period, while something is older. */
export function PeriodAlert() {
  const me = useWorkspace().me, may = isSignedIn() && !!me?.isAdmin;
  const [n, setN] = useState(0);
  useEffect(() => { if (may) void askPortal<{ older?: number }>("/api/personal?brief").then((r) => { if ("data" in r && typeof r.data.older === "number") setN(r.data.older); }); }, [may]);
  if (!n) return null;
  return <p className="queue-more"><Link href="/settings?view=personal#periods">{plural(n, "record is", "records are")} older than we want to keep them</Link></p>;
}
