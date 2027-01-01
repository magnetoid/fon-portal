import { cookies } from "next/headers";
import { cookieOf, drawLink, hashOf, isKey, tagOf, type Linked } from "./links";
import { asOutside } from "./outside";
import { refused } from "./session";

/** What the link of this browser shows right now. Nothing when there is no such link here. */
export async function openLink(tag: string) {
  const db = asOutside();
  if (!db || !/^[0-9a-f]{16}$/.test(tag)) return null;
  const key = (await cookies()).get(cookieOf(tag))?.value;
  if (!isKey(key) || tagOf(hashOf(key)) !== tag) return null;
  const hash = hashOf(key), now = await db.rpc("outside_link", { hash });
  return now.error ? refused(now.error, now.status) : { db, hash, page: drawLink(now.data as Linked) };
}
