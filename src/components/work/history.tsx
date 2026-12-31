"use client";

import { useEffect, useState } from "react";
import { isSignedIn } from "@/data/me";
import { getEpisodes, useScopes } from "@/data/setup-store";
import { isSharedWork } from "@/data/shared-work";
import { changeText, type HistoryLine } from "@/data/work-changes";
import { useLocalHistory } from "@/data/work-history";
import type { WorkItem } from "@/data/work";
import { getWork } from "@/data/work-store";
import { When } from "../shared/activity";

/** Who changed what, and when. */
export function History({ item }: { item: WorkItem }) {
  const [open, setOpen] = useState(false);
  const shared = isSignedIn() && isSharedWork(item, getWork(), getEpisodes());
  return (
    <details className="record-section history" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>History</summary>
      {!open ? null : shared ? <SharedLines item={item} /> : <LocalLines id={item.id} />}
    </details>
  );
}

const LocalLines = ({ id }: { id: string }) => <Lines lines={useLocalHistory(id)} none="No changes since the history began in this browser." />;

/** Leaves a moment for a change that is still on its way to the database. */
const SETTLE = 1500;
function SharedLines({ item }: { item: WorkItem }) {
  const [lines, setLines] = useState<HistoryLine[] | null>(null);
  const [failed, setFailed] = useState(false);
  const known = !!lines;
  useEffect(() => {
    let on = true;
    const timer = setTimeout(async () => {
      const r = await fetch(`/api/work/history?id=${encodeURIComponent(item.id)}`, { cache: "no-store" }).catch(() => null);
      const found = r?.ok ? ((await r.json().catch(() => null)) as HistoryLine[] | null) : null;
      if (!on) return;
      setFailed(!found);
      if (found) setLines(found);
    }, known ? SETTLE : 0);
    return () => { on = false; clearTimeout(timer); };
    // Every change of the item brings a new line.
  }, [item, known]);
  if (failed) return <p role="alert">The history did not load. The portal does not answer right now.</p>;
  return lines ? <Lines lines={lines} none="No changes yet." /> : <p role="status">Loading…</p>;
}

function Lines({ lines, none }: { lines: HistoryLine[]; none: string }) {
  const scopes = useScopes();
  if (!lines.length) return <p className="quiet">{none}</p>;
  return <ul className="rows">{lines.map((l) => <li key={l.id}><div><b>{l.by}</b>{l.made ? <small>Added it</small> : null}{l.changes.map((c) => <small key={c.field}>{changeText(c, scopes)}</small>)}</div><When at={l.at} /></li>)}</ul>;
}
