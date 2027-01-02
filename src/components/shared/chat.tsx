"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { channelName, mayTakeOut, openMention, REACTIONS, roomName, roomsFor, unreadIn, type ChatMessage, type Room } from "@/data/shared";
import { changeMembers, markRead, react, saveDraft, saveShared, sendMessage, useShared } from "@/data/shared-store";
import { isSignedIn } from "@/data/me";
import { directId, isSharedRoom, roomLabel } from "@/data/shared-chat";
import { isUuid } from "@/data/shared-work";
import { getEpisodes, usePlaces, useScopes, useSetup } from "@/data/setup-store";
import { CURRENT_PERSON_ID, filterWork, PEOPLE, personName } from "@/data/work";
import { useWork } from "@/data/work-store";
import { Icon } from "../icon";
import { FormModal } from "../settings/form-modal";
import { useWorkspace } from "../workspace";
import { OPTIONS, SelectField, TextField } from "../work/fields";
import { recordHref } from "../work/work-record";
import { ActivityRows, roomHref, Text, useActivity, When } from "./activity";
import { usePickList } from "./pick-list";
import { SharedNote } from "./sample-shared";
import { TabRow } from "../tab-row";
import { PickFile } from "../media/parts";
import { SuggestChange } from "../settings/suggest-change";
import { FileChip } from "./file-chip";
import { MailTab } from "./mail";

const TABS = [{ id: "chat", label: "Chat" }, { id: "email", label: "Email" }, { id: "activity", label: "Activity" }];

export function ChatScreen() {
  const params = useSearchParams();
  const tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "chat";
  return (
    <div className="work">
      <h1 className="sr-only">Chat</h1>
      <TabRow className="chat-tabs" label="Chat views">{TABS.map((t) => <Link key={t.id} href={{ pathname: "/chat", query: { tab: t.id } }} aria-current={t.id === tab ? "page" : undefined}>{t.label}</Link>)}</TabRow>
      {tab === "chat" ? <Rooms askedRoom={params.get("room")} threadId={params.get("thread")} /> : tab === "activity" ? <Activity /> : (
        <MailTab />
      )}
      <SharedNote shared="Channels are shared with the staff of their event, and company channels with all staff. A private channel is only for the people in it, and a direct message only for the two of you. Sample conversations and email stay in this browser only.">Sample messages, saved in this browser only. Nobody else receives what you write.</SharedNote>
    </div>
  );
}

