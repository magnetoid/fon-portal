"use client";

import { useState } from "react";
import { endGuideLink, guideView, linksOf, saveGuideLink, type Guide, type GuideLink, type GuideLinkInput, type GuideView } from "@/data/creative";
import { changeCreative } from "@/data/creative-store";
import { isSignedIn } from "@/data/me";
import { problemWith, shareState } from "@/data/media";
import { isSharedId } from "@/data/numbering";
import { personName } from "@/data/work";
import { When } from "../cases/parts";
import { LinkOnce } from "../link-once";
import { Badge } from "../production/parts";
import { dateText } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, TextField } from "../work/fields";
import { Modal } from "../work/modal";
import { GuideOutside } from "./guide-text";
import type { useCreativeData } from "./parts";

const STATES = { open: ["Open", "done"], ended: ["Ended", ""], off: ["Switched off", "blocked"] } as const;
/** Addresses that open this version for people outside. */
export function GuideLinks({ g, d, newer }: { g: Guide; d: ReturnType<typeof useCreativeData>; newer: GuideView["newer"] }) {
  const { s, m, today } = d, canShare = d.can("share"), list = linksOf(s, g.id).toReversed(), name = `version ${g.n} of ${g.title}`;
  const [editing, setEditing] = useState<GuideLink | "new" | null>(null);
  const [linking, setLinking] = useState<GuideLink | null>(null);
  const [seen, setSeen] = useState<GuideLink | null>(null);
  const start: GuideLinkInput = editing && editing !== "new" ? { audience: editing.audience, download: editing.download, until: editing.until } : { audience: "", download: true, until: null };
  return (
    <div className="guide-links">
      {canShare ? <button type="button" className="button button-small" onClick={() => setEditing("new")}>Make a link<span className="sr-only"> for {name}</span></button> : null}
      {list.length ? <ul className="rows" aria-label={`Links for ${name}`}>{list.map((x) => {
        const state = shareState(x, today), [label, colour] = STATES[state];
        return (
          <li key={x.id}><div><b>For {x.audience}</b><small>{x.code} · {x.until ? `until ${dateText(x.until)}` : "no end date"} · {x.download ? "may download the files" : "may only read"} · <Badge colour={colour}>{label}</Badge></small>
            <details className="finance-more"><summary>History</summary><ul className="plain-list">{x.log.toReversed().map((l, i) => <li key={i}>{l.text}, {personName(l.by)}, <When at={l.at} /></li>)}</ul></details></div>
            <span className="inline-actions wrap">
              <button type="button" className="button button-small" onClick={() => setSeen(x)}>What they see<span className="sr-only">: {x.audience}</span></button>
              {canShare && isSignedIn() && state === "open" && isSharedId(x.id) ? <button type="button" className="button button-small button-primary" onClick={() => setLinking(x)}>Get the address<span className="sr-only"> for {x.audience}</span></button> : null}
              {canShare && !x.revoked ? <><button type="button" className="text-button" onClick={() => setEditing(x)}>Edit<span className="sr-only"> the link for {x.audience}</span></button><button type="button" className="text-button" onClick={() => window.confirm("Switch this link off? It cannot be opened again. Copies that somebody already downloaded stay with them.") && changeCreative((c, act) => endGuideLink(c, x.id, act))}>Switch off<span className="sr-only"> the link for {x.audience}</span></button></> : null}
            </span></li>
        );
      })}</ul> : null}
      {editing ? (
        <FormModal title={editing === "new" ? `A link for ${name}` : `Edit the link for ${editing.audience}`} initial={start} onClose={() => setEditing(null)} onSave={(r) => changeCreative((c, act) => saveGuideLink(c, g, editing === "new" ? "" : editing.id, r, today, act))}>
          {(r, set) => <>
            <p>Whoever has the address reads exactly version {g.n}, without an account. When a newer version comes out, the page says so.</p>
            <div className="record-fields two"><TextField label="For whom" value={r.audience} onChange={(audience) => set({ audience })} /><DateField label="Last day" value={r.until} onSave={(until) => set({ until })} /></div>
            <label className="check"><input type="checkbox" checked={r.download} onChange={(e) => set({ download: e.target.checked })} /> They may download the original files</label>
            {r.download ? null : <p className="quiet">Without this they read the guide and see small pictures.</p>}
            {isSignedIn() ? null : <p className="quiet">In this sample portal a link gets no address. Addresses work where people sign in.</p>}
          </>}
        </FormModal>
      ) : null}
      {linking ? <LinkOnce title={`Address for ${linking.audience}`} label="Address" ask={["/api/media/link", { kind: "guidelink", id: linking.id }]} page="/shared" onClose={() => setLinking(null)} intro="Whoever has this address can read the guide, without an account. An address you made for this link before stops working." after={() => `Send it to ${linking.audience} yourself. It works ${linking.until ? `until ${dateText(linking.until)}` : "until you switch the link off"}, and you will not see it again here.`} /> : null}
      {seen ? <Modal label={`What ${seen.audience} see`} onClose={() => setSeen(null)}><p className="quiet">Preview for staff.</p>{shareState(seen, today) === "open" ? <GuideOutside id="guide-outside" seen={guideView(g, seen, d.episode!.name, newer, (f) => problemWith(m, { assetId: f.assetId, pin: f.n }, "", today))} /> : <p>This link is not open any more.</p>}</Modal> : null}
    </div>
  );
}
