/**
 * News for visitors of the public website: asking, confirming by email, and changing or stopping it.
 * A permission starts only when the owner of the address confirms it. Until then the address is not a contact.
 */
import type { Act } from "./cases";
import { CHANNELS, lastRecord, mayReceive, normalEmail, normalPhone, signUp, withdraw, wordingOf, type Ask, type Channel, type Consent, type Contact } from "./consent";
import type { Scope } from "./work";

export const LINK_DAYS = 7;
const fresh = (a: Ask, now: string) => Date.parse(now) - Date.parse(a.at) <= LINK_DAYS * 86_400_000;
const isEmail = (x: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x);
const SOURCE = "News page of the website";

export type NewsForm = { email: string; market: string; scope: Scope; agreed: boolean };
/** `key` is a random word that only the email to this address contains. */
export function askForNews(s: Consent, r: NewsForm, source: string, key: string, act: Act): Consent | string {
  const email = normalEmail(r.email);
  if (!isEmail(email)) return "Enter a full email address.";
  if (!r.agreed) return "Tick the box if you want our news.";
  const ask: Ask = { key, email, market: r.market.trim(), scope: r.scope, wording: wordingOf(s, "email").n, source, at: act.at, contactId: "" };
  // Addresses that nobody confirmed in time are forgotten.
  return { ...s, asks: [...(s.asks ?? []).filter((a) => a.contactId || fresh(a, act.at)), ask] };
}
export const askOf = (s: Consent, key: string) => (key ? s.asks?.find((a) => a.key === key) : undefined);
/** A link works once. Opening it again later must not bring back a permission that the person took away. */
export function confirmNews(s: Consent, key: string, act: Act): Consent | string {
  const a = askOf(s, key);
  if (!a || (!a.contactId && !fresh(a, act.at))) return "This link is too old. Please sign up again.";
  if (a.contactId) return "You have already confirmed this.";
  const next = signUp(s, { email: a.email, phone: "", channels: ["email"], scope: a.scope, source: `${a.source}, confirmed by email`, wording: a.wording }, act);
  if (typeof next === "string") return next;
  const c = next.contacts.find((x) => x.email === a.email)!;
  return { ...next, contacts: next.contacts.map((x) => (x === c ? { ...c, key: c.key ?? key, market: a.market || c.market } : x)), asks: next.asks!.map((x) => (x === a ? { ...a, contactId: c.id } : x)) };
}
export const waiting = (s: Consent, now: string) => (s.asks ?? []).filter((a) => !a.contactId && fresh(a, now));

/** Gives a contact the key of their own page. An unknown address changes nothing, and the visitor is never told which it was. */
export function openPage(s: Consent, email: string, key: string): Consent | string {
  if (!isEmail(normalEmail(email))) return "Enter a full email address.";
  return { ...s, contacts: s.contacts.map((c) => (c.email === normalEmail(email) && !c.key ? { ...c, key } : c)) };
}
export const contactByKey = (s: Consent, key: string): Contact | undefined => (key ? s.contacts.find((c) => c.key === key) ?? s.contacts.find((c) => c.id === askOf(s, key)?.contactId) : undefined);

/** Photos appear only for someone who once agreed to them. Nobody is asked for that on this page. */
export const channelsFor = (c: Contact) => CHANNELS.filter((x) => x.id !== "photo" || lastRecord(c, "photo"));
export type NewsChoice = { phone: string; channels: Channel[]; scopes: Scope[] };
export const choiceOf = (c: Contact): NewsChoice => ({ phone: c.phone, channels: CHANNELS.map((x) => x.id).filter((x) => mayReceive(c, x)), scopes: c.interests.map((i) => i.scope) });

export function saveChoice(s: Consent, id: string, r: NewsChoice, act: Act): Consent | string {
  const c = s.contacts.find((x) => x.id === id);
  if (!c) return "We do not have this address any more.";
  const phone = normalPhone(r.phone);
  const byPhone = r.channels.some((x) => CHANNELS.find((y) => y.id === x)!.needs === "phone");
  if (phone && !/^\+\d{7,15}$/.test(phone)) return "Enter the phone number with the country code, for example +351.";
  if (byPhone && !phone) return "Enter a phone number for SMS or WhatsApp.";
  if (!r.scopes.length && r.channels.some((x) => x !== "photo")) return "Choose what the news should be about, or stop all news.";
  const scope = c.interests[0]?.scope ?? c.records.at(-1)?.scope ?? "company";
  const records = [...c.records];
  for (const x of CHANNELS) {
    const on = r.channels.includes(x.id);
    const was = mayReceive(c, x.id);
    // The same tick for another number is a new permission.
    if (on !== was || (on && x.needs === "phone" && phone !== c.phone)) records.push({ id: `r${records.length + 1}`, channel: x.id, granted: on, wording: on ? wordingOf(s, x.id).n : lastRecord(c, x.id)!.wording, scope, source: SOURCE, at: act.at });
  }
  const interests = [...c.interests.filter((i) => r.scopes.includes(i.scope)), ...r.scopes.filter((x) => !c.interests.some((i) => i.scope === x)).map((x) => ({ scope: x, source: SOURCE, at: act.at }))];
  if (records.length === c.records.length && phone === c.phone && interests.length === c.interests.length && interests.every((i) => c.interests.includes(i))) return "Nothing changed.";
  return { ...s, contacts: s.contacts.map((x) => (x.id === id ? { ...c, phone, records, interests } : x)) };
}
/** One press stops every kind of news. News about a bought ticket is not advertising and still arrives. */
export function stopNews(s: Consent, id: string, act: Act): Consent | string {
  const c = s.contacts.find((x) => x.id === id);
  const on = c ? CHANNELS.filter((x) => x.id !== "photo" && mayReceive(c, x.id)) : [];
  if (!on.length) return "You get no news from us already.";
  return on.reduce<Consent>((x, ch) => withdraw(x, id, ch.id, SOURCE, act) as Consent, s);
}