function Rooms({ askedRoom, threadId }: { askedRoom: string | null; threadId: string | null }) {
  const { rooms, messages, read } = useShared();
  const { episodeId } = useWorkspace();
  const { episodes } = useSetup();
  const router = useRouter();
  const [adding, setAdding] = useState(false), [managing, setManaging] = useState("");
  const shown = roomsFor(rooms, episodeId);
  const room = rooms.find((r) => r.id === askedRoom) ?? shown[0];
  const inRoom = messages.filter((m) => m.roomId === room?.id).sort((a, b) => a.at.localeCompare(b.at));
  const parent = inRoom.find((m) => m.id === threadId && !m.parentId);
  const roomId = room?.id;
  useEffect(() => { if (roomId) markRead(roomId); }, [roomId, messages.length]);

  const list = (kind: Room["kind"], title: string, none: string) => {
    const some = shown.filter((r) => r.kind === kind);
    return (
      <section aria-label={title}>
        <h2>{title}</h2>
        {some.map((r) => {
          const unread = unreadIn(messages, read, r.id);
          return <Link key={r.id} href={roomHref(r.id)} aria-current={r.id === roomId ? "page" : undefined}><span>{roomLabel(r, episodes)}{r.members ? <><Icon name="lock" size={14} /><span className="sr-only"> private</span></> : null}</span>{unread ? <b className="unread">{unread}<span className="sr-only"> unread</span></b> : null}</Link>;
        })}
        {some.length ? null : <p className="quiet">{none}</p>}
      </section>
    );
  };
  return (
    <div className={parent ? "chat with-thread" : "chat"}>
      <nav aria-label="Conversations">
        <button type="button" className="button button-small" onClick={() => setAdding(true)}>New channel or message</button>
        {list("channel", "Channels", "No channels yet")}
        {list("dm", "Direct messages", "No direct messages yet")}
      </nav>
      {room ? (
        <section className="conversation" aria-label={roomName(room)}>
          <header><h2>{roomName(room)}{room.members ? <Icon name="lock" size={14} /> : null}</h2>{room.members ? <button type="button" className="button button-small" onClick={() => setManaging(room.id)}>{room.members.length} {room.members.length === 1 ? "person" : "people"}</button> : null}{isSignedIn() && !isSharedRoom(room, episodes) ? <small>Only in this browser. Nobody else receives what you write here.</small> : null}</header>
          <Messages key={room.id} messages={inRoom.filter((m) => !m.parentId)} replies={(id) => inRoom.filter((m) => m.parentId === id).length} threadHref={(id) => roomHref(room.id, id)} />
          <Composer key={`c-${room.id}`} room={room} />
        </section>
      ) : <p className="empty">Start a channel to begin.</p>}
      {room && parent ? (
        <section className="conversation thread" aria-label="Replies">
          <header><h2>Replies</h2><Link href={roomHref(room.id)}>Close</Link></header>
          <Messages key={parent.id} messages={[parent, ...inRoom.filter((m) => m.parentId === parent.id)]} />
          <Composer key={`t-${parent.id}`} room={room} parentId={parent.id} />
        </section>
      ) : null}
      {room?.members && managing === room.id ? <RoomPeople key={room.id} room={room} onClose={() => setManaging("")} onLeft={() => router.push("/chat")} /> : null}
      {adding ? (
        <NewRoom rooms={rooms} onClose={() => setAdding(false)} onReady={(id) => router.push(`/chat?room=${encodeURIComponent(id)}`)} />
      ) : null}
    </div>
  );
}

const choices = (real: boolean, taken: string[]) => OPTIONS.people.filter((p) => p.id !== CURRENT_PERSON_ID && !taken.includes(p.id) && (!real || isUuid(p.id)));
/** People of a private channel. `mayRemove` says who has a button to take them off. */
function PickPeople({ people, onChange, mayRemove }: { people: string[]; onChange: (people: string[]) => void; mayRemove: (id: string) => boolean }) {
  return (
    <>
      <SelectField label="Add a person" value="" empty="Choose" options={choices(isSignedIn(), people)} onChange={(id) => { if (id) onChange([...people, id]); }} />
      <ul className="rows" aria-label="People in this channel">
        {[CURRENT_PERSON_ID, ...people.filter((id) => id !== CURRENT_PERSON_ID)].map((id) => (
          <li key={id}>
            <div><b>{personName(id)}</b>{id === CURRENT_PERSON_ID ? <small>You</small> : null}</div>
            {id !== CURRENT_PERSON_ID && mayRemove(id) ? <button type="button" className="text-button" aria-label={`Take out ${personName(id)}`} onClick={() => onChange(people.filter((x) => x !== id))}>Take out</button> : null}
          </li>
        ))}
      </ul>
    </>
  );
}

function RoomPeople({ room, onClose, onLeft }: { room: Room; onClose: () => void; onLeft: () => void }) {
  const before = room.members!;
  return (
    <FormModal title={`People in ${roomName(room)}`} initial={{ people: before }} saveLabel="Save people" onClose={onClose} onSave={({ people }) => {
      const add = people.filter((id) => !before.includes(id)), remove = before.filter((id) => !people.includes(id));
      if (add.length || remove.length) changeMembers(room.id, add, remove);
    }}>
      {(r, set) => (
        <>
          <p>Only these people see the channel. Somebody new can also read what was written before. Somebody you take out loses all of it.</p>
          <PickPeople people={r.people} onChange={(people) => set({ people })} mayRemove={(id) => mayTakeOut(room) || !before.includes(id)} />
          {before.length > 1 ? <button type="button" className="text-button" onClick={() => { if (window.confirm(`Leave ${roomName(room)}? You will not see its messages any more.`)) { changeMembers(room.id, [], [CURRENT_PERSON_ID]); onClose(); onLeft(); } }}>Leave this channel</button> : null}
        </>
      )}
    </FormModal>
  );
}

