/** Outside email, apart from the team's own conversation. No mailbox is connected, so nothing ever leaves. */
import { isEmail } from "./settings";
import type { Act } from "./cases";
import type { Scope } from "./work";

export type Mail = {
  id: string; to: string; cc: string; subject: string; body: string; scope: Scope;
  /** "case:ID" or "work:ID", so an answer can find its way back. Empty when it is about nothing in the portal. */ about: string;
  assetIds: string[]; by: string; at: string; sent: (Act & { sender: string; result: string }) | null;
};
export const addresses = (text: string) => text.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
export function draftProblem(m: Pick<Mail, "to" | "cc" | "subject" | "body">): string {
  if (![m.to, m.cc, m.subject, m.body].some((x) => x.trim())) return "Write something first.";
  const bad = [...addresses(m.to), ...addresses(m.cc)].find((x) => !isEmail(x));
  return bad ? `“${bad}” is not a full email address.` : "";
}
export function sendProblem(m: Mail, sender: string): string {
  const bad = draftProblem(m);
  if (m.sent) return "This was already sent.";
  if (bad) return bad;
  if (!addresses(m.to).length) return "Enter who gets it.";
  if (!m.subject.trim()) return "Enter a subject.";
  if (!m.body.trim()) return "Write the message.";
  return sender ? "" : "No sender address is set. An administrator adds it in Settings, Workspace defaults.";
}
