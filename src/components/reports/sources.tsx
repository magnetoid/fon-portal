"use client";

import Link from "next/link";
import { useState } from "react";
import { QUIET_DAYS, SOURCES, sourceState, METRICS, type SourceId } from "@/data/metrics";
import { importScans, SCAN_COLUMNS, turnOff, turnOn } from "@/data/reports";
import { changeReports } from "@/data/reports-store";
import { personName } from "@/data/work";
import { RowsField } from "../marketing/parts";
import { Badge } from "../production/parts";
import { FormModal } from "../settings/form-modal";
import { TextField } from "../work/fields";
import { upTo } from "./parts";
import type { Screen } from "./reports";

const STATE = { fresh: ["Fresh", "done"], old: ["Older than 3 days", "review"], off: ["Does not work", "blocked"], none: ["Nothing yet", ""] } as const;
export function Sources({ x }: { x: Screen }) {
  const [stopping, setStopping] = useState<SourceId | null>(null);
  const [adding, setAdding] = useState(false);
  const scans = x.s.scans.filter((s) => s.scope === x.scope);
  return (
    <>
      <section className="panel" aria-label="Where figures come from">
        <h2>Where figures come from</h2>
        <p>No account is connected. These lists arrive when somebody adds them. When one stops, its figures stay and are marked as incomplete.</p>
        <ul className="rows">{SOURCES.map((s) => {
          const st = sourceState(x.d, x.scope, s.id);
          const used = METRICS.filter((m) => (m.sources as readonly string[]).includes(s.id)).length;
          return (
            <li key={s.id}><div><b>{s.id !== "scans" && x.may(s.fn, x.scope, "read") ? <Link href={`${s.href}?episode=${x.scope}`}>{s.label}</Link> : s.label}</b><small>{st.lastDay ? `Up to ${upTo(st.lastDay)}` : "No list was added"} · Expected every {QUIET_DAYS} days · {used} figures use it · {personName(s.ownerId)}</small>{st.reason ? <small>{st.reason}</small> : null}</div>
              <Badge colour={STATE[st.state][1]}>{STATE[st.state][0]}</Badge>
              {s.id === "scans" && x.canEdit ? <button type="button" className="button button-small" onClick={() => setAdding(true)}>Add scans</button> : null}
              {x.canEdit ? st.state === "off" ? <button type="button" className="text-button" aria-label={`Works again: ${s.label}`} onClick={() => changeReports((r, act) => turnOn(r, x.scope, s.id, act))}>Works again</button> : <button type="button" className="text-button" aria-label={`Does not work: ${s.label}`} onClick={() => setStopping(s.id)}>Does not work</button> : null}
            </li>
          );
        })}<li><div><b>Records in the portal</b><small>Bookings, documents, orders, people and money that staff keep here</small></div><Badge colour="done">Always now</Badge></li></ul>
        {scans.length ? <p className="quiet">{scans.length} scans are saved for this event.</p> : null}
        {x.may("Integrations", x.scope, "read") ? <p><Link href="/settings?view=integrations">Open Integrations</Link></p> : null}
      </section>
      {stopping ? <FormModal title={`${SOURCES.find((s) => s.id === stopping)!.label} does not work`} saveLabel="Mark it" initial={{ reason: "" }} onClose={() => setStopping(null)} onSave={(r) => changeReports((s, act) => turnOff(s, x.scope, stopping, r.reason, act))}>{(r, set) => <TextField label="What is wrong" value={r.reason} onChange={(reason) => set({ reason })} />}</FormModal> : null}
      {adding ? <FormModal title="Add entrance scans" saveLabel="Add scans" initial={{ text: "" }} onClose={() => setAdding(false)} onSave={(r) => changeReports((s) => importScans(s, x.d.f, x.scope, r.text, x.d.today))}>{(r, set) => <><p>Columns: {SCAN_COLUMNS.join(", ")}. Use a code for the person, not a name, or leave it empty.</p><RowsField value={r.text} onChange={(text) => set({ text })} /></>}</FormModal> : null}
    </>
  );
}
