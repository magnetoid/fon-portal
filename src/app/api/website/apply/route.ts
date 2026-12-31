import { refused, say } from "@/lib/session";
import { asVisitor, LATER, NO_DATABASE, sentBy, tooMany } from "@/lib/site";
import { settings } from "@/lib/supabase";

/** A visitor applies for a role. The database checks the role, the form and whether it is there already. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  if (tooMany(request, "apply", 10)) return LATER();
  const sent = (await sentBy(request)) as { job?: unknown; form?: unknown } | null;
  if (!sent || typeof sent.job !== "string" || !sent.form || typeof sent.form !== "object") return say("This is not complete, or it is too long.", 400);
  const { data, error, status } = await asVisitor().rpc("apply_for_job", { job: sent.job, form: sent.form });
  return error ? refused(error, status) : Response.json({ code: data }, { headers: { "Cache-Control": "private, no-store" } });
}
