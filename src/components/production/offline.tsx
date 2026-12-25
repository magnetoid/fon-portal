"use client";

import Link from "next/link";
import { useState } from "react";
import { mayLog, notesOf, logOffline, settle, type OfflineNote } from "@/data/offline";
import { refreshCopy, useCopy, useLastOnline, useOnline } from "@/data/offline-store";
import { lastRelease } from "@/data/production";
import { changeProduction } from "@/data/production-store";
import { CURRENT_PERSON_ID, personName } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import type { ProductionData } from "./parts";
import { SaveRelease } from "./save-release";

/** Says plainly what this device shows when the network is gone, and how old it is. */
export function OfflineCopy({ d }: { d: ProductionData }) {
  const online = useOnline();
  const seen = useLastOnline();
  const copy = useCopy();
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");
  const last = lastRelease(d.s, d.scope);
  const refresh = async () => { setBusy(true); setAnswer(""); const ok = await refreshCopy(); setBusy(false); setAnswer(ok ? "The copy is fresh." : "The copy could not be refreshed. The earlier one stays."); };
  if (!online) {
    return (
      <section className="panel offline-now" aria-label="No network" role="alert">
        <h2>No network</h2>
        <p>You see what this device had {seen ? <>when it was last in touch, <When at={seen} /></> : "before the network went"}. {last ? <>The timetable is version {last.n}, released <When at={last.at} />.</> : "No timetable was released."} Anything others changed since then is not here.</p>
        <p>What you write now stays on this device.</p>
      </section>
    );
  }
  return (
    <section className="panel offline-copy" aria-label="Without a network">
      <header>
        <div>
          <h2>Without a network</h2>
          <p>{copy.state === "kept" ? <>This device keeps this screen. It opens without a network and shows the last released timetable. Copy from <When at={copy.at} />.</> : copy.state === "none" ? "This device has no copy of this screen yet." : copy.state === "unsupported" ? "This browser cannot keep this screen. Save the timetable as a file instead." : "Looking for the copy on this device."}</p>
        </div>
        {copy.state === "kept" || copy.state === "none" ? <button type="button" className="button button-small" disabled={busy} onClick={refresh}>{busy ? "Refreshing" : copy.state === "kept" ? "Refresh the copy" : "Keep a copy"}</button> : null}
      </header>
      {last && copy.state !== "kept" ? <p><SaveRelease r={last} episode={d.episode!.name} /></p> : null}
      <p role="status" className="quiet">{answer}</p>
    </section>
  );
}

/** The paper next to the radio: what changed while nobody could be told through the portal. */
export function OfflineLog({ d }: { d: ProductionData }) {
  const online = useOnline();
  const [form, setForm] = useState<"log" | { note: OfflineNote; how: "dropped" } | null>(null);
  const [problem, setProblem] = useState("");
  const notes = notesOf(d.s, d.scope);
  const open = notes.filter((x) => !x.settled);
  const done = notes.filter((x) => x.settled).toReversed();
  if (online && !notes.length) return null;
  const no = mayLog(d.s, d.scope, CURRENT_PERSON_ID);
  return (
    <section className="panel" aria-label="Changes without a network">
      <header>
        <div><h2>Changes without a network</h2><p>{online ? "The network is back. Settle each change once: put it into the timetable and release it, or say why it is not needed." : "The person in control writes down what changes. It is settled when the network is back."}</p></div>
        {d.canEdit && !online && !no ? <button type="button" className="button button-small button-primary" onClick={() => setForm("log")}>Log a change</button> : null}
      </header>
      {!online && no ? <p className="quiet">{no}</p> : null}
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      {open.length ? <ul className="rows">{open.map((x) => (
        <li key={x.id}>
          <div><b>{x.text}</b><small>{personName(x.by)}, <When at={x.at} /> · people had version {x.n || "none"}</small></div>
          {d.canEdit && online ? <div className="row-actions"><Link href="/schedule">Open the timetable</Link><button type="button" className="text-button" aria-label={`In the timetable: ${x.text}`} onClick={() => setProblem(changeProduction((s, act) => settle(s, x.id, "timetable", "", act)))}>It is released</button><button type="button" className="text-button" aria-label={`Not needed: ${x.text}`} onClick={() => { setProblem(""); setForm({ note: x, how: "dropped" }); }}>Not needed</button></div> : null}
        </li>
      ))}</ul> : <p className="empty">{notes.length ? "Every change is settled." : "Nothing is written down."}</p>}
      {done.length ? <details><summary>{done.length} settled</summary><ul className="rows">{done.map((x) => <li key={x.id}><div><b>{x.text}</b><small>{personName(x.by)}, <When at={x.at} /></small><small>{x.settled!.how === "timetable" ? `Released with version ${x.settled!.n}` : `Not needed: ${x.settled!.text}`} · {personName(x.settled!.by)}, <When at={x.settled!.at} /></small></div></li>)}</ul></details> : null}
      {form === "log" ? (
        <FormModal title="Log a change" saveLabel="Log" initial={{ text: "" }} onClose={() => setForm(null)} onSave={(r) => changeProduction((s, act) => logOffline(s, d.scope, r.text, act))}>
          {(r, set) => <><Area label="What changed, and from when" value={r.text} onChange={(text) => set({ text })} /><p className="quiet stacked">Tell the people it affects by radio or in person. The portal cannot reach them now.</p></>}
        </FormModal>
      ) : form ? (
        <FormModal title="Not needed" saveLabel="Settle" initial={{ text: "" }} onClose={() => setForm(null)} onSave={(r) => changeProduction((s, act) => settle(s, form.note.id, "dropped", r.text, act))}>
          {(r, set) => <><p>{form.note.text}</p><Area label="Why it does not go into the timetable" value={r.text} onChange={(text) => set({ text })} /></>}
        </FormModal>
      ) : null}
    </section>
  );
}
