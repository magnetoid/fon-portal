import { cookies } from "next/headers";
import { isUuid } from "@/data/shared-work";
import { folder, sendFile } from "@/lib/files";
import { cookieOf, drawLink, hashOf, isKey, showsFile, tagOf, type Linked } from "@/lib/links";
import { asOutside } from "@/lib/outside";
import { refused, say } from "@/lib/session";

/** One file of a shared link. Asked every time, so a link that is switched off or a file that is withdrawn closes at once. */
export async function GET(request: Request, { params }: { params: Promise<{ tag: string; id: string }> }) {
  const { tag, id } = await params, no = () => say("This file is not here, or the link is not open any more.", 404), db = asOutside();
  if (!db || !folder() || !isUuid(id) || !/^[0-9a-f]{16}$/.test(tag)) return no();
  const key = (await cookies()).get(cookieOf(tag))?.value;
  if (!isKey(key) || tagOf(hashOf(key)) !== tag) return no();
  const hash = hashOf(key), now = await db.rpc("outside_link", { hash });
  if (now.error) return refused(now.error, now.status);
  if (!showsFile(drawLink(now.data as Linked), id)) return no();
  const { data, error, status } = await db.rpc("outside_link_file", { hash, file: id });
  return error ? refused(error, status) : sendFile(request, id, data as { name: string; type: string; size: number });
}
