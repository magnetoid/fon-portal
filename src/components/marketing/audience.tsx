"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { addPause, blockAddress, BOUGHT, emptySegment, endPause, inSegment, liftBlock, linkOrder, maybeSame, membersOf, merge, personLabel, removeSegment, saveProfile, saveSegment, SEND_CHANNELS, target, undoMerge, unlinkOrder, validOrders, wants, type Person, type Segment, type SendChannel } from "@/data/audience";
import { changeConsent } from "@/data/commercial-store";
import { channelLabel, mayReceive, withdraw } from "@/data/consent";
import { changeAudience } from "@/data/marketing-store";
import { useScopes } from "@/data/setup-store";
import { personName, scopeLabel } from "@/data/work";
import { When } from "../cases/parts";
import { dateText, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, SelectField, TextField } from "../work/fields";
import { Modal } from "../work/modal";
import { MarketingPage, useMarketingData, usePeople } from "./parts";
import Link from "next/link";

const FN = "Audience CRM";
type Data = ReturnType<typeof useMarketingData>;
type A = ReturnType<typeof usePeople>;

export function AudienceScreen() {
  const d = useMarketingData(FN);
  const a = usePeople();
  const scopes = useScopes();
  const [open, setOpen] = useState(useSearchParams().get("person") ?? "");
  const [query, setQuery] = useState("");
  const [segmentId, setSegmentId] = useState("");
  const [channel, setChannel] = useState("");
  const [market, setMarket] = useState("");
  const [segment, setSegment] = useState<Segment | null>(null);
  const [joining, setJoining] = useState<[Person, Person] | null>(null);
  const [problem, setProblem] = useState("");
  // People belong to the events they asked about or bought for, and the role sees only those.
  const people = a.people.filter((p) => wants(p, d.scope) || p.orders.some((o) => o.scope === d.scope));
  const reach = (p: Person, c: SendChannel) => !target(a.s, p, { id: "", scope: d.scope, purpose: "promo", channel: c, skipBuyers: false }, d.today).reason;
  const groups = a.s.segments.filter((x) => x.scope === "company" || x.scope === d.scope);
  const group = groups.find((x) => x.id === segmentId);
  const shown = people.filter((p) => (!group || inSegment(group, p, d.today)) && (!channel || reach(p, channel as SendChannel)) && (!market || p.market === market) && `${p.name} ${p.contacts.map((c) => `${c.email} ${c.phone} ${c.id}`).join(" ")}`.toLowerCase().includes(query.trim().toLowerCase()));
  const pairs = maybeSame(a.s, people);
  const chosen = people.find((p) => p.id === open);
  return (
    <MarketingPage d={d} title={FN} note="One person, all their addresses, and what each address agreed to.">
      {pairs.length ? <section className="panel" aria-label="Maybe one person"><h2>Maybe one person</h2><p>Nothing is joined by itself. Two people can share a phone or a name.</p><ul className="rows">{pairs.map(([x, y, why]) => <li key={x.id + y.id}><div><b>{personLabel(x)} and {personLabel(y)}</b><small>{why}</small></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => setJoining([x, y])}>Look closer</button> : null}</li>)}</ul></section> : null}
      <section className="panel stacked" aria-label="Groups">
        <header><div><h2>Groups</h2><p>Counted again each time. The numbers are people of this event who may get news now.</p></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => setSegment(emptySegment(d.scope))}>New group</button> : null}</header>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Groups and channels"><table className="work-table entry money-table"><thead><tr>{["Group", "People", ...SEND_CHANNELS.map((c) => c.label), "Also in"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{groups.map((x) => {
          const members = membersOf(a.s, people, x.id, d.today);
          const also = groups.filter((y) => y !== x).map((y) => [y.name, members.filter((p) => inSegment(y, p, d.today)).length] as const).filter(([, n]) => n);
          return <tr key={x.id}><th scope="row">{d.canEdit ? <button type="button" className="text-button" onClick={() => setSegment(x)}>{x.name}</button> : x.name}<small>{x.scope === "company" ? "Every event" : scopeLabel(scopes, x.scope)}</small></th><td>{members.length}</td>{SEND_CHANNELS.map((c) => <td key={c.id}>{members.filter((p) => reach(p, c.id)).length}</td>)}<td>{also.map(([name, n]) => `${name}: ${n}`).join(", ") || "–"}</td></tr>;
        })}</tbody></table></div>
        <Problem text={problem} />
      </section>
      <section className="panel stacked" aria-label="People">
        <h2>People</h2>
        <div className="view-options">
          <TextField label="Search" type="search" placeholder="Name, email, phone or ID" value={query} onChange={setQuery} />
          <SelectField label="Group" value={segmentId} empty="Everybody" options={groups.map((x) => ({ id: x.id, label: x.name }))} onChange={setSegmentId} />
          <SelectField label="May get" value={channel} empty="Any" options={SEND_CHANNELS} onChange={setChannel} />
          <SelectField label="Market" value={market} empty="All markets" options={[...new Set(people.map((p) => p.market))].filter(Boolean).map((x) => ({ id: x, label: x }))} onChange={setMarket} />
        </div>
        {shown.length ? <ul className="rows">{shown.map((p) => <li key={p.id}><div><button type="button" className="text-button" onClick={() => setOpen(p.id)}><b>{personLabel(p)}</b></button><small>{p.contacts.map((c) => c.email).join(", ")}{p.market ? ` · ${p.market}` : ""} · {validOrders(p).length} {validOrders(p).length === 1 ? "order" : "orders"}</small></div><span className="inline-actions wrap">{SEND_CHANNELS.filter((c) => reach(p, c.id)).map((c) => <span key={c.id} className="badge badge-done">{c.label}</span>)}{SEND_CHANNELS.some((c) => reach(p, c.id)) ? null : <span className="badge">No news</span>}</span></li>)}</ul> : <p className="empty">Nobody matches.</p>}
        <p className="quiet">People join through the <Link href="/forms">consent form</Link>. A journalist or a name on a ticket never becomes a contact here.</p>
      </section>
      {chosen ? <PersonRecord d={d} a={a} p={chosen} onClose={() => setOpen("")} /> : null}
      {joining ? (
        <FormModal title="Is this one person?" saveLabel="Join them" initial={{ keep: joining[0].id, proof: "" }} onClose={() => setJoining(null)} onSave={(r) => changeAudience((s, act) => merge(s, r.keep, joining.find((p) => p.id !== r.keep)!.id, r.proof, act))}>
          {(r, set) => <><p>Each address keeps its own permissions. You can undo this later.</p><SelectField label="Keep the name of" value={r.keep} options={joining.map((p) => ({ id: p.id, label: `${personLabel(p)}, ${p.contacts[0].email}` }))} onChange={(keep) => set({ keep })} /><TextField label="How do you know?" value={r.proof} onChange={(proof) => set({ proof })} /></>}
        </FormModal>
      ) : null}
      {segment ? (
        <FormModal title={segment.id ? `Edit ${segment.name}` : "New group"} initial={segment} onClose={() => setSegment(null)} onSave={(r) => changeAudience((s) => saveSegment(s, r))}>
          {(r, set) => (
            <>
              <TextField label="Name" value={r.name} onChange={(name) => set({ name })} />
              <div className="record-fields two">
                <SelectField label="Interested in" value={r.interest} empty="Any event" options={scopes.filter((x) => x.id !== "company")} onChange={(interest) => set({ interest })} />
                <SelectField label="Tickets" value={r.bought} empty="Does not matter" options={BOUGHT} onChange={(v) => set({ bought: v as Segment["bought"] })} />
                {r.bought === "event" ? <SelectField label="Bought for" value={r.event} empty="Choose" options={scopes.filter((x) => x.id !== "company")} onChange={(event) => set({ event })} /> : null}
                <TextField label="Market" value={r.market} onChange={(m) => set({ market: m })} />
                <NumberField label="Quiet for at least this many days" min={1} value={r.quietDays} onChange={(quietDays) => set({ quietDays })} />
                <SelectField label="Used in" value={r.scope} options={[{ id: "company", label: "Every event" }, { id: d.scope, label: scopeLabel(scopes, d.scope) }]} onChange={(scope) => set({ scope })} />
              </div>
              <p role="status">{people.filter((p) => inSegment(r, p, d.today)).length} people of this event match now.</p>
              {r.id ? <button type="button" className="text-button" onClick={() => { setProblem(changeAudience((s) => removeSegment(s, r.id))); setSegment(null); }}>Remove this group</button> : null}
            </>
          )}
        </FormModal>
      ) : null}
    </MarketingPage>
  );
}

