import type { ChatMessage } from "@/data/shared";
import { isChatOp, type ChatAnswer, type SavedRoom } from "@/data/shared-chat";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings } from "@/lib/supabase";

const AT_ONCE = 1000;
type RoomRow = { id: string; kind: SavedRoom["kind"]; name: string; scope_id: string | null; first_person: string | null; second_person: string | null; is_private: boolean; created_by: string | null; chat_members: { person_id: string }[] };
type MessageRow = { id: string; room_id: string; author_id: string | null; text: string; at: string; parent_id: string | null; work_id: string | null; asset_ids: string[]; reactions: ChatMessage["reactions"]; step: number };
const time = (at: string) => new Date(at).toISOString();

/** The rooms this person may enter, and what changed in them after a number. Without one, the newest messages. */
export async function GET(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const after = Number(new URL(request.url).searchParams.get("after") ?? 0);
  if (!Number.isSafeInteger(after) || after < 0) return say("This number is not one of ours.", 400);
  const client = await asPerson();
  const list = client.from("chat_messages").select("id,room_id,author_id,text,at,parent_id,work_id,asset_ids,reactions,step").limit(AT_ONCE);
  const [rooms, messages, seen] = await Promise.all([
    client.from("chat_rooms").select("id,kind,name,scope_id,first_person,second_person,is_private,created_by,chat_members(person_id)").order("created_at").order("id").returns<RoomRow[]>(),
    (after ? list.gt("step", after).order("step") : list.order("at", { ascending: false })).returns<MessageRow[]>(),
    client.from("chat_seen").select("room_id,at").returns<{ room_id: string; at: string }[]>(),
  ]);
  if (rooms.error || messages.error || seen.error) return say("The database does not answer right now.", 503);
  const answer: ChatAnswer = {
    rooms: rooms.data.map((r) => ({ id: r.id, kind: r.kind, name: r.name, scope: r.scope_id ?? "company", people: r.kind === "dm" ? [r.first_person, r.second_person] : r.chat_members.map((m) => m.person_id), ...(r.is_private ? { private: true as const, madeBy: r.created_by } : {}) })),
    messages: messages.data.map((m) => ({ id: m.id, roomId: m.room_id, authorId: m.author_id ?? "", text: m.text, at: time(m.at), parentId: m.parent_id, reactions: m.reactions, ...(m.work_id ? { workId: m.work_id } : {}), ...(m.asset_ids.length ? { assetIds: m.asset_ids } : {}) })),
    seen: Object.fromEntries(seen.data.map((x) => [x.room_id, time(x.at)])),
    after: messages.data.reduce((n, m) => Math.max(n, m.step), after), more: messages.data.length === AT_ONCE,
  };
  return Response.json(answer, { headers });
}

/** One thing somebody did in the chat. Sending it twice does it once. */
export async function POST(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const op: unknown = await request.json().catch(() => null);
  if (!isChatOp(op)) return say("This is not complete, or it is too long.", 400);
  const client = await asPerson();
  const { error, status } = op.do === "channel" ? await client.rpc("open_channel", { channel_id: op.id, channel_name: op.name, channel_scope: op.scope, ...(op.members ? { members: op.members } : {}) })
    : op.do === "people" ? await client.rpc("change_channel_people", { channel_id: op.id, add_people: op.add, remove_people: op.remove })
    : op.do === "message" ? await client.rpc("send_message", { message_id: op.id, to_room: op.roomId, message_text: op.text, reply_to: op.parentId, about_work: op.workId, assets: op.assetIds })
    : op.do === "react" ? await client.rpc("react_to_message", { message_id: op.id, emoji: op.emoji, is_on: op.on })
    : await client.rpc("mark_seen", { seen_room: op.roomId, seen_at: op.at });
  return error ? refused(error, status) : Response.json({}, { headers });
}
