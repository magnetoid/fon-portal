"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AUDIENCES, connectionState, isGoogleKey, type Audience, type GooglePlace, type ServiceConnection } from "@/data/connections";
import { isSignedIn, mayRun } from "@/data/me";
import { useScopes } from "@/data/setup-store";
import { scopeLabel, type Scope } from "@/data/work";
import { When } from "../cases/parts";
import { Problem } from "../purchases/parts";
import { SelectField, TextField } from "../work/fields";
import { Modal } from "../work/modal";
import { useWorkspace } from "../workspace";

export const DOWN = "The portal does not answer right now. Try again.";
/** Asks our own server. Answers with what it sent, or with a sentence that says what went wrong. */
export async function askPortal<T>(path: string, method = "GET", body?: unknown): Promise<{ data: T } | { problem: string }> {
  const r = await fetch(path, { method, cache: "no-store", ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) }).catch(() => null);
  const x = (await r?.json().catch(() => null)) as (T & { error?: string }) | null;
  return r?.ok && x ? { data: x } : { problem: x?.error ?? DOWN };
}

export type Real = { list: ServiceConnection[] | null; problem: string; load: (method?: "GET" | "PUT" | "POST" | "DELETE", body?: unknown) => Promise<string> };
/** The services that are really connected. Empty for people who do not look after the settings. */
export function useConnections(): Real {
  const me = useWorkspace().me, may = !!me && isSignedIn() && mayRun("company");
  const [list, setList] = useState<ServiceConnection[] | null>(null), [problem, setProblem] = useState("");
  const load = useCallback(async (method = "GET", body?: unknown) => {
    const r = await askPortal<ServiceConnection[]>("/api/connections", method, body);
    if ("data" in r) setList(r.data);
    const text = "problem" in r ? r.problem : "";
    setProblem(text);
    return text;
  }, []);
  useEffect(() => { if (may) void load(); }, [may, load]);
  return { list, problem, load };
}

/** In My Work of everybody who looks after the settings, while a connection is broken. */
export function ConnectionAlert() {
  const broken = useConnections().list?.filter((c) => c.problem) ?? [];
  if (!broken.length) return null;
  return (
    <section className="panel held-up" aria-label="A connection is broken">
      <h2>The connection with Google needs attention</h2>
      <ul className="rows">{broken.map((c) => <li key={c.service}><div><b>{c.problem}</b>{c.okAt ? <small>It last worked <When at={c.okAt} /></small> : null}</div><Link className="button button-small" href="/settings?view=integrations">Repair it</Link></li>)}</ul>
    </section>
  );
}

export function GoogleAccess({ real }: { real: Real }) {
  const on = isSignedIn(), may = on && mayRun("company"), scopes = useScopes();
  const google = real.list?.find((c) => c.service === "google");
  const [places, setPlaces] = useState<GooglePlace[] | null>(null);
  const [problem, setProblem] = useState(""), [busy, setBusy] = useState(false), [open, setOpen] = useState<"key" | "place" | null>(null), [copied, setCopied] = useState(false);
  const load = useCallback(async () => {
    const r = await askPortal<GooglePlace[]>("/api/google");
    if ("data" in r) setPlaces(r.data); else setProblem(r.problem);
  }, []);
  useEffect(() => { if (google) void load(); }, [google, load]);
  const act = async (method: "PUT" | "DELETE") => { setBusy(true); setProblem(await real.load(method)); setBusy(false); };
  async function hide(p: GooglePlace) {
    if (!window.confirm(`Stop showing ${p.name} in the portal? Nothing changes at Google.`)) return;
    const r = await askPortal(`/api/google?id=${p.id}`, "DELETE");
    setProblem("problem" in r ? r.problem : "");
    void load();
  }
  const state = google ? connectionState(google) : null;
  return (
    <section className="panel" aria-labelledby="google-access">
      <header>
        <div><h2 id="google-access">Google</h2><p>Shows chosen folders from Google Drive, with documents and sheets, next to the event they belong to. The portal only reads: it changes and deletes nothing at Google.</p></div>
        {state ? <span className={state.look}>{state.label}</span> : <button type="button" className="button button-primary" disabled={!may} onClick={() => setOpen("key")}>Connect Google</button>}
      </header>
      {on ? may ? null : <p className="quiet">Only administrators and people with full access to the company can connect it.</p> : <p className="quiet">Google can be connected once sign-in is on. This is the sample portal.</p>}
      <Problem text={problem || google?.problem || (google ? "" : real.problem)} />
      {google ? (
        <>
          <p>Share folders at Google with this address, as Viewer: <b>{google.account}</b> <button type="button" className="text-button" onClick={() => void navigator.clipboard.writeText(google.account).then(() => setCopied(true), () => setProblem("Your browser did not copy it. Select the address and copy it yourself."))}>{copied ? "Copied" : "Copy"}</button></p>
          <p className="quiet">{google.okAt ? <>Last worked <When at={google.okAt} /></> : "It has not worked yet"}{google.checkedAt && google.checkedAt !== google.okAt ? <> · last tried <When at={google.checkedAt} /></> : null}</p>
          <div className="inline-actions wrap">
            <button type="button" className="button button-small" disabled={busy} onClick={() => void act("PUT")}>{busy ? "One moment…" : "Test"}</button>
            <button type="button" className="text-button" onClick={() => setOpen("key")}>Change the key</button>
            <button type="button" className="text-button" onClick={() => window.confirm("Disconnect Google? Its files leave the portal at once. Nothing changes at Google.") && void act("DELETE").then(load)}>Disconnect</button>
          </div>
          <h3 className="stacked">Folders and files the portal shows</h3>
          {places?.length ? <ul className="rows">{places.map((p) => (
            <li key={p.id}>
              <div><b>{p.name}</b><small>{scopeLabel(scopes, p.scope)} · {AUDIENCES.find((a) => a.id === p.audience)!.label}{p.listedAt ? ` · ${p.files.length} ${p.files.length === 1 ? "file" : "files"}` : ""}</small>{p.problem ? <small className="wait-note">{p.problem}</small> : null}</div>
              <button type="button" className="button button-small" aria-label={`Stop showing ${p.name}`} onClick={() => void hide(p)}>Stop showing</button>
            </li>))}</ul> : places ? <p className="empty">None yet.</p> : null}
          <div className="form-actions"><button type="button" className="button button-primary" onClick={() => setOpen("place")}>Show a folder</button></div>
        </>
      ) : null}
      <details className="finance-more stacked" id="google-steps"><summary>How to connect Google</summary>
        <p>For the person who manages Google at FoN. It has to be done once.</p>
        <ol className="how-to">
          <li>Open console.cloud.google.com with an account of FoN, not a private one. Make a project, for example “FoN Portal”.</li>
          <li>Under “APIs &amp; Services”, “Library”, switch on “Google Drive API” and “Google Sheets API”.</li>
          <li>Under “IAM &amp; Admin”, “Service Accounts”, make one with the name “fon-portal”. It needs no roles.</li>
          <li>Open it, choose “Keys”, “Add key”, “Create new key”, and JSON. Google saves a file on your computer.</li>
          <li>Here, choose “Connect Google” and that file. Then delete the file from your computer. Never send it in a message.</li>
          <li>In Google Drive, share each folder with the address that shows here, as Viewer.</li>
          <li>Here, choose “Show a folder”, and say which event it belongs to and who sees it.</li>
        </ol>
        <p className="stacked"><b>Google does not let you make a key.</b> Newer companies have the rule “Disable service account key creation”. Somebody who manages the whole Google organisation can switch it off for this one project.</p>
        <p className="stacked"><b>Google does not let you share with the address.</b> Sharing outside the company is switched off. Whoever manages Google Workspace can allow it for the group or the shared drive that holds these folders.</p>
      </details>
      {open === "key" ? <KeyFile load={real.load} onClose={() => { setOpen(null); setProblem(""); }} /> : null}
      {open === "place" ? <NewPlace account={google?.account ?? ""} onClose={() => { setOpen(null); void load(); }} /> : null}
    </section>
  );
}

