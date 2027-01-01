/**
 * A page shared with people outside. They read a copy that somebody published, never the page being written,
 * and the terms of the link hold for every file on it.
 */
import type { Act } from "./cases";
import { same } from "./checks";
import { assetById, previewOf, problemWith, versionOf, type Kind, type Media } from "./media";
import { isSignedIn } from "./me";
import { codeOf, nextId } from "./numbering";
import type { Block, BlockType, Page } from "./shared";
import { safeLink } from "./work";

export type PageCopy = { n: number; title: string; blocks: Block[] } & Act;
export type PageLink = {
  id: string; code: string; pageId: string; audience: string; /** What the files on the page are used for. */ channel: string;
  download: boolean; until: string | null; copy: PageCopy; revoked: null | Act; log: ({ text: string } & Act)[];
};
export type LinkInput = Pick<PageLink, "audience" | "channel" | "download" | "until">;
export type R = PageLink[] | string;

const swap = (all: PageLink[], next: PageLink) => all.map((x) => (x.id === next.id ? next : x));
const withLog = (x: PageLink, text: string, act: Act): PageLink => ({ ...x, log: [...x.log, { text, ...act }] });
/** The size of a preview is only for staff. Readers outside get the link, never the frame: no permission is on record for the picture in it. */
const published = (blocks: Block[]): Block[] => blocks.map(({ preview: _own, ...b }) => structuredClone(b));
const copyOf = (page: Page, n: number, act: Act): PageCopy => ({ n, title: page.title, blocks: published(page.blocks), ...act });
export const hasFiles = (blocks: Block[]) => blocks.some((b) => b.assetId);
const isEmpty = (page: Page) => !page.blocks.some((b) => b.text.trim() || b.url || b.assetId || b.rows?.flat().some((c) => c.trim()));

function problemOf(input: LinkInput, blocks: Block[], today: string) {
  if (!input.audience.trim()) return "Enter who it is for.";
  if (hasFiles(blocks) && !input.channel) return "This page has files. Choose what they are used for.";
  return input.until && input.until < today ? "Pick a day that has not passed." : "";
}
export function makeLink(all: PageLink[], page: Page, input: LinkInput, today: string, act: Act): R {
  if (isEmpty(page)) return "Write something on the page first.";
  const no = problemOf(input, page.blocks, today);
  if (no) return no;
  const n = Math.max(0, ...all.map((x) => Number(x.id.slice(2))).filter(Number.isInteger)) + 1, own = isSignedIn() ? nextId("g", all) : "";
  return [...all, { ...input, audience: input.audience.trim(), id: own || `pl${n}`, code: own ? codeOf("PG", own) : `PG-${String(n).padStart(3, "0")}`, pageId: page.id, copy: copyOf(page, 1, act), revoked: null, log: [{ text: "Link made with version 1", ...act }] }];
}
export function editLink(all: PageLink[], id: string, input: LinkInput, today: string, act: Act): R {
  const old = all.find((x) => x.id === id);
  if (!old || old.revoked) return "This link was switched off. Make a new one.";
  const no = problemOf(input, old.copy.blocks, today);
  return no || swap(all, withLog({ ...old, ...input, audience: input.audience.trim() }, "Terms changed", act));
}
export const isBehind = (x: PageLink, page: Page) => x.copy.title !== page.title || !same(x.copy.blocks, published(page.blocks));
/** Puts the page as it is now behind the same link. */
export function publishAgain(all: PageLink[], id: string, page: Page, act: Act): R {
  const old = all.find((x) => x.id === id);
  if (!old || old.revoked) return "This link was switched off. Make a new one.";
  if (!isBehind(old, page)) return "They already see the newest text.";
  if (isEmpty(page)) return "The page is empty. Switch the link off instead.";
  if (hasFiles(page.blocks) && !old.channel) return "The page has files now. Edit the link and choose what they are used for.";
  const n = old.copy.n + 1;
  return swap(all, withLog({ ...old, copy: copyOf(page, n, act) }, `Version ${n} published`, act));
}
export const switchOff = (all: PageLink[], id: string, act: Act) => all.map((x) => (x.id === id && !x.revoked ? withLog({ ...x, revoked: act }, "Switched off", act) : x));
export const linkState = (x: Pick<PageLink, "until" | "revoked">, today: string) => (x.revoked ? "off" : x.until && today > x.until ? "ended" : "open");

/** Why a part of the copy is not shown outside. Empty when it is. */
export function whyHeld(m: Media, b: Block, scope: string, channel: string, today: string): string {
  if (b.assetId) {
    const a = assetById(m, b.assetId);
    if (a && a.scope !== "company" && a.scope !== scope) return "It belongs to another episode.";
    return problemWith(m, { assetId: b.assetId, pin: b.pin ?? null }, channel, today);
  }
  return b.type === "image" && b.url ? "It is not in the library, so no permission is on record." : "";
}
const nameOf = (m: Media, b: Block) => (b.assetId && assetById(m, b.assetId)?.name) || b.text || "A picture";
export const heldParts = (m: Media, x: PageLink, scope: string, today: string) => x.copy.blocks.map((b) => ({ id: b.id, name: nameOf(m, b), why: whyHeld(m, b, scope, x.channel, today) })).filter((y) => y.why);

export type SeenPart = { id: string; type: BlockType; text: string; done: boolean; rows: string[][]; /** An address the reader may open. */ link: string; file: null | { name: string; kind: Kind; credit: string; n: number; picture: string } };
/** Exactly what the reader gets. What is held back is not named, and an inside address is not passed on. */
export function readLink(m: Media, x: Pick<PageLink, "copy" | "channel" | "download" | "until" | "revoked"> | undefined, page: Pick<Page, "scope"> | undefined, today: string) {
  if (!x || !page || linkState(x, today) !== "open") return { open: false as const };
  const parts = x.copy.blocks.filter((b) => !whyHeld(m, b, page.scope, x.channel, today)).map((b): SeenPart => {
    const base = { id: b.id, type: b.type, text: b.text, done: !!b.done, rows: b.rows ?? [], file: null };
    if (!b.assetId) return { ...base, link: b.type === "link" ? safeLink(b.url ?? "") || "" : "" };
    const a = assetById(m, b.assetId)!, v = versionOf(m, { assetId: b.assetId, pin: b.pin ?? null })!;
    return { ...base, link: x.download ? v.link : "", file: { name: a.name, kind: a.kind, credit: a.credit, n: v.n, /** An original that is its own picture leaves only with the right to download. */ picture: x.download || v.preview ? previewOf(v) : "" } };
  });
  return { open: true as const, title: x.copy.title, n: x.copy.n, at: x.copy.at, until: x.until, parts };
}
/** An open page, as the reader gets it. */
export type SeenPage = Extract<ReturnType<typeof readLink>, { open: true }>;
