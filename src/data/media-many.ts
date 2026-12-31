/**
 * Several files at once, and the order they are shown in. A change covers every chosen file or none:
 * when one cannot follow, the answer names it, so nothing is left half done without anybody noticing.
 */
import type { Act } from "./cases";
import { personName } from "./work";
import { toCsv } from "./csv";
import { approved, assetById, editAsset, folderPath, isFavourite, kindLabel, latest, problemWith, putOnShelf, saveShare, STATE, stateOf, toggleFavourite, type Asset, type Folder, type Media, type R, type ShareInput } from "./media";

export const SORTS = [{ id: "", label: "Name" }, { id: "new", label: "Newest first" }, { id: "old", label: "Oldest first" }, { id: "kind", label: "Kind" }, { id: "ending", label: "Permission ends first" }];
const lastDay = (a: Asset) => approved(a)?.use.until ?? "9999";
export function sortAssets(list: Asset[], by: string): Asset[] {
  const name = (a: Asset, b: Asset) => a.name.localeCompare(b.name);
  return list.toSorted((a, b) =>
    (by === "new" ? latest(b).at.localeCompare(latest(a).at) : by === "old" ? latest(a).at.localeCompare(latest(b).at) : by === "kind" ? kindLabel(a.kind).localeCompare(kindLabel(b.kind)) : by === "ending" ? lastDay(a).localeCompare(lastDay(b)) : 0) || name(a, b));
}

/** Folders whose name matches, together with the folders above them, so the tree keeps its shape. */
export function folderTree(m: Media, text: string): { folder: Folder; depth: number }[] {
  const word = text.trim().toLowerCase();
  const below = (parentId: string, depth: number): { folder: Folder; depth: number }[] => m.folders.filter((f) => f.parentId === parentId).sort((a, b) => a.name.localeCompare(b.name)).flatMap((folder) => {
    const rest = below(folder.id, depth + 1);
    return !word || rest.length || folder.name.toLowerCase().includes(word) ? [{ folder, depth }, ...rest] : [];
  });
  return below("", 0);
}

/** Runs one change for each file. Stops with the name of the first file that cannot follow. */
function each(m: Media, ids: string[], change: (m: Media, a: Asset) => R): R {
  if (!ids.length) return "Choose at least one file.";
  let next = m;
  for (const id of ids) {
    const a = assetById(next, id);
    if (!a) return "One of the files is not in the library any more.";
    const r = change(next, a);
    if (typeof r === "string") return r.startsWith(a.name) ? r : `${a.name}: ${r}`;
    next = r;
  }
  return next;
}
export const moveMany = (m: Media, ids: string[], folderId: string, act: Act): R => each(m, ids, (s, a) => editAsset(s, a.id, { ...a, folderId }, act));
export function tagMany(m: Media, ids: string[], words: string, act: Act): R {
  const tags = words.split(",").map((x) => x.trim()).filter(Boolean);
  if (!tags.length) return "Write at least one word.";
  return each(m, ids, (s, a) => editAsset(s, a.id, { ...a, tags: [...a.tags, ...tags.filter((t) => !a.tags.some((x) => x.toLowerCase() === t.toLowerCase()))] }, act));
}
export const favouriteMany = (m: Media, ids: string[], personId: string): R => each(m, ids, (s, a) => (isFavourite(s, personId, a.id) ? s : toggleFavourite(s, personId, a.id)));
export const shelveMany = (m: Media, ids: string[], to: { scope: string; collection: string; channel: string }): R => each(m, ids, (s, a) => putOnShelf(s, { ...to, assetId: a.id, pin: null, note: "" }));
export function shareMany(m: Media, ids: string[], input: Omit<ShareInput, "refs">, today: string, act: Act): R {
  if (!input.scope) return "Choose the episode.";
  const bad = input.channel ? ids.flatMap((id) => { const why = problemWith(m, { assetId: id, pin: null }, input.channel, today); return why ? [`${assetById(m, id)?.name ?? "A file"}: ${why}`] : []; }) : [];
  return bad.length ? `Nothing was shared. ${bad.join(" ")}` : saveShare(m, "", { ...input, refs: ids.map((assetId) => ({ assetId, pin: null })) }, today, act);
}
/** The addresses of the originals. A file that cannot be used now is named, without its address. */
export function filesCsv(m: Media, ids: string[], today: string): string {
  return toCsv([["Name", "Kind", "Version", "State", "Folder", "Made by", "Owner", "May be used for", "Territory", "From", "Until", "Address of the original"], ...ids.flatMap((id) => {
    const a = assetById(m, id);
    if (!a) return [];
    const v = approved(a) ?? latest(a), bad = problemWith(m, { assetId: id, pin: null }, "", today);
    return [[a.name, kindLabel(a.kind), v.n, STATE[stateOf(a, today)][0], folderPath(m, a.folderId), a.credit, personName(a.ownerId), v.use.channels.join(", "), v.use.territory, v.use.from ?? "", v.use.until ?? "", bad ? `Not available: ${bad}` : v.link]];
  })]);
}
