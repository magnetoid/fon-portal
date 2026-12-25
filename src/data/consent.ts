/** What each person agreed to receive. Records are only added, so the last one for a channel decides and the older ones stay as proof. */
import type { Act } from "./cases";
import type { Scope } from "./work";

export const CHANNELS = [
  { id: "email", label: "Email", needs: "email" }, { id: "sms", label: "SMS", needs: "phone" }, { id: "whatsapp", label: "WhatsApp", needs: "phone" }, { id: "photo", label: "Photo and video", needs: "email" },
] as const;
export type Channel = (typeof CHANNELS)[number]["id"];
export const channelLabel = (id: Channel) => CHANNELS.find((c) => c.id === id)!.label;
/** The exact sentence next to the box. A new sentence is a new version, and earlier answers keep theirs. */
export type Wording = { channel: Channel; n: number; text: string; at: string };
export type ConsentRecord = { id: string; channel: Channel; granted: boolean; wording: number; scope: Scope; source: string; at: string };
export type Contact = { id: string; email: string; phone: string; records: ConsentRecord[]; interests: { scope: Scope; source: string; at: string }[]; /** The city they told us. */ market?: string; /** Opens their own news page. Only their emails contain it. */ key?: string };
/** Someone typed this address. It becomes a contact when the owner confirms it. */
export type Ask = { key: string; email: string; market: string; scope: Scope; wording: number; source: string; at: string; contactId: string };
export type Consent = { contacts: Contact[]; wordings: Wording[]; asks?: Ask[] };

export const wordingOf = (s: Consent, channel: Channel) => s.wordings.filter((w) => w.channel === channel).at(-1)!;
export const normalEmail = (x: string) => x.trim().toLowerCase();
export const normalPhone = (x: string) => x.replace(/[^\d+]/g, "").replace(/^00/, "+");
export type SignUp = { email: string; phone: string; channels: Channel[]; scope: Scope; source: string; /** The version of the sentence they saw, when it was not the newest. */ wording?: number };
/** One address is one person, also from two forms. A box that is left empty changes nothing: silence is not a withdrawal. */
export function signUp(s: Consent, input: SignUp, act: Act): Consent | string {
  const email = normalEmail(input.email);
  const phone = normalPhone(input.phone);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter a full email address.";
  if (phone && !/^\+\d{7,15}$/.test(phone)) return "Enter the phone number with the country code, for example +351.";
  if (!phone && input.channels.some((c) => CHANNELS.find((x) => x.id === c)!.needs === "phone")) return "Enter a phone number for SMS or WhatsApp.";
  if (!input.channels.length) return "Choose at least one.";
  const old = s.contacts.find((c) => c.email === email);
  // A new number has no permission until its owner gives one again.
  const moved = !!old?.phone && !!phone && old.phone !== phone;
  let contact: Contact = old ?? { id: `k${Math.max(0, ...s.contacts.map((c) => Number(c.id.slice(1)))) + 1}`, email, phone, records: [], interests: [] };
  const add = (channel: Channel, granted: boolean, source: string) => { contact = { ...contact, records: [...contact.records, { id: `r${contact.records.length + 1}`, channel, granted, wording: input.wording ?? wordingOf(s, channel).n, scope: input.scope, source, at: act.at }] }; };
  if (moved) for (const c of CHANNELS) if (c.needs === "phone" && mayReceive(contact, c.id) && !input.channels.includes(c.id)) add(c.id, false, "The phone number changed");
  contact = { ...contact, phone: phone || contact.phone };
  for (const c of input.channels) add(c, true, input.source);
  if (!contact.interests.some((i) => i.scope === input.scope)) contact = { ...contact, interests: [...contact.interests, { scope: input.scope, source: input.source, at: act.at }] };
  return { ...s, contacts: old ? s.contacts.map((c) => (c.id === old.id ? contact : c)) : [...s.contacts, contact] };
}
export const lastRecord = (c: Contact, channel: Channel) => c.records.findLast((r) => r.channel === channel);
/** Everything that sends has to ask this at the moment of sending. */
export const mayReceive = (c: Contact, channel: Channel) => !!lastRecord(c, channel)?.granted;
export function withdraw(s: Consent, id: string, channel: Channel, source: string, act: Act): Consent | string {
  const c = s.contacts.find((x) => x.id === id)!;
  const last = lastRecord(c, channel);
  if (!last?.granted) return "There is no permission to withdraw.";
  const next = { ...c, records: [...c.records, { ...last, id: `r${c.records.length + 1}`, granted: false, source, at: act.at }] };
  return { ...s, contacts: s.contacts.map((x) => (x.id === id ? next : x)) };
}
export function saveWording(s: Consent, channel: Channel, text: string, act: Act): Consent | string {
  const last = wordingOf(s, channel);
  if (!text.trim()) return "Write the sentence people agree to.";
  return last.text === text.trim() ? "Nothing changed." : { ...s, wordings: [...s.wordings, { channel, n: last.n + 1, text: text.trim(), at: act.at }] };
}

function sample(): Consent {
  const at = (d: number): Act => ({ by: "party", at: `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z` });
  let s: Consent = { contacts: [], wordings: [
    { channel: "email", n: 1, text: "Send me news and ticket dates for Freaks of Nature by email.", at: at(1).at }, { channel: "sms", n: 1, text: "Send me reminders by SMS before events I am interested in.", at: at(1).at },
    { channel: "whatsapp", n: 1, text: "Send me messages about events I am interested in on WhatsApp.", at: at(1).at }, { channel: "photo", n: 1, text: "You may use photos and videos of me from the event in your own channels.", at: at(1).at },
  ] };
  const ok = (r: Consent | string) => { if (typeof r === "string") throw new Error(r); s = r; };
  ok(signUp(s, { email: "mira.fan@example.com", phone: "+351910000001", channels: ["email", "whatsapp"], scope: "s2-e03", source: "Website form" }, at(12)));
  ok(signUp(s, { email: "Mira.Fan@example.com", phone: "", channels: ["email"], scope: "s2-demo", source: "Website form" }, at(15)));
  ok(signUp(s, { email: "jonas@example.com", phone: "", channels: ["email", "photo"], scope: "s2-e03", source: "Sign at the entrance" }, at(16)));
  ok(withdraw(s, "k1", "whatsapp", "Reply STOP", at(20)));
  return s;
}
export const SAMPLE_CONSENT: Consent = sample();