function NewRoom({ rooms, onClose, onReady }: { rooms: Room[]; onClose: () => void; onReady: (id: string) => void }) {
  const scopes = usePlaces();
  const real = isSignedIn();
  return (
    <FormModal title="New channel or message" initial={{ kind: "channel", name: "", scope: "company", personId: "", secret: false, people: [] as string[] }} saveLabel="Start" onClose={onClose} onSave={(r) => {
      if (r.kind === "dm") {
        if (!r.personId) return "Choose a person.";
        const id = real ? directId(CURRENT_PERSON_ID, r.personId) : `dm-${r.personId}`;
        if (!rooms.some((x) => x.id === id)) saveShared("rooms", { id, kind: "dm", name: personName(r.personId), scope: "company", personId: r.personId });
        return onReady(id);
      }
      const name = channelName(r.name);
      if (!name) return "Enter a channel name.";
      if (name.length > 80) return "Use a shorter name.";
      if (!r.secret && rooms.some((x) => x.kind === "channel" && !x.members && x.name === name && (!real || (x.scope === r.scope && isSharedRoom(x, getEpisodes()))))) return `# ${name} already exists.`;
      const id = crypto.randomUUID();
      saveShared("rooms", { id, kind: "channel", name, scope: r.scope, ...(r.secret ? { members: [CURRENT_PERSON_ID, ...r.people], madeBy: CURRENT_PERSON_ID } : {}) });
      onReady(id);
    }}>
      {(r, set) => (
        <>
        <div className="record-fields">
          <SelectField label="Kind" value={r.kind} options={[{ id: "channel", label: "Channel" }, { id: "dm", label: "Direct message" }]} onChange={(kind) => set({ kind })} />
          {r.kind === "dm" ? <SelectField label="Person" value={r.personId} empty="Choose" options={OPTIONS.people.filter((p) => p.id !== CURRENT_PERSON_ID && (!real || isUuid(p.id)))} onChange={(personId) => set({ personId })} /> : (
            <><TextField label="Channel name" value={r.name} onChange={(name) => set({ name })} /><SelectField label="Episode" value={r.scope} options={scopes} onChange={(scope) => set({ scope })} /></>
          )}
        </div>
        {r.kind === "channel" ? <label className="check"><input type="checkbox" checked={r.secret} onChange={(e) => set({ secret: e.target.checked })} /> Private: only the people you choose see it</label> : null}
        {r.kind === "channel" && r.secret ? <PickPeople people={r.people} onChange={(people) => set({ people })} mayRemove={() => true} /> : null}
        </>
      )}
    </FormModal>
  );
}

function Messages({ messages, replies, threadHref }: { messages: ChatMessage[]; replies?: (id: string) => number; threadHref?: (id: string) => ReturnType<typeof roomHref> }) {
  const work = useWork();
  const { rooms } = useShared();
  const [suggesting, setSuggesting] = useState<ChatMessage | null>(null);
  const from = rooms.find((r) => r.id === suggesting?.roomId);
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [messages.length]);
  if (!messages.length) return <p className="empty messages">No messages yet. Start the conversation below.</p>;
  return (
    <>
    <ol className="messages" ref={box} tabIndex={0} aria-label="Messages">
      {messages.map((m) => {
        const item = work.find((w) => w.id === m.workId);
        const count = replies?.(m.id) ?? 0;
        return (
          <li key={m.id}>
            <b>{personName(m.authorId)}</b> <When at={m.at} />{m.unsent ? <small> Not sent yet</small> : null}
            {m.text ? <Text text={m.text} /> : null}
            {m.workId ? item ? <Link className="attached" href={{ pathname: "/projects-tasks", query: recordHref(item.id).query }}>{item.type === "project" ? "Project" : "Task"}: {item.title}</Link> : <p className="quiet">The attached work is not available.</p> : null}
            {m.assetIds?.map((id) => <FileChip key={id} id={id} />)}
            <div className="message-tools">
              {threadHref ? <Link href={threadHref(m.id)} className={count ? "has" : ""}>{count ? `${count} ${count === 1 ? "reply" : "replies"}` : "Reply"}</Link> : null}
              {REACTIONS.map((emoji) => {
                const people = m.reactions[emoji] ?? [];
                return <button key={emoji} type="button" className={people.length ? "has" : ""} aria-pressed={people.includes(CURRENT_PERSON_ID)} aria-label={`React ${emoji}`} title={people.map(personName).join(", ")} onClick={() => react(m.id, emoji)}>{emoji}{people.length ? ` ${people.length}` : ""}</button>;
              })}
              {m.text ? <button type="button" aria-label="Suggest for company knowledge" title="Suggest for company knowledge" onClick={() => setSuggesting(m)}>Suggest</button> : null}
            </div>
          </li>
        );
      })}
    </ol>
    {suggesting && from ? <SuggestChange text={suggesting.text} scope={from.scope} from={{ kind: "chat", label: `Chat, ${roomName(from)}, ${personName(suggesting.authorId)}`, href: `/chat?room=${encodeURIComponent(from.id)}${suggesting.parentId ? `&thread=${suggesting.parentId}` : ""}` }} onClose={() => setSuggesting(null)} /> : null}
    </>
  );
}

