/**
 * What an address of the library opens for somebody without an account: files to look at, or a request to answer with files.
 * The database gives whole records only to this server. `shareView` and `intakeView` pick what the page shows, and nothing else leaves.
 */
import { createHash } from "node:crypto";
import { PARTY } from "@/data/cases";
import { list, maybe, name, oneOf, realLink, link, shape, text, yes, type Check } from "@/data/checks";
import { ADDRESS } from "@/data/files";
import { asOwner } from "@/data/me";
import { EMPTY_MEDIA, intakeView, KINDS, shareView, submitFiles, type Asset, type Intake, type SentInput, type Share } from "@/data/media";
import { isBusinessInput, whyNotSaved } from "@/data/shared-business";
import { todayAtFon } from "./outside";

export type Linked = { version: number; names: { id: string; name: string }[]; files: Asset[] } & ({ kind: "mediashare"; record: Share } | { kind: "mediaintake"; record: Intake });
type Shown = Extract<ReturnType<typeof shareView>, { open: true }>;
/** All that a browser outside ever gets. */
export type LinkPage = { kind: "share"; view: Shown } | { kind: "intake"; view: ReturnType<typeof intakeView> };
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
    const view = shareView({ ...EMPTY_MEDIA, assets: l.files, shares: [l.record] }, l.record, todayAtFon(now));
    if (!view.open) return null;
    return { kind: "share", view };
  });
}
/** Files of the portal get an address that this link may open. Other addresses stay as they are. */
export function forLink(page: LinkPage, tag: string): LinkPage {
  if (page.kind !== "share") return page;
  const to = (x: string) => { const m = ADDRESS.exec(x); return m ? `${pathOf(tag)}/${m[1]}/${m[2] ?? ""}` : x; };
  return { ...page, view: { ...page.view, files: page.view.files.map((f) => ({ ...f, preview: to(f.preview), link: to(f.link) })) } };
}
/** Whether the page shows exactly this file. */
export const showsFile = (page: LinkPage | null, id: string) => page?.kind === "share" && page.view.files.some((f) => [f.preview, f.link].some((x) => ADDRESS.exec(x)?.[1] === id));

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
