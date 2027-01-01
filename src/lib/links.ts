/**
 * What an address opens for somebody without an account: files to look at, a request to answer with files, or an issued guide.
 * The database gives whole records only to this server. `shareView`, `intakeView` and `guideView` pick what the page shows, and nothing else leaves.
 */
import { createHash } from "node:crypto";
import { PARTY } from "@/data/cases";
import { list, maybe, name, oneOf, realLink, link, shape, text, yes, type Check } from "@/data/checks";
import { guideView, type Guide, type GuideLink, type GuideView } from "@/data/creative";
import { ADDRESS } from "@/data/files";
import { asOwner } from "@/data/me";
import { EMPTY_MEDIA, intakeView, KINDS, shareState, shareView, submitFiles, type Asset, type Intake, type SentInput, type Share } from "@/data/media";
import { readLink, type PageLink, type SeenPage } from "@/data/page-share";
import { isBusinessInput, whyNotSaved } from "@/data/shared-business";
import { todayAtFon } from "./outside";

export type Linked = { version: number; names: { id: string; name: string }[]; files: Asset[] } & ({ kind: "mediashare"; record: Share } | { kind: "mediaintake"; record: Intake } | { kind: "page"; record: Pick<PageLink, "copy" | "channel" | "download" | "until" | "revoked">; scope: string } | { kind: "guidelink"; record: GuideLink; guide: Guide; episode: string; newer: GuideView["newer"]; /** Files that may not leave now, as "asset n". */ held: Record<string, string> });
type Shown = Extract<ReturnType<typeof shareView>, { open: true }>;
/** All that a browser outside ever gets. */
export type LinkPage = { kind: "share"; view: Shown } | { kind: "intake"; view: ReturnType<typeof intakeView> } | { kind: "guide"; view: GuideView } | { kind: "page"; view: SeenPage };
export const NOT_OPEN = "This link is not open. It ended, or it is not complete. Ask the person who sent it.";

export const isKey = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{43}$/.test(x);
export const hashOf = (key: string) => createHash("sha256").update(key).digest("hex");
/** One browser can have several links open, so each has its own folder and its own cookie. */
export const tagOf = (hash: string) => hash.slice(0, 16);
export const cookieOf = (tag: string) => `fon-link-${tag}`;
export const pathOf = (tag: string) => `/shared/files/${tag}`;

export function drawLink(l: Linked, now = new Date()): LinkPage | null {
  return asOwner("", l.names, (): LinkPage | null => {
    if (l.kind === "mediaintake") return { kind: "intake", view: intakeView(l.record) };
    if (l.kind === "guidelink") return shareState(l.record, todayAtFon(now)) === "open" ? { kind: "guide", view: guideView(l.guide, l.record, l.episode, l.newer, (f) => l.held[`${f.assetId} ${f.n}`] ?? "") } : null;
    if (l.kind === "page") { const seen = readLink({ ...EMPTY_MEDIA, assets: l.files }, l.record, { scope: l.scope }, todayAtFon(now)); return seen.open ? { kind: "page", view: seen } : null; }
    const view = shareView({ ...EMPTY_MEDIA, assets: l.files, shares: [l.record] }, l.record, todayAtFon(now));
    if (!view.open) return null;
    return { kind: "share", view };
  });
}
/** Files of the portal get an address that this link may open. Other addresses stay as they are. */
export function forLink(page: LinkPage, tag: string): LinkPage {
  if (page.kind === "intake") return page;
  const to = (x: string) => { const m = ADDRESS.exec(x); return m ? `${pathOf(tag)}/${m[1]}/${m[2] ?? ""}` : x; };
  if (page.kind === "page") return { kind: "page", view: { ...page.view, parts: page.view.parts.map((p) => (p.file ? { ...p, link: to(p.link), file: { ...p.file, picture: to(p.file.picture) } } : p)) } };
  const moved = <T extends { preview: string; link: string }>(files: T[]) => files.map((f) => ({ ...f, preview: to(f.preview), link: to(f.link) }));
  return page.kind === "guide" ? { kind: "guide", view: { ...page.view, files: moved(page.view.files) } } : { kind: "share", view: { ...page.view, files: moved(page.view.files) } };
}
/** Whether the page shows exactly this file. */
export const showsFile = (page: LinkPage | null, id: string) => (page?.kind === "page" ? page.view.parts.some((p) => p.file && [p.file.picture, p.link].some((x) => ADDRESS.exec(x)?.[1] === id)) : (page?.kind === "share" || page?.kind === "guide") && page.view.files.some((f: { preview: string; link: string }) => [f.preview, f.link].some((x) => ADDRESS.exec(x)?.[1] === id)));

const isSent: Check = shape({ credit: name, declared: yes, files: list(shape({ name, kind: oneOf(KINDS.map((k) => k.id)), link: realLink, preview: maybe(link), replaces: text(80) }), 200) });
/** The request with one more receipt, or a sentence that says why nothing changes. */
export function sendFiles(l: Linked, input: unknown, now = new Date()): Intake | string {
  if (l.kind !== "mediaintake" || !isSent(input)) return "This is not complete, or it is too long.";
  const old = l.record, sent = input as SentInput;
  const free = new Set(intakeView(old).receipts.flatMap((r) => r.files).filter((f) => !f.replaced).map((f) => f.id));
  const picked = sent.files.map((f) => f.replaces).filter(Boolean);
  if (picked.some((x) => !free.has(x)) || new Set(picked).size < picked.length) return "The file you want to replace was already replaced. Look at the list again.";
  return asOwner("", l.names, (): Intake | string => {
    const next = submitFiles({ ...EMPTY_MEDIA, intakes: [old] }, old.id, sent, now.toISOString());
    if (typeof next === "string") return next;
    const record = JSON.parse(JSON.stringify(next.intakes[0])) as Intake;
    if (!isBusinessInput({ kind: "mediaintake", version: l.version, record })) return "This is not complete, or it is too long.";
    return whyNotSaved("mediaintake", old, record, PARTY) || record;
  });
}
