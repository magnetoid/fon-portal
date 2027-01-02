/** Chat between the portal and its database. */
import { isShared as isSharedEvent } from "./events";
import { isSignedIn } from "./me";
import type { Episode } from "./setup";
import { channelName, REACTIONS, roomName, SAMPLE_SHARED, type ChatMessage, type Room } from "./shared";
import { isRecordId } from "./shared-pages";
import { isRecord, isText, isUuid } from "./shared-work";

/** One thing somebody did. It waits in this browser until the database has it. */
export type ChatOp =
  | { do: "channel"; id: string; name: string; scope: string; /** With this it is private. */ members?: string[] }
  | { do: "people"; id: string; add: string[]; remove: string[] }
  | { do: "message"; id: string; roomId: string; text: string; parentId: string | null; workId: string | null; assetIds: string[] }
  | { do: "react"; id: string; emoji: string; on: boolean }
  | { do: "seen"; roomId: string; at: string };
/** `people` are the two of a direct conversation, or everybody in a private channel. */
export type SavedRoom = { id: string; kind: Room["kind"]; name: string; scope: string; people: (string | null)[]; private?: true; madeBy?: string | null };
export type ChatAnswer = { rooms: SavedRoom[]; messages: ChatMessage[]; seen: Record<string, string>; /** The number of the last change in this answer. */ after: number; more: boolean };

/** Both people make the same id, so there is one conversation. */
export const directId = (a: string, b: string) => `dm:${[a, b].sort().join(":")}`;
const isDirectId = (x: string) => /^dm:[0-9a-f-]{36}:[0-9a-f-]{36}$/.test(x);
const SAMPLES = new Set(SAMPLE_SHARED.rooms.map((r) => r.id));
/** Samples, channels of drafts and sample events, and conversations with sample people stay in this browser. */
export const isSharedRoom = (r: Room, episodes: Episode[]) =>
  !SAMPLES.has(r.id) && (r.kind === "dm" ? isDirectId(r.id) : isRecordId(r.id) && (r.scope === "company" || episodes.some((e) => e.id === r.scope && isSharedEvent(e))));
/** Tells somebody who is signed in which conversations nobody else receives. */
export const roomLabel = (r: Room, episodes: Episode[]) => (isSignedIn() && !isSharedRoom(r, episodes) ? `${roomName(r)} (${SAMPLES.has(r.id) ? "sample" : "this browser only"})` : roomName(r));

export function toRoom(s: SavedRoom, me: string): Room {
  if (s.kind === "channel") return { id: s.id, kind: s.kind, name: s.name, scope: s.scope, ...(s.private ? { members: s.people.filter((p) => p !== null), madeBy: s.madeBy ?? "" } : {}) };
  return { id: s.id, kind: s.kind, name: "", scope: "company", personId: s.people.find((p) => p !== me) ?? undefined };
}

const arePeople = (x: unknown) => Array.isArray(x) && x.length <= 200 && x.every(isUuid);
const isRoomId = (x: unknown) => isRecordId(x) || (typeof x === "string" && isDirectId(x));
export function isChatOp(x: unknown): x is ChatOp {
  if (!isRecord(x)) return false;
  switch (x.do) {
    case "channel": return isRecordId(x.id) && isText(x.name, 80) && !!x.name && channelName(x.name) === x.name && isText(x.scope, 80) && (x.members === undefined || arePeople(x.members));
    case "people": return isRecordId(x.id) && arePeople(x.add) && arePeople(x.remove);
    case "message": return isUuid(x.id) && isRoomId(x.roomId) && isText(x.text, 10_000) && (x.parentId === null || isUuid(x.parentId)) && (x.workId === null || isRecordId(x.workId))
      && Array.isArray(x.assetIds) && x.assetIds.length <= 50 && x.assetIds.every((a) => isText(a, 200)) && (!!x.text.trim() || !!x.workId || x.assetIds.length > 0);
    case "react": return isUuid(x.id) && REACTIONS.includes(x.emoji as string) && typeof x.on === "boolean";
    case "seen": return (x.roomId === "@me" || isRoomId(x.roomId)) && isText(x.at, 40) && !Number.isNaN(Date.parse(x.at));
    default: return false;
  }
}
