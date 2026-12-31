"use client";

import Link from "next/link";
import { artistUses } from "@/data/artist-use";
import type { ApprovalState } from "@/data/artists";
import { useArtists } from "@/data/artists-store";
import type { Asset, Version } from "@/data/media";
import { changeMedia } from "@/data/media-store";
import { useAccess } from "@/data/settings-store";
import { inEpisode } from "@/data/work";
import { useState } from "react";
import { Checks } from "../media/parts";
import { FormModal } from "../settings/form-modal";
import { useWorkspace } from "../workspace";
import { usageText } from "./parts";

const LABEL: Record<ApprovalState, [string, string]> = { waiting: ["Artist has not answered", "review"], changes: ["Artist asked for changes", "blocked"], approved: ["Artist approved", "done"], expired: ["Artist permission ended", "blocked"], revoked: ["Artist permission ended", "blocked"] };

/** What the artist allowed for this version: where, in which places of the world and until when. */
export function ArtistUseList({ asset, version, today, canEdit = false }: { asset: Asset; version: Version; today: string; canEdit?: boolean }) {
  const s = useArtists();
  const { roleId } = useWorkspace();
  const may = useAccess(roleId);
  const [linking, setLinking] = useState(false);
  const uses = artistUses(s, asset, version, today);
  const open = s.approvals.filter((a) => { const b = s.bookings.find((x) => x.id === a.bookingId); return !!b && may("Artist approvals", b.scope, "read") && (asset.scope === "company" || inEpisode(b, asset.scope)); });
  const mayLink = canEdit && open.length > 0;
  if (!uses.length && !mayLink) return null;
  return (
    <section className="artist-use" aria-label="Artist permission">
      <h3>Artist permission</h3>
      {uses.length ? <ul className="rows">{uses.map((x) => <li key={x.a.id}><div>{may("Artist approvals", x.scope, "read") ? <Link href={`/artist-approvals?approval=${encodeURIComponent(x.a.id)}`}><b>{x.artist}</b></Link> : <b>{x.artist}</b>}<small>{x.a.title}, version {x.v.n} · {usageText(x.v.use)}</small>{x.a.revoked ? <small className="loss">{x.a.revoked}</small> : x.other ? <small className="loss">The artist was asked about another file than this version. Ask again before you use it.</small> : null}</div><span className={`badge badge-${LABEL[x.state][1]}`}>{LABEL[x.state][0]}</span></li>)}</ul> : <p className="quiet">No artist was asked about this file.</p>}
      {mayLink ? <button type="button" className="text-button" onClick={() => setLinking(true)}>Link an artist approval</button> : null}
      {linking ? <FormModal title="Link an artist approval" initial={{ ids: asset.approvalIds ?? [] }} onClose={() => setLinking(false)} onSave={(r) => changeMedia((m) => ({ ...m, assets: m.assets.map((x) => (x.id === asset.id ? { ...x, approvalIds: r.ids } : x)) }))}>{(r, set) => <><p>An approval of the same file address is found by itself. Link one by hand when the artist saw the file somewhere else.</p><Checks label="Approvals" options={open.map((a) => ({ id: a.id, label: `${s.bookings.find((b) => b.id === a.bookingId)!.artist}: ${a.title}` }))} value={r.ids} onChange={(ids) => set({ ids })} /></>}</FormModal> : null}
    </section>
  );
}
