import { guideFile, type Guide } from "@/data/creative";
import { approved, latest, STATE, stateOf, type Asset } from "@/data/media";
import { fileId, kindOfFile, MOST_FILES, type PackItem, type Plan } from "@/data/package";
import { isSharedId } from "@/data/numbering";
import { isRecordId } from "@/data/shared-pages";
import { folder } from "@/lib/files";
import { todayAtFon } from "@/lib/outside";
import { sendPackage, type Known } from "@/lib/package";
import { asPerson, refused, say } from "@/lib/session";
import { NO_DATABASE } from "@/lib/site";
import { settings } from "@/lib/supabase";

type Row = { kind: string; record: unknown };
const HELD: Record<string, string> = { missing: "The original is not available.", withdrawn: "It was withdrawn." };
/** The guide as a page next to its files. A picture that is not in the package is not in the page either. */
function pageOf(g: Guide, episode: string) {
  return (p: Plan) => {
    const at = new Map(p.files.map((f) => [f.id, f])), link = (x: string) => at.get(fileId(x))?.path.split("/").map(encodeURIComponent).join("/") ?? "";
    return { path: "Guide.html", content: guideFile({ ...g, files: g.files.map((f) => ({ ...f, link: link(f.link), preview: /^image\/(jpeg|png|gif|webp|avif)$/.test(at.get(fileId(f.link))?.type ?? "") ? link(f.link) : "" })) }, episode) };
  };
}

/** Files of an issued guide, or chosen versions of the library, in one package. ?list only says what would be in it. */
export async function GET(request: Request) {
  if (!settings()) return NO_DATABASE();
  if (!folder()) return say("Uploading is not switched on here yet, so there is nothing to pack.", 503);
  const query = new URL(request.url).searchParams, guide = query.get("guide"), refs = (query.get("files") ?? "").split(",").filter(Boolean).map((x) => x.split("."));
  if (guide !== null ? !isRecordId(guide) : !refs.length || !refs.every(([id, n, ...more]) => isSharedId(id) && /^[1-9]\d{0,3}$/.test(n ?? "") && !more.length)) return say("This is not complete.", 400);
  if (refs.length > MOST_FILES) return say(`Choose at most ${MOST_FILES} files.`, 422);
  const db = await asPerson();
  // The same function that fills the screens. What this person does not see is not in the answer.
  const found = await db.rpc("my_business", { only_these: guide !== null ? [`guide:${guide}`] : [...new Set(refs.map(([id]) => `mediafile:${id}`))] });
  if (found.error) return refused(found.error, found.status);
  const rows = found.data as Row[];
  let items: PackItem[], title: string, page: ReturnType<typeof pageOf> | undefined;
  if (guide !== null) {
    const g = rows[0]?.record as Guide | undefined;
    if (!g) return say("This guide is not here, or you do not have access to it.", 404);
    const [held, place] = await Promise.all([db.rpc("held_files", { assets: g.files.map((f) => f.assetId) }), db.from("scopes").select("name").eq("id", g.scope).maybeSingle<{ name: string }>()]);
    if (held.error) return refused(held.error, held.status);
    const why = held.data as Record<string, string>;
    items = g.files.map((f) => ({ name: f.name, n: f.n, filename: f.filename, link: f.link, kind: kindOfFile(f), ...(why[f.assetId] ? { why: HELD[why[f.assetId]] } : {}) }));
    title = `${g.title} ${g.n}`; page = pageOf(g, place.data?.name ?? "");
  } else {
    const assets = new Map(rows.map((r) => r.record as Asset).map((a) => [a.id, a])), today = todayAtFon();
    items = refs.map(([id, n]): PackItem => {
      const a = assets.get(id), v = a?.versions.find((x) => x.n === Number(n));
      if (!a || !v) return { name: a?.name ?? "File", n: Number(n), filename: "", link: "", kind: a?.kind ?? "document", why: "It is not here, or you do not have access to it." };
      const note = v !== approved(a) ? (v === latest(a) ? STATE[stateOf(a, today)][0] : "Not the approved version") : "";
      return { name: a.name, n: v.n, filename: v.filename, link: v.link, kind: a.kind, note, ...(a.blocked ? { why: HELD[a.blocked.kind] } : {}) };
    });
    title = `FoN files ${today}`;
  }
  const ids = [...new Set(items.map((x) => fileId(x.link)).filter(Boolean))], open = await db.rpc("open_files", { files: ids });
  return open.error ? refused(open.error, open.status) : sendPackage(request, title, items, open.data as Known, page);
}
