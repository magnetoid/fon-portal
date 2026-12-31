import { answerVisitor, isQuestion, TALK_KEY, type PublicSite } from "@/data/public-site";
import type { Knowledge } from "@/data/settings";
import { refused, say } from "@/lib/session";
import { asVisitor, LATER, NO_DATABASE, sentBy, tooMany } from "@/lib/site";
import { settings } from "@/lib/supabase";

const headers = { "Cache-Control": "private, no-store" };

/** The conversation of whoever has its key. The key travels in a header, so it is in no address and no log of addresses. */
export async function GET(request: Request) {
  if (!settings()) return NO_DATABASE();
  const key = request.headers.get("x-talk") ?? "";
  if (!TALK_KEY.test(key)) return say("There is no such conversation.", 404);
  const { data, error, status } = await asVisitor().rpc("visitor_talk", { key });
  if (error) return refused(error, status);
  return data ? Response.json(data, { headers }) : say("There is no such conversation.", 404);
}

/** A visitor writes. The answer comes from what is public in this moment, never from what the browser says. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  if (tooMany(request, "ask", 40)) return LATER();
  const q = await sentBy(request, 10_000);
  if (!isQuestion(q)) return say("Write a question of at most 2,000 characters.", 400);
  const client = asVisitor();
  const [site, facts] = await Promise.all([client.rpc("public_site"), client.rpc("public_facts")]);
  if (site.error) return refused(site.error, site.status);
  if (facts.error) return refused(facts.error, facts.status);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Lisbon" });
  const found = answerVisitor(site.data as PublicSite, facts.data as Knowledge[], q, today);
  if (typeof found === "string") return say(found, 422);
  const saved = await client.rpc("visitor_writes", { key: q.key, place: found.place, page: found.page, said: q.text, answer: found.answer });
  if (saved.error) return refused(saved.error, saved.status);
  const { data, error, status } = await client.rpc("visitor_talk", { key: q.key });
  return error ? refused(error, status) : Response.json(data, { headers });
}