function Composer({ room, parentId = null }: { room: Room; parentId?: string | null }) {
  const { drafts } = useShared();
  const work = useWork();
  const scopes = useScopes();
  const { episodeId } = useWorkspace();
  const [workId, setWorkId] = useState("");
  const [attaching, setAttaching] = useState(false);
  const [files, setFiles] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const key = parentId ?? room.id;
  const text = drafts[key] ?? "";
  const mention = openMention(text, room.members);
  const menu = usePickList("People", mention.people.map((p) => ({ id: p.id, label: p.name })), (id) => saveDraft(key, `${text.slice(0, mention.start)}@${PEOPLE.find((p) => p.id === id)!.name} `));
  const canSend = !!text.trim() || !!workId || !!files.length;
  function send() {
    if (!canSend) return;
    sendMessage(room.id, text.trim(), parentId, key, workId || undefined, files);
    setFiles([]);
    setWorkId("");
    setAttaching(false);
  }
  function onKeyDown(event: KeyboardEvent) {
    if (menu.onKey(event)) return;
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  }
  const items = attaching ? (["project", "task"] as const).flatMap((type) => filterWork(work, { type, episodeId, scopes })) : [];
  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <span className="writer">
        <textarea rows={2} aria-label={parentId ? "Write a reply" : `Message ${roomName(room)}`} placeholder={parentId ? "Reply…" : `Message ${roomName(room)}`} value={text} onKeyDown={onKeyDown} onChange={(e) => { menu.reopen(); saveDraft(key, e.target.value); }} />
        {menu.list}
      </span>
      {attaching ? <SelectField label="Attach work" value={workId} empty="None" options={items.map((i) => ({ id: i.id, label: i.title }))} onChange={setWorkId} /> : null}
      {files.length ? <p className="inline-actions wrap">{files.map((id) => <FileChip key={id} id={id} onRemove={() => setFiles(files.filter((x) => x !== id))} />)}</p> : null}
      <div>
        <button type="button" className="button button-small" onClick={() => setPicking(true)}>Attach file</button>
        <button type="button" className="button button-small" aria-expanded={attaching} onClick={() => { setAttaching(!attaching); setWorkId(""); }}>Attach work</button>
        <small>Enter sends, Shift+Enter starts a new line</small>
        <button className="button button-small button-primary" disabled={!canSend}>Send</button>
      </div>
      {picking ? <PickFile title="Attach a file" scope={room.scope} saveLabel="Attach" pin={false} onPick={(r) => { if (!files.includes(r.assetId)) setFiles([...files, r.assetId]); }} onClose={() => setPicking(false)} /> : null}
    </form>
  );
}

function Activity() {
  const feed = useActivity();
  return (
    <section className="panel">
      <h2>Activity</h2>
      <p>Messages for you, comments on work, and comments on pages that name you or answer you.</p>
      <ActivityRows list={feed} />
      {feed.length ? null : <p className="empty">Nothing yet.</p>}
    </section>
  );
}
