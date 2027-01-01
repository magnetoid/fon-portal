/**
 * Creative work between the portal and its database: ideas, decisions, notes, questions, what an episode needs, the work for it, issued guides, their links, and lessons.
 * shared-growth.ts puts them together with everything else. Titles, owners and dates of the work are tasks, and files are in the library.
 */
import { act, FIXED, link, list, LONG, maybe, maybeDay, name, oneOf, orNull, realLink, shape, text, time, who, whole, yes, type Check } from "./checks";
import { CHOICES, LEVELS, STEPS, type Guide, type GuideLink, type Lesson, type Piece, type Question } from "./creative";
import { CHANNELS } from "./media";
import { isSharedId } from "./numbering";
import type { Helpers } from "./shared-money";
import { isBlock, isRecordId, isSamplePage } from "./shared-pages";
import { isRecord, isUuid } from "./shared-work";

/** Where each kind is kept, in the order in which they are saved. */
export const CREATIVE_LISTS = {
  idea: ["creative", "ideas"], pick: ["creative", "decisions"], remark: ["creative", "remarks"], question: ["creative", "questions"], deliverable: ["creative", "outputs"], lesson: ["creative", "lessons"],
  piece: ["creative", "pieces"], guide: ["creative", "guides"], guidelink: ["creative", "links"],
} as const;
export type CreativeKind = keyof typeof CREATIVE_LISTS;
export const CREATIVE_KINDS = Object.keys(CREATIVE_LISTS) as CreativeKind[];
export const isCreativeKind = (kind: string): kind is CreativeKind => Object.hasOwn(CREATIVE_LISTS, kind);
type Any = Record<string, unknown>;

/** A decision is the only one with its number in its step, so two people cannot both make the next one. A sample of the same step has another name, or it would hide the real one. */
export const creativeId = (kind: CreativeKind, r: Any) => (kind === "pick" ? `${isUuid(r.by) ? "v" : "sample"}-${r.scope}-${r.stepId}-${r.n}` : String(r.id));
export type CreativeNeed = [CreativeKind | "mediafile", string];
/** The task of a piece and the page of a guide are saved by others. The database says when they are not there yet. */
export function creativeNeeds(kind: CreativeKind, r: Any): CreativeNeed[] {
  const file = (id: unknown): CreativeNeed[] => (id ? [["mediafile", String(id)]] : []);
  switch (kind) {
    case "idea": return file(r.assetId);
    case "pick": return [["idea", String(r.ideaId)]];
    case "lesson": { const x = r as unknown as Lesson; return [...file(x.assetId), ...(x.verified ? [["lesson", x.verified.againstId] as CreativeNeed] : [])]; }
    case "piece": { const x = r as unknown as Piece; return [["deliverable", x.outputId], ...file(x.result?.assetId), ...(x.refs ?? []).flatMap((f) => file(f.assetId)), ...(x.lessons ?? []).map((id): CreativeNeed => ["lesson", id])]; }
    case "guide": return (r as unknown as Guide).files.flatMap((f) => file(f.assetId));
    case "guidelink": return [["guide", String(r.guideId)]];
    default: return [];
  }
}
/** Whether somebody made it while signed in. */
export const creativeMade = (kind: CreativeKind, r: Any, isPerson: (x: unknown) => boolean): boolean =>
  (kind === "pick" ? isPerson(r.by) : kind === "piece" ? isSharedId(r.outputId) : kind === "guide" ? isPerson(r.by) && !isSamplePage(String(r.pageId)) : isSharedId(r.id));

/* ---------- What the portal's server accepts ---------- */

