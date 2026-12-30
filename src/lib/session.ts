import { cookies } from "next/headers";
import { connect } from "./supabase";

/** The database as the person who asks. It checks every right itself, so nothing here can open more. */
export async function asPerson() {
  const jar = await cookies();
  return connect({ getAll: () => jar.getAll(), set: (n, v, o) => void jar.set(n, v, o) });
}
export const PRIVATE = { "Cache-Control": "private, no-store" };