function PersonRecord({ d, a, p, onClose }: { d: Data; a: A; p: Person; onClose: () => void }) {
  const scopes = useScopes();
  const [doing, setDoing] = useState("");
  const [problem, setProblem] = useState("");
  const [reason, setReason] = useState<null | { title: string; run: (text: string) => string }>(null);
  const ids = p.contacts.map((c) => c.id);
  const pauses = a.s.pauses.filter((x) => ids.includes(x.contactId));
  const merges = a.s.merges.filter((m) => !m.undone && ids.includes(m.other));
  const mine = a.s.runs.flatMap((r) => { const g = r.given.some((x) => ids.includes(x.contactId)); const held = r.held.find((x) => ids.includes(x.personId)); const m = a.s.messages.find((x) => x.id === r.messageId)!; return g || held ? [{ at: r.at, title: g ? `On the send list: ${m.name}` : `Left out of ${m.name}`, note: g ? channelLabel(r.channel) : held!.reason }] : []; });
  const history = [
    ...p.contacts.flatMap((c) => c.records.map((r) => ({ at: r.at, title: `${channelLabel(r.channel)}: ${r.granted ? "agreed" : "withdrawn"}`, note: `${c.email} · ${r.source} · ${scopeLabel(scopes, r.scope)} · sentence version ${r.wording}` }))),
    ...p.interests.map((i) => ({ at: i.at, title: `Interested in ${i.scope === "company" ? "every event" : scopeLabel(scopes, i.scope)}`, note: i.source })),
    ...p.orders.map((o) => ({ at: o.at, title: `Bought order ${o.order}`, note: `${scopeLabel(scopes, o.scope)} · ${o.proof}` })), ...mine,
  ].toSorted((x, y) => y.at.localeCompare(x.at));
  const free = a.orders.filter((o) => o.scope === d.scope && !a.s.purchases.some((x) => !x.removed && x.scope === o.scope && x.order === o.ref));
  const contacts = p.contacts.map((c) => ({ id: c.id, label: c.email }));
  const close = () => setDoing("");
  return (
    <>
      <Modal label={`Person ${p.id}`} onClose={onClose}>
        <article className="record">
          <h1 className="form-title">{personLabel(p)}</h1>
          <p>{p.market || "No market"} · {p.id}</p>
          <section className="record-section" aria-label="Addresses">
            <h2>Addresses</h2>
            {p.contacts.map((c) => (
              <div key={c.id} className="stacked"><p><b>{c.email}</b>{c.phone ? `, ${c.phone}` : ""}</p>
                <ul className="rows">{SEND_CHANNELS.filter((x) => x.id === "email" || c.phone).map((x) => { const block = a.s.blocks.find((b) => b.contactId === c.id && b.channel === x.id && !b.lifted); return <li key={x.id}><div><b>{x.label}</b><small>{block ? `Does not work: ${block.reason}` : mayReceive(c, x.id) ? "Agreed" : "No permission"}</small></div>{d.canEdit ? <span className="inline-actions wrap">{mayReceive(c, x.id) ? <button type="button" className="text-button" onClick={() => setProblem(changeConsent((s, act) => withdraw(s, c.id, x.id, `Asked us, recorded by ${personName(act.by)}`, act)))}>Withdraw<span className="sr-only"> {x.label}</span></button> : null}{block ? <button type="button" className="text-button" onClick={() => changeAudience((s, act) => liftBlock(s, block.id, act))}>Works again</button> : <button type="button" className="text-button" onClick={() => setReason({ title: `${x.label} came back`, run: (t) => changeAudience((s, act) => blockAddress(s, c.id, x.id, t, act)) })}>Came back<span className="sr-only">, {x.label}</span></button>}</span> : null}</li>; })}</ul>
              </div>
            ))}
            {merges.map((m) => <p key={m.id} className="quiet">Joined: {m.proof}, {personName(m.by)}. {d.canEdit ? <button type="button" className="text-button" onClick={() => setReason({ title: "Separate these people", run: (t) => changeAudience((s, act) => undoMerge(s, m.id, t, act)) })}>Separate again</button> : null}</p>)}
          </section>
          <section className="record-section" aria-label="Orders">
            <h2>Orders</h2>
            {p.orders.length ? <ul className="rows">{p.orders.map((o) => <li key={o.id}><div><b>{o.order}</b><small>{scopeLabel(scopes, o.scope)} · {o.valid ? dateText(o.date) : "Refunded, or not in Finance"}{o.holders ? ` · tickets for ${o.holders}, who agreed to nothing here` : ""}</small></div>{d.canEdit ? <button type="button" className="text-button" onClick={() => setReason({ title: `${o.order} is not theirs`, run: (t) => changeAudience((s) => unlinkOrder(s, o.id, t)) })}>Not theirs</button> : null}</li>)}</ul> : <p className="quiet">No orders are linked.</p>}
          </section>
          {pauses.length ? <section className="record-section" aria-label="Pauses"><h2>Pauses</h2><ul className="rows">{pauses.map((x) => <li key={x.id}><div><b>{x.scope === "company" ? "Every event" : scopeLabel(scopes, x.scope)}{x.until ? `, until ${dateText(x.until)}` : ""}</b><small>{x.reason}</small></div>{d.canEdit ? <button type="button" className="text-button" onClick={() => changeAudience((s) => endPause(s, x.id))}>End</button> : null}</li>)}</ul></section> : null}
          <Problem text={problem} />
          {d.canEdit ? <div className="inline-actions wrap"><button type="button" className="button" onClick={() => setDoing("profile")}>Name and market</button>{free.length ? <button type="button" className="button" onClick={() => setDoing("order")}>Link an order</button> : null}<button type="button" className="button" onClick={() => setDoing("pause")}>Pause news</button></div> : null}
          <section className="record-section" aria-label="History"><h2>History</h2><ul className="rows">{history.map((h, i) => <li key={i}><div><b>{h.title}</b><small>{h.note} · <When at={h.at} /></small></div></li>)}</ul></section>
        </article>
      </Modal>
      {doing === "profile" ? <FormModal title="Name and market" initial={{ id: p.id, name: p.name, market: p.market }} onClose={close} onSave={(r) => changeAudience((s) => saveProfile(s, r))}>{(r, set) => <div className="record-fields two"><TextField label="Name" value={r.name} onChange={(name) => set({ name })} /><TextField label="Market" value={r.market} onChange={(market) => set({ market })} /></div>}</FormModal> : null}
      {doing === "order" ? <FormModal title="Link an order" initial={{ scope: d.scope, order: "", contactId: p.contacts[0].id, holders: "", proof: "" }} onClose={close} onSave={(r) => changeAudience((s, act) => linkOrder(s, a.orders, r, act))}>{(r, set) => <><div className="record-fields two"><SelectField label="Order" value={r.order} empty="Choose" options={free.map((o) => ({ id: o.ref, label: `${o.ref}, ${o.tickets} tickets` }))} onChange={(order) => set({ order })} /><SelectField label="Bought with" value={r.contactId} options={contacts} onChange={(contactId) => set({ contactId })} /></div><TextField label="How do you know?" value={r.proof} onChange={(proof) => set({ proof })} /><TextField label="Names on the tickets" value={r.holders} onChange={(holders) => set({ holders })} /></>}</FormModal> : null}
      {doing === "pause" ? <FormModal title="Pause news" initial={{ contactId: p.contacts[0].id, scope: d.scope, until: null as string | null, reason: "" }} onClose={close} onSave={(r) => changeAudience((s, act) => addPause(s, r, d.today, act))}>{(r, set) => <><div className="record-fields two"><SelectField label="For" value={r.scope} options={[{ id: d.scope, label: scopeLabel(scopes, d.scope) }, { id: "company", label: "Every event" }]} onChange={(scope) => set({ scope })} /><DateField label="Until, empty means always" value={r.until} onSave={(until) => set({ until })} /></div><TextField label="Why" value={r.reason} onChange={(x) => set({ reason: x })} /></>}</FormModal> : null}
      {reason ? <FormModal title={reason.title} initial={{ text: "" }} onClose={() => setReason(null)} onSave={(r) => reason.run(r.text)}>{(r, set) => <TextField label="What happened" value={r.text} onChange={(text) => set({ text })} />}</FormModal> : null}
    </>
  );
}
