"use client";

import { useEffect, useState } from "react";
import { isSignedIn } from "@/data/me";
import { KIND_LABELS, placeName, toSettingsLines, type SavedSettingsLine, type SettingsLine } from "@/data/settings-changes";
import { useSettingsHistory } from "@/data/settings-history";
import { useScopes } from "@/data/setup-store";
import { When } from "../shared/activity";
import { SelectField } from "../work/fields";

const LocalHistory = () => <Lines lines={useSettingsHistory().toReversed()} />;

function SharedHistory() {
  const [lines, setLines] = useState<SettingsLine[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    void (async () => {
      const r = await fetch("/api/records/history", { cache: "no-store" }).catch(() => null);
      const found = r?.ok ? ((await r.json().catch(() => null)) as SavedSettingsLine[] | null) : null;
      if (!on) return;
      if (found) setLines(toSettingsLines(found)); else setFailed(true);
    })();
    return () => { on = false; };
  }, []);
  if (failed) return <p role="alert">The history did not load. The portal does not answer right now.</p>;
  return lines ? <Lines lines={lines} /> : <p role="status">Loading…</p>;
}

function Lines({ lines }: { lines: SettingsLine[] }) {
  const scopes = useScopes();
  const [kind, setKind] = useState("");
  const kinds = [...new Set(lines.map((l) => l.kind))].map((id) => ({ id, label: KIND_LABELS[id] }));
  const found = lines.filter((l) => !kind || l.kind === kind);
  if (!lines.length) return <p className="empty">No changes yet.</p>;
  return (
    <>
      <div className="view-options"><SelectField label="Part" value={kind} empty="All settings" options={kinds} onChange={setKind} /></div>
      <ul className="rows">{found.map((l) => (
        <li key={l.id}>
          <div><b>{l.name}</b><small>{KIND_LABELS[l.kind]} · {placeName(l.scope, scopes)} · {l.did === "added" ? "added" : l.did === "removed" ? "removed" : "changed"} by {l.by}</small>{l.changes.map((c) => <small key={c}>{c}</small>)}</div>
          <When at={l.at} />
        </li>
      ))}</ul>
    </>
  );
}

export function HistoryView() {
  return (
    <section className="panel">
      <h2>Change history</h2>
      <p>{isSignedIn() ? "The last 200 changes to shared settings in the places you run. Rights of people are not in this list." : "Changes made in this browser."} Messages already in the outbox keep the text they had.</p>
      {isSignedIn() ? <SharedHistory /> : <LocalHistory />}
    </section>
  );
}
