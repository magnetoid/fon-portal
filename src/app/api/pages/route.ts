import type { PageCopy, PageLink } from "@/data/page-share";
import { codeOf } from "@/data/numbering";
import type { Block, CalendarDate, Page, PageComment } from "@/data/shared";
import { isEntryInput, isRecordId, pageEntryId, type SavedEntry } from "@/data/shared-pages";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings } from "@/lib/supabase";

type PageRow = { id: string; scope_id: string; title: string; module: string; blocks: Block[]; version: number; created_by: string | null; updated_at: string };
type DateRow = { id: string; scope_id: string; kind: CalendarDate["kind"]; title: string; day: string; version: number; created_by: string | null };
type CommentRow = { id: string; page_id: string; block_id: string | null; quote: string; author_id: string | null; text: string; at: string; parent_id: string | null; resolved_by: string | null; resolved_at: string | null; version: number };
type LinkRow = { id: string; page_id: string; audience: string; channel: string; download: boolean; until: string | null; copy: PageCopy; revoked: PageLink["revoked"]; log: PageLink["log"]; version: number };
/** The same form that the browser writes, so that times can be compared as text. */
const time = (at: string) => new Date(at).toISOString();

/** The pages, comments, dates and links for people outside of every event where this person is staff. */
export async function GET() {
  if (!settings()) return say("There is no database here.", 404);
  const client = await asPerson();
  const [pages, dates, comments, links] = await Promise.all([
    client.from("pages").select("id,scope_id,title,module,blocks,version,created_by,updated_at").order("created_at").order("id").returns<PageRow[]>(),
    client.from("calendar_dates").select("id,scope_id,kind,title,day,version,created_by").order("created_at").order("id").returns<DateRow[]>(),
    client.from("page_comments").select("id,page_id,block_id,quote,author_id,text,at,parent_id,resolved_by,resolved_at,version").order("at").order("id").returns<CommentRow[]>(),
    client.from("page_links").select("id,page_id,audience,channel,download,until,copy,revoked,log,version").order("created_at").order("id").returns<LinkRow[]>(),
  ]);
  if (pages.error || dates.error || comments.error || links.error) return say("The database does not answer right now.", 503);
  const all: SavedEntry[] = [
    ...pages.data.map((p) => ({ id: pageEntryId("page", p.id), kind: "page" as const, version: p.version, record: { id: p.id, title: p.title, scope: p.scope_id, module: p.module, blocks: p.blocks, updatedAt: time(p.updated_at), creatorId: p.created_by ?? "" } satisfies Page })),
    ...dates.data.map((d) => ({ id: pageEntryId("date", d.id), kind: "date" as const, version: d.version, record: { id: d.id, kind: d.kind, title: d.title, scope: d.scope_id, date: d.day, creatorId: d.created_by ?? "" } satisfies CalendarDate })),
    ...comments.data.map((c) => ({ id: pageEntryId("comment", c.id), kind: "comment" as const, version: c.version, record: {
      id: c.id, pageId: c.page_id, blockId: c.block_id, quote: c.quote, authorId: c.author_id ?? "", text: c.text, at: time(c.at), parentId: c.parent_id, resolved: c.resolved_at ? { by: c.resolved_by ?? "", at: time(c.resolved_at) } : null,
    } satisfies PageComment })),
    ...links.data.map(({ page_id, version, ...x }) => ({ id: pageEntryId("link", x.id), kind: "link" as const, version, record: { ...x, pageId: page_id, code: codeOf("PG", x.id) } satisfies PageLink })),
  ];
  return Response.json(all, { headers });
}

/** Creates or changes one page, comment or date. Answers with its new version. */
export async function PUT(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const e: unknown = await request.json().catch(() => null);
  if (!isEntryInput(e)) return say("This is not complete, or it is too long.", 400);
  const client = await asPerson(), seen_version = e.version, r = e.record;
  if ((e.kind === "page" || e.kind === "link") && JSON.stringify(r.blocks).length > 350_000) return say("The page is too long. Split it into two.", 422);
  const { data, error, status } = e.kind === "page" ? await client.rpc("save_page", { page_id: r.id, page_scope: r.scope, page_title: r.title, page_module: r.module, new_blocks: r.blocks, seen_version })
    : e.kind === "date" ? await client.rpc("save_date", { date_id: r.id, date_scope: r.scope, date_kind: r.kind, date_title: r.title, on_day: r.date, seen_version })
    : e.kind === "link" ? await client.rpc("save_page_link", { link_id: r.id, on_page: r.pageId, for_whom: r.audience, used_for: r.channel, may_download: r.download, last_day: r.until, n: r.n, copy_title: r.title, copy_blocks: r.blocks, is_off: r.off, seen_version })
    : await client.rpc("save_page_comment", { comment_id: r.id, on_page: r.pageId, on_block: r.blockId, quoted: r.quote, reply_to: r.parentId, comment_text: r.text, is_resolved: r.resolved, seen_version });
  return error ? refused(error, status) : Response.json({ version: data }, { headers });
}

/** Deletes a page with its comments, or a date. */
export async function DELETE(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const [kind, id, more] = (new URL(request.url).searchParams.get("id") ?? "").split(":");
  if ((kind !== "page" && kind !== "date") || !isRecordId(id) || more !== undefined) return say("This cannot be deleted.", 400);
  const client = await asPerson();
  const { error, status } = kind === "page" ? await client.rpc("remove_page", { page_id: id }) : await client.rpc("remove_date", { date_id: id });
  return error ? refused(error, status) : Response.json({}, { headers });
}
