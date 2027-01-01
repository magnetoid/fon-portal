import { isUuid } from "@/data/shared-work";
import { folder, sendFile } from "@/lib/files";
import { showsFile } from "@/lib/links";
import { openLink } from "@/lib/links-server";
import { refused, say } from "@/lib/session";

/** One file of a shared link. Asked every time, so a link that is switched off or a file that is withdrawn closes at once. */
export async function GET(request: Request, { params }: { params: Promise<{ tag: string; id: string }> }) {
  const { tag, id } = await params, no = () => say("This file is not here, or the link is not open any more.", 404);
  if (!folder() || !isUuid(id)) return no();
  const link = await openLink(tag);
  if (link instanceof Response) return link;
  if (!link || !showsFile(link.page, id)) return no();
  const { data, error, status } = await link.db.rpc("outside_link_file", { hash: link.hash, file: id });
  return error ? refused(error, status) : sendFile(request, id, data as { name: string; type: string; size: number });
}
