import { cookies } from "next/headers";
import { connect } from "./supabase";

/** The database as the person who asks. It checks every right itself, so nothing here can open more. */
export async function asPerson() {
  const jar = await cookies();
  return connect({ getAll: () => jar.getAll(), set: (n, v, o) => void jar.set(n, v, o) });
}
export const PRIVATE = { "Cache-Control": "private, no-store" };

export const say = (error: string, status: number) => Response.json({ error }, { status, headers: PRIVATE });
/** Our own database functions answer with these, in sentences for people. Anything else could show how the database works inside. */
export function refused(error: { code: string; message: string }, status: number) {
  if (/^PT4\d\d$/.test(error.code)) return say(error.message, status);
  if (status === 401) return say("Sign in first.", 401);
  return status >= 500 || !status ? say("The database does not answer right now.", 503) : say("The database refused this change.", 422);
}
