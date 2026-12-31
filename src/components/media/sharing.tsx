"use client";

import { useState } from "react";
import { assetById, heldBack, revokeShare, saveShare, shareState, shareView, versionOf, type Ref, type Share, type ShareInput } from "@/data/media";
import { isSignedIn } from "@/data/me";
import { isSharedId } from "@/data/numbering";
import { changeMedia } from "@/data/media-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, personName, scopeLabel } from "@/data/work";
import { When } from "../cases/parts";
import { Badge } from "../production/parts";
import { dateText } from "../purchases/parts";
import { LinkOnce } from "../link-once";
import { FormModal } from "../settings/form-modal";
import { DateField, SelectField, TextField } from "../work/fields";
import { CHANNEL_OPTIONS, MediaPage, PinField, useMediaData } from "./parts";
import { ShareFiles } from "./link-views";

const STATES = { open: ["Open", "done"], ended: ["Ended", ""], off: ["Switched off", "blocked"] } as const;

export function SharingScreen() {
  const d = useMediaData();
  const { m, today } = d;
  const scopes = useScopes();
  const places = scopes.filter((x) => d.may(x.id, "share"));
  const [editing, setEditing] = useState<Share | "new" | null>(null);
  const [seen, setSeen] = useState("");
  const [linking, setLinking] = useState<Share | null>(null);
  const list = m.shares.filter((x) => d.may(x.scope, "read") && inEpisode(x, d.episodeId)).toReversed();
  const start: ShareInput = editing && editing !== "new" ? { scope: editing.scope, title: editing.title, audience: editing.audience, channel: editing.channel, refs: editing.refs, download: editing.download, until: editing.until } : { scope: places.find((x) => x.id === d.episodeId)?.id ?? places.find((x) => x.id !== "company")?.id ?? "", title: "", audience: "", channel: "", refs: [], download: false, until: null };
  return (
    <MediaPage title="Shared links" note="People outside get only the files you choose, and only while the link is open." action={places.length ? <button type="button" className="button button-primary" onClick={() => setEditing("new")}>Make a link</button> : undefined}>
      {list.map((x) => {
        const [label, colour] = STATES[shareState(x, today)];
        const held = shareState(x, today) === "open" ? heldBack(m, x, today) : [];
        const canShare = d.may(x.scope, "share");
        return (
          <section key={x.id} className="panel" aria-label={x.title}>
            <header><div><h2>{x.title}</h2><p>{x.code} · for {x.audience} · {x.channel} · {scopeLabel(scopes, x.scope)} · {x.until ? `until ${dateText(x.until)}` : "no end date"} · {x.download ? "may download" : "may only look"}</p></div><Badge colour={colour}>{label}</Badge></header>
            {held.length ? <ul className="warnings">{held.map((h) => <li key={h.name}>{h.name} is held back. {h.why}</li>)}</ul> : null}
            <ul className="rows">{x.refs.map((r) => <li key={r.assetId}><div><b>{assetById(m, r.assetId)?.name ?? "A file you cannot open"}</b><small>{r.pin ? `Version ${r.pin}, kept` : `Version ${versionOf(m, r)?.n ?? "none"}, follows the newest approved`}</small></div></li>)}</ul>
            <div className="inline-actions wrap">
              <button type="button" className="button button-small" aria-expanded={seen === x.id} onClick={() => setSeen(seen === x.id ? "" : x.id)}>What they see</button>
              {canShare && isSignedIn() && shareState(x, today) === "open" && isSharedId(x.id) && x.refs.every((r) => isSharedId(r.assetId)) ? <button type="button" className="button button-small button-primary" onClick={() => setLinking(x)}>Get the address</button> : null}
              {canShare && !x.revoked ? <><button type="button" className="text-button" onClick={() => setEditing(x)}>Edit</button><button type="button" className="text-button" onClick={() => window.confirm("Switch this link off? It cannot be opened again. Copies that somebody already downloaded stay with them.") && changeMedia((s, act) => revokeShare(s, x.id, act))}>Switch off</button></> : null}
            </div>
            {seen === x.id ? <Recipient x={x} d={d} /> : null}
            <details className="finance-more"><summary>History</summary><ul className="rows">{x.log.toReversed().map((l, i) => <li key={i}><div><b>{l.text}</b><small>{personName(l.by)}, <When at={l.at} /></small></div></li>)}</ul></details>
          </section>
        );
      })}
      {list.length ? null : <p className="empty">No shared links yet.</p>}
      {linking ? <LinkOnce title={`Address for ${linking.audience}`} label="Address" ask={["/api/media/link", { kind: "mediashare", id: linking.id }]} page="/shared" onClose={() => setLinking(null)} intro="Whoever has this address can open the files, without an account. An address you made for this link before stops working." after={() => `Send it to ${linking.audience} yourself. It works ${linking.until ? `until ${dateText(linking.until)}` : "until you switch the link off"}, and you will not see it again here.`} /> : null}
      {editing ? (
        <FormModal title={editing === "new" ? "Make a link" : `Edit ${editing.title}`} initial={start} onClose={() => setEditing(null)} onSave={(r) => changeMedia((s, act) => saveShare(s, editing === "new" ? "" : editing.id, r, today, act))}>
          {(r, set) => {
            const put = (assetId: string, ref: Ref | null) => set({ refs: ref ? [...r.refs.filter((x) => x.assetId !== assetId), ref] : r.refs.filter((x) => x.assetId !== assetId) });
            return (
              <>
                <div className="record-fields two">
                  <TextField label="Title they see" value={r.title} onChange={(title) => set({ title })} />
                  <TextField label="For whom" value={r.audience} onChange={(audience) => set({ audience })} />
                  <SelectField label="Episode" value={r.scope} options={places} onChange={(scope) => set({ scope, refs: [] })} />
                  <SelectField label="What they need the files for" value={r.channel} empty="Choose" options={CHANNEL_OPTIONS} onChange={(channel) => set({ channel })} />
                  <DateField label="Last day" value={r.until} onSave={(until) => set({ until })} />
                </div>
                <label className="check"><input type="checkbox" checked={r.download} onChange={(e) => set({ download: e.target.checked })} /> They may download the originals</label>
                {r.download ? null : <p className="quiet">Without this they see a small picture of each file, and a film does not play.</p>}
                <h3>Files</h3>
                <ul className="rows">{m.assets.filter((a) => (a.scope === "company" || a.scope === r.scope) && d.may(a.scope, "read")).map((a) => {
                  const ref = r.refs.find((x) => x.assetId === a.id);
                  return <li key={a.id}><label className="check"><input type="checkbox" checked={!!ref} onChange={(e) => put(a.id, e.target.checked ? { assetId: a.id, pin: null } : null)} /> {a.name}</label>{ref ? <PinField m={m} r={ref} onChange={(pin) => put(a.id, { assetId: a.id, pin })} /> : null}</li>;
                })}</ul>
              </>
            );
          }}
        </FormModal>
      ) : null}
    </MediaPage>
  );
}

/** Draws only what `shareView` returns, as the page outside does. */
function Recipient({ x, d }: { x: Share; d: ReturnType<typeof useMediaData> }) {
  const seen = shareView(d.m, x, d.today);
  return (
    <div className="revision" role="group" aria-label={`What ${x.audience} see`}>
      <p className="quiet">Preview for staff.</p>
      {seen.open ? <><h3>{seen.title}</h3><ShareFiles seen={seen} /></> : <p>This link is not open any more.</p>}
    </div>
  );
}
