/**
 * What a changed time or date still has to reach. Nothing here changes a record: every row names a place that says something old, and goes away once that place is right.
 */
import { caseOf, deal, sheetState, slotText, type Artists } from "./artists";
import { messageState, type Audience } from "./audience";
import type { Case } from "./cases";
import { momentOf, workerOn, type Hiring } from "./hiring";
import type { Marketing } from "./marketing";
import type { Press } from "./press";
import { lastRelease, releasesOf, same, showDay, timetable, timeText, unreleased, waitingAcks, type Item, type Production } from "./production";
import { dueChanges, type Episode } from "./setup";
import { readAnswer, drift, published, type Around, type Website } from "./website";
import { addDays, formatDate, personName, type Scope, type WorkItem } from "./work";

/** A time or a date that was true once. `names` says what it was about. */
export type Old = { kind: "time" | "date"; old: string; now: string; name: string; /** Another thing really happens at this time, so only a text that names this one is wrong. */ onlyNamed: boolean };
type Times = { production: Production; artists: Artists; cases: Case[]; today: string };

const clock = (local: string) => local.slice(11);
/** Earlier times of everything in the timetable, and earlier dates of the event. */
export function oldFacts(d: Times, episode: Episode): Old[] {
  const { id: scope } = episode;
  const now = timetable(d.production, d.artists, d.cases, d.today, scope).filter((x) => !x.tentative && (x.kind === "set" || x.kind === "doors"));
  const busy = new Set(now.map((x) => clock(x.start)));
  const times = now.flatMap((x): Old[] => {
    const booking = d.artists.bookings.find((b) => b.id === x.bookingId);
    const before = [...releasesOf(d.production, scope).flatMap((r) => r.items.filter((y) => y.id === x.id).map((y) => y.start)), ...(booking ? [deal(booking)?.slot.start ?? ""] : [])];
    return [...new Set(before.filter(Boolean).map(clock))].filter((t) => t !== clock(x.start)).map((old) => ({ kind: "time", old, now: clock(x.start), name: x.kind === "doors" ? "doors" : x.title, onlyNamed: busy.has(old) }));
  });
  const dates = [...new Set((episode.moves ?? []).map((m) => m.from))].filter((x) => x !== episode.date).map((old): Old => ({ kind: "date", old, now: episode.date ?? "", name: episode.name, onlyNamed: false }));
  return [...times, ...dates];
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const says = (text: string, pattern: string) => new RegExp(`(?<![\\d.,:/-])(?:${pattern})(?![\\d:])`, "i").test(text);
/** 23:30, 23h30, 11:30 pm or 11.30pm. A full hour may also be 11 pm or 23h. */
function saysTime(text: string, t: string): boolean {
  const [h, m] = t.split(":"), hour = Number(h), twelve = hour % 12 || 12, half = `\\s?${hour < 12 ? "a" : "p"}\\.?m\\b`;
  return says(text, [`0?${hour}[:h]${m}(?!\\s?[ap]\\.?m)`, `0?${twelve}[:.]${m}${half}`, ...(m === "00" ? [`${twelve}${half}`, `0?${hour}h\\b`] : [])].join("|"));
}
/** 13 March, 13th March, March 13, 13/03, 13.03. or 2027-03-13. Another year is another day. */
function saysDate(text: string, day: string): boolean {
  const [y, m, d] = day.split("-"), month = MONTHS[Number(m) - 1], name = `(?:${month}|${month.slice(0, 3)}\\b\\.?)`, n = Number(d), other = `(?!,?\\s?(?!${y})20\\d\\d)`;
  return says(text, `0?${n}(?:st|nd|rd|th|\\.)?\\s(?:of\\s)?${name}${other}|${name}\\s0?${n}(?:st|nd|rd|th)?(?!\\d)${other}|0?${n}[./]0?${Number(m)}(?![\\d])(?![./](?!${y})20\\d\\d)|${day}`);
}
const names = (text: string, name: string) => text.toLowerCase().includes(name.toLowerCase());
/** Sentences about what a text gets wrong. A text that also has the new time tells about the change itself. */
export function staleIn(text: string, facts: Old[]): string[] {
  const says = (f: Old, value: string) => !!value && (f.kind === "time" ? saysTime(text, value) : saysDate(text, value));
  const show = (f: Old, value: string) => (f.kind === "time" ? value : `${formatDate(value)} ${value.slice(0, 4)}`);
  return facts.filter((f) => says(f, f.old) && !says(f, f.now) && (!f.onlyNamed || names(text, f.name)))
    .map((f) => `${show(f, f.old)} is the old ${f.kind} of ${f.name}. ${f.now ? `It is now ${show(f, f.now)}.` : "There is no new date yet."}`);
}

export type Reach = { id: string; where: string; title: string; text: string; href: string; ownerId: string; fn: string; /** People outside already read it. */ out: boolean };
export type ReachData = Times & { hiring: Hiring; website: Website; marketing: Marketing; audience: Audience; press: Press; work: WorkItem[]; around: Around };

/** The day belongs to the old date: that day itself, or the days next to it when the event moved further than that. */
function onOld(local: string, e: Episode): boolean {
  const move = e.moves?.at(-1), day = showDay(local.length > 10 ? local : `${local}T12:00`);
  if (!move || !e.date || day === e.date) return false;
  const near = Math.abs(Date.parse(move.from) - Date.parse(e.date)) > 6 * 86_400_000 ? 3 : 0;
  return day >= addDays(move.from, -near) && day <= addDays(move.from, near);
}

/** Every place that still has the old time or date, for one event. */
export function reach(d: ReachData, episode: Episode): Reach[] {
  const { id: scope } = episode, { production: p, today } = d;
  const facts = oldFacts(d, episode), move = episode.moves?.at(-1);
  const items = timetable(p, d.artists, d.cases, today, scope), last = lastRelease(p, scope);
  const row = (id: string, where: string, title: string, text: string, href: string, ownerId: string, fn: string, out = false): Reach => ({ id: `${where} ${id}`, where, title, text, href, ownerId, fn, out });
  const wrong = (texts: string[]) => staleIn(texts.join("\n"), facts).join(" ");
  const at = `&episode=${scope}`;

  const waiting = last ? unreleased(p, items, scope).length : 0, unread = last && last.n > 1 ? waitingAcks(last) : [];
  const team = [
    ...(waiting ? [row("changes", "Timetable", `${waiting} ${waiting === 1 ? "change is" : "changes are"} not released`, `The team still works from version ${last!.n}.`, `/schedule?episode=${scope}`, "", "Stage scheduling")] : []),
    ...unread.map((id) => row(id, "Timetable", `${personName(id)} has not read version ${last!.n}`, "Something of theirs changed in it.", `/schedule?episode=${scope}`, id, "Stage scheduling")),
  ];
  const live = d.artists.bookings.filter((b) => b.scope === scope && !b.ended && b.dealN !== null);
  const sheets = live.flatMap((b) => { const c = caseOf(b, d.cases); return c && !c.outcome && sheetState(b, c) === "old" ? [row(b.id, "Day sheet", b.artist, "The set or the travel changed after it was sent.", `/bookings?booking=${b.id}&tab=day`, b.ownerId, "Bookings", true)] : []; });

  // The hours that something had in the release before, against the hours it has now.
  const before = (last && !waiting ? releasesOf(p, scope).at(-2) : last)?.items ?? [];
  const moved = items.filter((x) => !x.tentative).flatMap((now): { was: Item; now: Item }[] => { const was = before.find((x) => x.id === now.id); return was && was.start !== now.start ? [{ was, now }] : []; });
  const stages = new Set(items.map((x) => x.stage.trim().toLowerCase()).filter(Boolean));
  const shifts = d.hiring.shifts.filter((x) => x.scope === scope).flatMap((x) => {
    const from = momentOf(x.start, x.zone), to = momentOf(x.end, x.zone), who = workerOn(x, d.cases)?.party ?? "Nobody yet";
    const covers = (i: Item) => from <= momentOf(i.start, i.zone) && momentOf(i.end, i.zone) <= to;
    const missed = moved.filter(({ was, now }) => (!stages.has(x.worksite.trim().toLowerCase()) || same(x.worksite, now.stage) || same(x.worksite, was.stage)) && covers(was) && !covers(now));
    const text = onOld(x.start, episode) ? "The shift is still on the old date." : missed.length ? `${missed.map((m) => `${m.now.title} is now ${timeText(m.now)}`).join(". ")}.` : "";
    return text ? [row(x.id, "Crew shift", `${x.role}, ${x.worksite}`, `${text} ${who}, ${timeText(x)}.`, "/crew", "", "Crew & freelancers")] : [];
  });

  const site = d.website.events.filter((x) => x.scope === scope).flatMap((x) => {
    const c = published(x);
    if (!c) return [];
    const texts = wrong([c.summary, c.access, ...c.faq.flatMap((f) => [f.q, readAnswer(f.a, c).text])]);
    return [...drift(x, episode, p, d.around), ...(texts ? [texts] : [])].map((text, i) => row(`${x.id} ${i}`, "Website", c.name, text, `/website-cms?view=events&open=${x.id}`, x.ownerId, "Website CMS", true));
  });
  const posts = d.marketing.placements.filter((x) => x.scope === scope && x.state !== "failed").flatMap((x) => {
    const text = wrong([x.title, x.caption, x.alt]), early = !!move && (x.state === "scheduled" || x.state === "paused") && !!x.log.length && x.log.at(-1)!.at < move.at;
    return text || early ? [row(x.id, "Post", x.title, text || "Planned before the event moved. Check its day.", x.kind === "post" ? `/posts?post=${x.id}` : x.kind === "ad" ? `/ads?ad=${x.id}` : `/promoters?episode=${scope}`, d.marketing.campaigns.find((c) => c.id === x.campaignId)?.ownerId ?? "", x.kind === "post" ? "Posts & calendar" : x.kind === "ad" ? "Ads & decisions" : "Promoter & creator links", x.state === "live")] : [];
  });
  const messages = d.audience.messages.filter((x) => x.scope === scope && !x.stopped).flatMap((x) => { const text = wrong([x.subject, x.text]); return text ? [row(x.id, "Message", x.name, text, `/campaigns?message=${x.id}${at}`, x.ownerId, "Campaign drafts", messageState(d.audience, x) === "given")] : []; });
  const press = d.press.releases.filter((x) => x.scope === scope).flatMap((x) => { const text = wrong([x.title, x.text]); return text ? [row(x.id, x.kind === "blog" ? "Article" : "Press text", x.title, text, `/press?episode=${scope}`, x.ownerId, "PR workspace", x.issues.length > 0)] : []; });

  const dated = !move || !episode.date ? [] : [
    ...live.filter((b) => b.slot.start && onOld(b.slot.start, episode)).map((b) => row(b.id, "Set", b.artist, `Still on ${slotText(b.slot)}.`, `/bookings?booking=${b.id}`, b.ownerId, "Bookings", true)),
    ...p.blocks.filter((x) => x.scope === scope && onOld(x.start, episode)).map((x) => row(x.id, "Timetable", x.title, `Still on ${timeText(x)}.`, `/schedule?episode=${scope}`, x.ownerId, "Stage scheduling")),
    ...p.zones.filter((x) => x.scope === scope && onOld(x.date, episode)).map((x) => row(x.id, "Zone", x.name, `Passes are for ${formatDate(x.date)}.`, `/accreditation?episode=${scope}`, "", "Accreditation planning", p.nominations.some((n) => n.state === "approved" && n.zoneIds.includes(x.id)))),
    ...p.deals.filter((x) => x.scope === scope && !x.ended && x.hold && !(x.hold.from <= episode.date! && episode.date! <= x.hold.to)).map((x) => row(x.id, "Plot", x.sells || "A trader", `Held from ${formatDate(x.hold!.from)} to ${formatDate(x.hold!.to)}.`, `/venue?episode=${scope}`, "", "Vendors & venue", true)),
    ...p.requirements.filter((x) => x.scope === scope && !x.waived && x.needed && x.needed < episode.date!).map((x) => row(x.id, "Document", x.title, `Has to be valid only until ${formatDate(x.needed!)}.`, `/readiness?requirement=${x.id}`, x.ownerId, "Readiness & documents")),
  ];
  const due = move ? dueChanges(d.work, episode).length : 0;
  const tasks = due ? [row("due", "Tasks", `${due} ${due === 1 ? "deadline follows" : "deadlines follow"} the event date`, "Look at them and move them together.", "/setup?view=tasks", episode.ownerId, "")] : [];
  return [...team, ...sheets, ...site, ...posts, ...messages, ...press, ...shifts, ...dated, ...tasks];
}
