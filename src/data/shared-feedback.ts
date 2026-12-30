/** Feedback between the portal and its database. The picture travels apart from the words. */
import { KINDS, type Context, type Feedback } from "./feedback";
import { isRecord, isText, isUuid } from "./shared-work";

export type FeedbackInput = Pick<Feedback, "id" | "kind" | "text" | "done" | "context"> & { version: number };
export type SavedFeedback = FeedbackInput & { by: string; at: string; picture: boolean };
/** The web servers in front take no more than 1 MB at once, and a picture grows by a third on its way. */
export const MAX_PICTURE = 700_000;

export const toFeedbackInput = ({ id, kind, text, done, context }: Feedback, version: number): FeedbackInput => ({ id, kind, text, done, version, context });
export function toFeedback({ version: _seen, ...f }: SavedFeedback, here?: Feedback): Feedback {
  return here?.pictureUnsent && !f.picture ? { ...f, picture: true, pictureUnsent: true } : f;
}

const FACTS = ["path", "title", "episode", "role", "person", "dialog", "browser", "screen", "language", "zone"];
const isList = (x: unknown, keys: string[]) => Array.isArray(x) && x.length <= 200 && x.every((l) => isRecord(l) && Object.keys(l).every((k) => keys.includes(k)) && keys.every((k) => isText(l[k], 5000)));
const isContext = (c: unknown): c is Context => isRecord(c) && FACTS.every((k) => isText(c[k], 2000)) && isList(c.errors, ["at", "kind", "text"]) && isList(c.steps, ["at", "text"])
  && Object.keys(c).every((k) => [...FACTS, "errors", "steps"].includes(k));
export function isFeedbackInput(x: unknown): x is FeedbackInput {
  return isRecord(x) && isUuid(x.id) && KINDS.some((k) => k.id === x.kind) && isText(x.text, 10_000) && !!x.text.trim() && typeof x.done === "boolean"
    && Number.isInteger(x.version) && (x.version as number) >= 0 && isContext(x.context);
}
