import { isUuid } from "@/data/shared-work";
import { folder, sendFile } from "@/lib/files";
import { refused, say } from "@/lib/session";
import { asVisitor } from "@/lib/site";
import { settings } from "@/lib/supabase";

/** One picture or film of the public website. The database says whether a public page shows it now, and whether its permission holds. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, no = () => say("This file is not on the website.", 404);
  if (!settings() || !folder() || !isUuid(id)) return no();
  const { data, error, status } = await asVisitor().rpc("site_file", { file: id });
  if (error) return refused(error, status);
  const answer = await sendFile(request, id, data as { name: string; type: string; size: number });
  // A few minutes in the browser of the visitor, so that a film does not come again with every page.
  if (answer.ok) answer.headers.set("Cache-Control", "private, max-age=300");
  return answer;
}
