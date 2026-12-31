/** What an artist said about a file of the library. The answer stays on the approval. Here it is only found and shown. */
import { approvalState, bookingById, whyNot, type Approval, type ApprovalState, type ApprovalVersion, type Artists } from "./artists";
import type { Asset, Version } from "./media";

/** `other` is true when the artist was asked about another file than this version. */
export type ArtistUse = { a: Approval; v: ApprovalVersion; artist: string; scope: string; state: ApprovalState; other: boolean };
/** Found by the address of the file, or because somebody linked the approval to the file by hand. */
export function artistUses(s: Artists, asset: Pick<Asset, "versions" | "approvalIds">, version: Pick<Version, "link">, today: string): ArtistUse[] {
  const links = asset.versions.map((v) => v.link);
  return s.approvals.filter((a) => asset.approvalIds?.includes(a.id) || a.versions.some((v) => links.includes(v.link))).map((a) => {
    const v = a.versions.at(-1)!, b = bookingById(s, a.bookingId);
    return { a, v, artist: b.artist, scope: b.scope, state: approvalState(a, today), other: v.link !== version.link };
  });
}
/** Why the artist's answer does not cover this file in that channel on that day. Empty when it does, or when no artist was asked. */
export function artistProblem(s: Artists, asset: Pick<Asset, "versions" | "approvalIds">, version: Pick<Version, "link">, channel: string, today: string): string {
  for (const x of artistUses(s, asset, version, today)) {
    if (x.other) return `${x.artist} was asked about another file than this version.`;
    const why = whyNot(s, x.a, channel || x.v.use.channels[0], today);
    if (why) return `${x.artist}: ${why}`;
  }
  return "";
}
