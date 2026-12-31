import { isUuid } from "@/data/shared-work";
import { sendFile, uploads } from "@/lib/files";
import { refused, say } from "@/lib/session";

/** One uploaded file. The database is asked every time, so a right that ends closes the file at once. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, db = await uploads();
  if (db instanceof Response) return db;
  const no = () => say("This file is not here, or you do not have access to it.", 404);
  if (!isUuid(id)) return no();
  const { data, error, status } = await db.open(id);
  return error ? refused(error, status) : sendFile(request, id, data as { name: string; type: string; size: number });
}