function KeyFile({ load, onClose }: { load: Real["load"]; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null), [problem, setProblem] = useState(""), [busy, setBusy] = useState(false);
  async function connect() {
    let key: unknown = null;
    try { key = file && file.size < 20_000 ? JSON.parse(await file.text()) : null; } catch { /* Said below. */ }
    if (!isGoogleKey(key)) return setProblem(file ? "This is not the key file of a Google service account. It is the JSON file that Google saves when you make a key." : "Choose the file first.");
    setBusy(true);
    const text = await load("POST", key);
    setBusy(false); setProblem(text);
    if (!text) onClose();
  }
  return (
    <Modal label="Connect Google" onClose={onClose}>
      <div className="record">
        <h1 className="form-title">Connect Google</h1>
        <p>Choose the JSON file that Google saved when you made the key. The portal tries it at once and keeps it locked on its server. Nobody can read it here later.</p>
        <label className="field stacked"><span>Key file</span><input type="file" accept=".json,application/json" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setProblem(""); }} /></label>
        <Problem text={problem} />
        <div className="form-actions"><button type="button" className="button button-primary" disabled={busy} onClick={() => void connect()}>{busy ? "Asking Google…" : "Connect"}</button></div>
      </div>
    </Modal>
  );
}

function NewPlace({ account, onClose }: { account: string; onClose: () => void }) {
  const scopes = useScopes(), { episodeId } = useWorkspace();
  const [link, setLink] = useState(""), [scope, setScope] = useState<Scope>(scopes.find((s) => s.id === episodeId)?.id ?? "company"), [audience, setAudience] = useState<Audience>("staff");
  const [problem, setProblem] = useState(""), [busy, setBusy] = useState(false);
  async function show() {
    setBusy(true);
    const r = await askPortal<{ id: string }>("/api/google", "POST", { link, scope, audience });
    if ("data" in r) { await askPortal("/api/google/refresh", "POST", { id: r.data.id, now: true }); return onClose(); }
    setBusy(false); setProblem(r.problem);
  }
  return (
    <Modal label="Show a folder from Google" onClose={onClose}>
      <div className="record">
        <h1 className="form-title">Show a folder from Google</h1>
        <p>Share it with {account} first, as Viewer. The folders inside it show too.</p>
        <TextField label="Address of the folder or file" type="url" placeholder="https://drive.google.com/…" value={link} onChange={setLink} />
        <div className="record-fields two stacked">
          <SelectField label="Belongs to" value={scope} options={scopes} onChange={setScope} />
          <SelectField label="Who sees it" value={audience} options={AUDIENCES} onChange={(x) => setAudience(x as Audience)} />
        </div>
        <p className="quiet">These people see the names and can look inside, also when their own Google account may not open the file.</p>
        <Problem text={problem} />
        <div className="form-actions"><button type="button" className="button button-primary" disabled={busy} onClick={() => void show()}>{busy ? "Asking Google…" : "Show it"}</button></div>
      </div>
    </Modal>
  );
}
