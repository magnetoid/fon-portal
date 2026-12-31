"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { approvalState, APPROVAL_TYPES, askApproval, bookingById, CHANNELS, revoke, whyNot, type Approval, type Use } from "@/data/artists";
import { changeArtists } from "@/data/artists-store";
import { linkText } from "@/data/files";
import { useAccess } from "@/data/settings-store";
import { inEpisode, personName } from "@/data/work";
import { When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { useWorkspace } from "../workspace";
import { ApprovalBadge, Area, ArtistsPage, bookingHref, usageText, useArtistData } from "./parts";

const href = (id: string) => `/artist-approvals?approval=${id}`;

export function ApprovalsScreen() {
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const { s, today } = useArtistData();
  const asked = useSearchParams().get("approval");
  const [adding, setAdding] = useState(false);
  const scopeOf = (a: Approval) => bookingById(s, a.bookingId).scope;
  const readable = s.approvals.filter((a) => may("Artist approvals", scopeOf(a), "read"));
  const approval = readable.find((a) => a.id === asked);
  const list = readable.filter((a) => inEpisode({ scope: scopeOf(a) }, episodeId));
  const artists = s.bookings.filter((b) => !b.ended && inEpisode(b, episodeId) && may("Artist approvals", b.scope, "edit"));
  return (
    <ArtistsPage title="Artist approvals" note="What the artist must approve before it is used." needs="Artist approvals" action={artists.length && !asked ? <button type="button" className="button button-primary" onClick={() => setAdding(true)}>Ask for approval</button> : undefined}>
      {approval ? <ApprovalView key={approval.id} a={approval} canEdit={may("Artist approvals", scopeOf(approval), "edit")} /> : asked ? <p className="empty">This item does not exist here, or your role cannot open it. <Link href="/artist-approvals">All approvals</Link></p> : list.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Approvals">
          <table className="work-table entry">
            <thead><tr>{["Item", "Artist", "State", "Permission", "Artist note"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
            <tbody>{list.map((a) => {
              const v = a.versions.at(-1)!;
              return <tr key={a.id}><th scope="row"><Link href={href(a.id)}>{a.title}</Link><small>{a.type}, version {v.n}</small></th><td>{bookingById(s, a.bookingId).artist}</td><td><ApprovalBadge state={approvalState(a, today)} /></td><td>{usageText(v.use)}</td><td>{v.note || "–"}</td></tr>;
            })}</tbody>
          </table>
        </div>
      ) : <p className="empty">Nothing was sent for approval here.</p>}
      {adding && artists.length ? <AskForm artists={artists.map((b) => ({ id: b.id, label: b.artist }))} onClose={() => setAdding(false)} /> : null}
    </ArtistsPage>
  );
}

function AskForm({ a, artists, onClose }: { a?: Approval; artists: { id: string; label: string }[]; onClose: () => void }) {
  const router = useRouter();
  const v = a?.versions.at(-1);
  const use: Use = v?.use ?? { channels: [], territory: "Worldwide", from: null, until: null };
  // Remembered from the start, so the same form sent from two tabs makes one version.
  const [seen] = useState(a?.versions.length ?? 0);
  return (
    <FormModal title={a ? `New version of ${a.title}` : "Ask for approval"} saveLabel={`Send version ${seen + 1}`} initial={{ bookingId: a?.bookingId ?? artists[0].id, title: a?.title ?? "", type: a?.type ?? "Photo", link: "", use }} onClose={onClose} onSave={(r) => {
      let id = a?.id ?? "";
      const failed = changeArtists((s, act) => {
        const next = askApproval(s, { ...r, id: a?.id ?? null, seen }, act);
        if (typeof next !== "string" && !a) id = next.approvals.at(-1)!.id;
        return next;
      });
      if (failed) return failed;
      if (!a) router.push(href(id));
    }}>
      {(r, set) => {
        const change = (x: Partial<Use>) => set({ use: { ...r.use, ...x } });
        return (
          <>
            <div className="record-fields two">
              {a ? null : <SelectField label="Artist" value={r.bookingId} options={artists} onChange={(bookingId) => set({ bookingId })} />}
              <TextField label="What to approve" value={r.title} onChange={(title) => set({ title })} />
              <SelectField label="Type" value={r.type} options={APPROVAL_TYPES} onChange={(type) => set({ type })} />
              <FileField label="Link to the file" value={r.link} onChange={(link) => set({ link })} />
              <TextField label="Countries" value={r.use.territory} onChange={(territory) => change({ territory })} />
              <DateField label="Used from" value={r.use.from} onSave={(from) => change({ from })} />
              <DateField label="Used until" value={r.use.until} onSave={(until) => change({ until })} />
            </div>
            <fieldset className="plain stacked checks"><legend>Where it will be used</legend>{CHANNELS.map((c) => <label key={c} className="check"><input type="checkbox" checked={r.use.channels.includes(c)} onChange={(e) => change({ channels: e.target.checked ? [...r.use.channels, c] : r.use.channels.filter((x) => x !== c) })} /> {c}</label>)}</fieldset>
            {a ? <p className="quiet stacked">The approval of version {seen} does not cover this file or a wider use.</p> : null}
          </>
        );
      }}
    </FormModal>
  );
}

function ApprovalView({ a, canEdit }: { a: Approval; canEdit: boolean }) {
  const { s, today } = useArtistData();
  const b = bookingById(s, a.bookingId);
  const [form, setForm] = useState<"version" | "revoke" | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  return (
    <div className="setup">
      <p className="record-path"><Link href="/artist-approvals">Artist approvals</Link> / {b.artist}</p>
      <section className="panel" aria-label={a.title}>
        <header><div><h2>{a.title}</h2><p>{a.type} · {b.artist}</p></div><ApprovalBadge state={approvalState(a, today)} /></header>
        <div className="inline-actions wrap">
          <Link className="button button-small button-primary" href={bookingHref(b.id, "artist")}>Preview artist-facing screen</Link>
          {canEdit && !b.ended ? <button type="button" className="button button-small" onClick={() => setForm("version")}>Send a new version</button> : null}
          {canEdit && !a.revoked ? <button type="button" className="text-button" onClick={() => setForm("revoke")}>End the permission</button> : null}
        </div>
        {a.revoked ? <p className="returned stacked">The permission ended: {a.revoked}</p> : null}
      </section>
      <div className="split">
        <section className="panel" aria-label="May we use it">
          <h2>May we use it?</h2>
          <DateField label="On this day" value={day || null} onSave={(d) => d && setPicked(d)} />
          <ul className="rows stacked">{CHANNELS.map((c) => { const no = day ? whyNot(s, a, c, day) : ""; return <li key={c}><div><b>{c}</b>{no ? <small>{no}</small> : null}</div><span className={`badge badge-${no ? "blocked" : "done"}`}>{no ? "No" : "Yes"}</span></li>; })}</ul>
        </section>
        <section className="panel" aria-label="Versions">
          <h2>Versions</h2>
          {a.versions.toReversed().map((v) => (
            <article key={v.n} className="revision">
              <p><b>Version {v.n}</b> {personName(v.by)} <When at={v.at} /></p>
              <p><a href={v.link} target="_blank" rel="noopener noreferrer">{linkText(v.link)}</a></p><p><small>{usageText(v.use)}</small></p>
              <p>{v.answer === "approved" ? "Approved by the artist" : v.answer === "changes" ? `Changes asked: ${v.note}` : "Waiting for the artist"}</p>
            </article>
          ))}
        </section>
      </div>
      {form === "version" ? <AskForm a={a} artists={[]} onClose={() => setForm(null)} /> : form === "revoke" ? (
        <FormModal title="End this permission" saveLabel="End permission" initial={{ reason: "" }} onClose={() => setForm(null)} onSave={(r) => changeArtists((x) => revoke(x, a.id, r.reason))}>
          {(r, set) => <><p>Copies already downloaded or printed have to be withdrawn by hand.</p><Area label="Why it ends" value={r.reason} onChange={(reason) => set({ reason })} /></>}
        </FormModal>
      ) : null}
    </div>
  );
}