const id = isSharedId as Check, scope: Check = (x) => name(x) && text(80)(x), n: Check = (x) => whole(x) && x !== 0;
const choice = oneOf(CHOICES.map((c) => c.id)), part = oneOf(STEPS.flatMap((s) => s.parts)), channel = oneOf(["", ...CHANNELS]);
const ref = shape({ assetId: id, pin: orNull(n) });
export const CREATIVE_CHECKS: Record<CreativeKind, Check> = {
  idea: shape({ id, scope, stepId: choice, title: name, text: LONG, link, assetId: (x) => x === "" || isSharedId(x), ...act }),
  pick: shape({ id: text(200), scope, stepId: choice, n, ideaId: id, title: name, text: LONG, level: oneOf(LEVELS.map((l) => l.id)), reason: LONG, ...act }),
  remark: shape({ id, scope, stepId: part, text: (x) => LONG(x) && !!(x as string).trim(), ...act }),
  question: shape({ id, scope, text: (x) => LONG(x) && !!(x as string).trim(), ownerId: who, due: maybeDay, answer: orNull(shape({ text: LONG, ...act })), ...act }),
  deliverable: shape({ id, scope, title: name, templateId: text(80), quantity: (x) => n(x) && (x as number) <= 50, channel, size: text(), format: text(), follows: list(choice, 50) }),
  piece: shape({
    id: (x) => typeof x === "string" && /^cr-[a-z0-9]{7}-\d{1,2}$/.test(x), scope, outputId: id, objective: LONG, audience: LONG, copy: LONG, design: link,
    basis: (x) => isRecord(x) && Object.entries(x).every(([k, v]) => choice(k) && whole(v)), result: orNull(shape({ assetId: id, pin: n })), refs: maybe(list(ref, 200)), lessons: maybe(list(id, 200)),
  }),
  guide: shape({
    id: isRecordId as Check, pageId: isRecordId as Check, scope, n, title: name, blocks: list(isBlock, 2000), print: (x) => typeof x === "string" && /^[0-9a-f]{16}$/.test(x), note: LONG, ...act,
    files: list(shape({ assetId: id, name, n, filename: text(), link: realLink, preview: link }), 1000),
  }),
  guidelink: shape({
    id, scope, code: (x) => typeof x === "string" && /^GL-[A-Z0-9]{6}$/.test(x), guideId: isRecordId as Check, audience: name, download: yes, until: maybeDay, revoked: orNull(shape(act)),
    log: list(shape({ text: LONG, ...act }), 1000), ...act,
  }),
  lesson: shape({
    id, scope, title: name, assetId: id, pin: n, channel: oneOf(CHANNELS), market: name, audience: name, objective: name, from: maybeDay, to: maybeDay, seen: whole, results: whole, hypothesis: name, lesson: LONG,
    verified: orNull(shape({ againstId: id, by: who, at: time })), ...act,
  }),
};

/* ---------- What may change ---------- */

/** As whyGrowthNotSaved. Rights, and what has to be true between two records, are checked by the database. */
export function creativeRules(kind: CreativeKind, before: unknown, after: unknown, { need, kept, stamp, only, made }: Helpers) {
  if (kind === "idea") { only("title", "text", "link", "assetId"); made(); }
  else if (kind === "pick") { const x = after as { n: number; reason: string }; only(); made(); need(x.n === 1 || !!x.reason.trim(), "Say why the choice changes. Finished work will be checked against it."); }
  else if (kind === "remark" || kind === "guide") { only(); made(); }
  else if (kind === "question") { only("answer"); made(); stamp((before as Question | null)?.answer, (after as Question).answer); }
  else if (kind === "guidelink") {
    const old = before as GuideLink | null, x = after as GuideLink;
    only("audience", "download", "until", "revoked", "log"); made(); kept(old?.log, x.log); stamp(old?.revoked, x.revoked);
    need(!old?.revoked, "This link was switched off. Make a new one.");
  }
  else if (kind === "deliverable") only("title", "templateId", "quantity", "channel", "size", "format", "follows");
  else if (kind === "piece") only("objective", "audience", "copy", "design", "basis", "result", "refs", "lessons");
  else {
    const old = before as Lesson | null, x = after as Lesson;
    made(); need(!old || old.scope === x.scope, FIXED);
    // What was confirmed stays as it was compared.
    if (old?.verified) only();
    stamp(old?.verified, x.verified);
    need(!x.verified || (!!x.lesson.trim() && x.verified.againstId !== x.id), "Write what we learned.");
    need(!!x.from && !!x.to && x.to >= x.from && x.seen! > 0 && x.results! <= x.seen!, "The results cannot be more than the people who saw it.");
  }
}
