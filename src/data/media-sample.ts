/** Sample files with invented names and simple drawings, built with the same rules as real ones. */
import type { Act } from "./cases";
import { acceptFile, addAsset, addNote, addVersion, askReview, block, EMPTY_MEDIA, emptyFile, emptyUse, MOODBOARD, putOnShelf, REFERENCE, review, saveFolder, saveIntake, saveShare, submitFiles, toggleFavourite, type FileInput, type Kind, type Media, type R } from "./media";

/** A drawing inside the address itself, so nothing is loaded from the network. */
const draw = (back: string, shapes: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="${back}"/>${shapes}</svg>`)}`;
const PICTURES = {
  mark: draw("#fff", '<circle cx="160" cy="100" r="62" fill="#9e2b52"/><path d="M130 118q30 34 60 0" stroke="#fff" stroke-width="9" fill="none"/><circle cx="138" cy="84" r="8" fill="#fff"/><circle cx="182" cy="84" r="8" fill="#fff"/>'),
  street: draw("#f4d9b0", '<path d="M0 200V96l50-34 50 34v104zM100 200V72l55-32 55 32v128zM210 200V104l55-30 55 30v96z" fill="#3a7ca5"/><path d="M132 200v-54q23-26 46 0v54z" fill="#f6b21b"/>'),
  poster: draw("#26233a", '<circle cx="160" cy="92" r="54" fill="#f6b21b"/><path d="M60 170h200v10H60zM90 186h140v6H90z" fill="#fff"/>'),
  crowd: draw("#4b1d6b", '<path d="M0 0l110 130L60 0zM320 0L210 130 260 0z" fill="#e05a9c" opacity=".7"/><path d="M0 200q40-70 80 0 40-80 80 0 40-70 80 0 40-80 80 0z" fill="#150a20"/>'),
  film: draw("#123b3a", '<circle cx="160" cy="100" r="42" fill="#fff" opacity=".9"/><path d="M148 78l38 22-38 22z" fill="#123b3a"/>'),
};
function sample(): Media {
  let s = EMPTY_MEDIA;
  const ok = (r: R) => { if (typeof r === "string") throw new Error(r); s = r; };
  const day = (d: number, by = "creative-lead"): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z` });
  const today = "2026-12-22";
  const scope = "s2-e03";
  const everywhere = { ...emptyUse(), channels: ["Website", "Social media", "Print", "Event screens"] };
  const file = (name: string, more: Partial<FileInput> = {}): FileInput => ({ ...emptyFile(), link: `https://example.com/files/${name}`, use: everywhere, ...more });
  const add = (name: string, kind: Kind, folderId: string, where: string, f: FileInput, d: number, more: { description?: string; tags?: string[]; credit?: string; ownerId?: string } = {}) => ok(addAsset(s, { name, kind, folderId, scope: where, ownerId: "creative-lead", credit: "FoN", description: "", tags: [], ...more }, f, day(d)));
  const approve = (id: string, n: number, d: number) => ok(review(s, id, n, "approved", "", day(d)));
  ok(saveFolder(s, { id: "", name: "Brand", parentId: "" }));
  ok(saveFolder(s, { id: "", name: "Lisbon", parentId: "" }));
  ok(saveFolder(s, { id: "", name: "Artwork", parentId: "f2" }));
  ok(saveFolder(s, { id: "", name: "Archive", parentId: "" }));
  add("Round face mark", "image", "f1", "company", file("mark-1.svg", { preview: PICTURES.mark }), 1, { description: "Sample mark, not the real logo", tags: ["brand"] });
  approve("a1", 1, 2);
  add("Painted street", "design", "f3", scope, file("street-1.fig", { preview: PICTURES.street, use: { ...everywhere, channels: [...everywhere.channels, "Paid ads"] } }), 8, { description: "The street where the night begins", tags: ["setting"] });
  approve("a2", 1, 9);
  add("Announcement poster", "image", "f3", scope, file("poster-1.png", { preview: PICTURES.poster }), 14, { tags: ["poster", "announcement"] });
  approve("a3", 1, 15);
  ok(addVersion(s, "a3", file("poster-2.png", { preview: PICTURES.poster, change: "Bigger date" }), day(18, "digital-team")));
  ok(addNote(s, "a3", 2, "Is the date readable on a phone?", null, day(19, "marketing-lead")));
  ok(askReview(s, "a3", "creative-lead"));
  add("Crowd under pink light", "image", "f4", "company", file("crowd.jpg", { preview: PICTURES.crowd, use: { ...emptyUse(), channels: ["Website", "Social media"], until: "2027-01-15" } }), 5, { credit: "Mina Kos", tags: ["archive", "crowd"] });
  approve("a4", 1, 6);
  add("Old aftermovie", "video", "f4", "company", file("aftermovie.mp4", { preview: PICTURES.film, use: { ...emptyUse(), channels: ["Website"] } }), 4, { credit: "Mina Kos", tags: ["archive"] });
  approve("a5", 1, 5);
  ok(block(s, "a5", "missing", "The file was deleted from the shared drive.", day(17, "digital-team")));
  const shelf = (assetId: string, collection: string, channel: string, where = scope, pin: number | null = null, note = "") => ok(putOnShelf(s, { scope: where, assetId, collection, channel, note, pin }));
  shelf("a1", "Episode identity", "Print");
  shelf("a1", REFERENCE, "", "company", null, "Never redraw it");
  shelf("a2", REFERENCE, "");
  shelf("a2", MOODBOARD, "", scope, 1);
  shelf("a4", MOODBOARD, "", scope, null, "The light we want");
  shelf("a3", "Guide", "Social media");
  ok(toggleFavourite(s, "creative-lead", "a3"));
  ok(saveShare(s, "", { scope, title: "Press pictures", audience: "City magazines", channel: "Website", refs: [{ assetId: "a3", pin: null }, { assetId: "a4", pin: null }], download: true, until: "2027-03-14" }, today, day(20)));
  ok(saveIntake(s, "", { scope, title: "Photos of the preview night", wanted: "Ten wide pictures and ten portraits", party: "Mina Kos", kinds: ["image", "video"], channels: ["Website", "Social media"], until: "2028-12-31", due: "2027-01-10", ownerId: "creative-lead" }, day(16)));
  ok(submitFiles(s, "r1", { credit: "Mina Kos", declared: true, files: [{ name: "Doors open", kind: "image", link: "https://example.com/in/doors.jpg", replaces: "" }, { name: "Portrait at the bar", kind: "image", link: "https://example.com/in/bar.jpg", replaces: "" }] }, "2026-12-20T21:00:00.000Z"));
  ok(acceptFile(s, "r1", "x1", "f2", "marketing-lead", day(21)));
  return s;
}
export const SAMPLE_MEDIA: Media = sample();
