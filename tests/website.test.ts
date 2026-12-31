import { expect, it } from "vitest";
import { SAMPLE_ARTISTS } from "@/data/artists";
import { SAMPLE_CASES } from "@/data/cases";
import { SAMPLE_PRESS } from "@/data/marketing-sample";
import { block } from "@/data/media";
import { SAMPLE_MEDIA } from "@/data/media-sample";
import { SAMPLE_PRODUCTION } from "@/data/production-sample";
import { answerFor, ask, EMPTY_SERVICE } from "@/data/service";
import { SAMPLE_EPISODES } from "@/data/setup";
import { addEvent, addPost, addRecording, articles, bySlug, catalogue, changesOf, checkRecording, countdown, drift, emptyEvent, factsOf, fromEpisode, hidden, isChanged, listed, playlist, problemOf, publicSets, publish, published, restore, saveDraft, slugOf, stageOf, takeOffline, takeSets, takeText, timetableOf, websiteSteps, type Around, type EventContent, type R, type Website } from "@/data/website";
import { SAMPLE_WEBSITE as S } from "@/data/website-sample";

const today = "2026-12-25";
const act = { by: "marketing-lead", at: "2026-12-25T10:00:00.000Z" };
const names = { bookings: SAMPLE_ARTISTS.bookings, cases: SAMPLE_CASES };
const a: Around = { media: SAMPLE_MEDIA, press: SAMPLE_PRESS, names, today };
const ok = (r: R): Website => { if (typeof r === "string") throw new Error(r); return r; };
const event = (s: Website, name: string) => s.events.find((d) => d.draft.name === name)!;
const edit = (s: Website, id: string, change: Partial<EventContent>) => ok(saveDraft(s, "events", id, { ...s.events.find((d) => d.id === id)!.draft, ...change }, act));
const answer = (s: Website, slug: string, text: string) => answerFor(factsOf(bySlug(s, slug, today)!), bySlug(s, slug, today)!.scope || "company", text);

it("keeps drafts away from visitors, the assistant and the download", () => {
  const night = event(S, "Harbour Night");
  const s = edit(S, night.id, { summary: "A secret plan", tickets: "https://example.com/draft-shop" });
  expect(published(event(s, "Harbour Night"))!.summary).toBe("One evening between the cranes, with music until two.");
  expect(answer(s, "harbour-night", "tickets").text).toContain("https://example.com/harbour-night");
  expect(catalogue(s, today)).not.toMatch(/secret plan|draft-shop|Rooftop/);
  expect(bySlug(s, "rooftop-evening", today)).toBeUndefined();
});

it("changes one set time on one of two overlapping events, and rolls it back", () => {
  let s = edit(S, event(S, "Rooftop Evening").id, { sets: [{ id: "s1", artist: "Mira Tal", stage: "Roof", start: "2027-04-11T19:00", end: "2027-04-11T20:00" }] });
  s = ok(publish(s, "events", event(s, "Rooftop Evening").id, "", a, act));
  const at = (x: Website, slug: string) => answer(x, slug, "What time does Mira Tal play?").text;
  expect([at(s, "harbour-night"), at(s, "rooftop-evening")]).toEqual([expect.stringContaining("19:30, Crane stage"), expect.stringContaining("19:00, Roof")]);
  const id = event(s, "Harbour Night").id;
  s = edit(s, id, { sets: event(s, "Harbour Night").draft.sets.map((x) => (x.id === "s1" ? { ...x, start: "2027-04-10T20:00" } : x)) });
  expect(at(s, "harbour-night")).toContain("19:30");
  expect(changesOf(event(s, "Harbour Night"), a.media)).toEqual(["Lineup and times"]);
  expect(publish(s, "events", id, " ", a, act)).toBe("Write what changed.");
  s = ok(publish(s, "events", id, "Later", a, act));
  expect(at(s, "harbour-night")).toContain("20:00");
  s = ok(restore(s, "events", id, 1, a, act));
  expect(at(s, "harbour-night")).toContain("19:00, Crane stage");
  expect(at(s, "rooftop-evening")).toContain("19:00, Roof");
  expect(event(s, "Harbour Night").releases.map((r) => [r.n, r.restored])).toEqual([[1, null], [2, null], [3, null], [4, 1]]);
  expect(answer(s, "harbour-night", "Mira Tal time").source!.version).toBe(4);
  // The draft keeps what people were working on.
  expect(event(s, "Harbour Night").draft.sets[0].start).toBe("2027-04-10T20:00");
});

it("does not put back a version whose picture may no longer be shown", () => {
  const id = event(S, "Lis Be Freaks").id;
  let s = edit(S, id, { picture: null, alt: "" });
  s = ok(publish(s, "events", id, "No picture", a, act));
  const media = block(SAMPLE_MEDIA, "a2", "withdrawn", "The painter said no", act);
  if (typeof media === "string") throw new Error(media);
  expect(restore(s, "events", id, 1, { ...a, media }, act)).toContain("Version 1 cannot come back. The picture: Withdrawn: The painter said no");
  expect(typeof restore(s, "events", id, 1, a, act)).toBe("object");
  // Before that, the owner of a public page hears about it.
  expect(websiteSteps(S, { ...a, media }, SAMPLE_PRODUCTION, SAMPLE_EPISODES).find((x) => x.title.startsWith("Lis Be Freaks"))!.text).toBe("A public page needs you now");
});

it("warns when the permission for a public picture ends", () => {
  expect(websiteSteps(S, a, SAMPLE_PRODUCTION, SAMPLE_EPISODES).map((x) => x.id)).toEqual(["web recording r3"]);
  expect(websiteSteps(S, { ...a, today: "2027-01-16" }, SAMPLE_PRODUCTION, SAMPLE_EPISODES).map((x) => x.title)).toEqual([expect.stringContaining("Home: The picture: The permission ended"), expect.stringContaining("Paper Moon"), "Pavel & Io"]);
});

it("never names an artist before the agreed day, on any page", () => {
  const id = event(S, "Lis Be Freaks").id;
  expect(publish(edit(S, id, { summary: "With Nova Prado" }), "events", id, "Lineup", a, act)).toContain("Nova Prado may not be named yet");
  const night = event(S, "Harbour Night").id;
  expect(publish(edit(S, night, { faq: [{ id: "q1", q: "Who?", a: "nova prado" }] }), "events", night, "x", a, act)).toContain("Nova Prado may not be named yet");
  const home = ok(saveDraft(S, "pages", "home", { ...S.pages[0].draft, text: "Nova Prado is coming" }, act));
  expect(publish(home, "pages", "home", "x", a, act)).toContain("Nova Prado may not be named yet");
  expect(hidden("A quiet night", "s2-e03", a)).toBe("");
  expect(publicSets(SAMPLE_PRODUCTION, "s2-e03", a)).toMatchObject({ sets: [], held: [expect.stringContaining("Nova Prado")] });
});

it("takes the released timetable, and says when the page and the portal differ", () => {
  // The contract is signed and the day has come.
  const open: Around = { ...a, today: "2027-02-01", names: { ...names, bookings: names.bookings } };
  const sets = publicSets(SAMPLE_PRODUCTION, "s2-e03", open);
  const e03 = { ...SAMPLE_EPISODES[1], date: "2027-03-13", venue: "River Hall" };
  const id = event(S, "Lis Be Freaks").id;
  expect(drift(event(S, "Lis Be Freaks"), e03, SAMPLE_PRODUCTION, a)).toEqual(["Date: 13 March 2027 in Setup, Date to be announced on the page", "Venue: River Hall in Setup, nothing on the page"]);
  const s = ok(takeSets(edit(S, id, { start: "2027-03-13", venue: "River Hall" }), id, SAMPLE_PRODUCTION, open, act));
  expect(event(s, "Lis Be Freaks").draft).toMatchObject({ from: sets.n, sets: sets.sets, doors: sets.doors });
  expect(drift(event(ok(publish(s, "events", id, "Date", open, act)), "Lis Be Freaks"), e03, SAMPLE_PRODUCTION, open)).toEqual([]);
  expect(takeSets(S, event(S, "Harbour Night").id, SAMPLE_PRODUCTION, a, act)).toBe("No timetable is released for this event yet.");
});

it("counts down only to a real future date", () => {
  const c = event(S, "Harbour Night").draft;
  const opens = Date.parse("2027-04-10T17:00:00Z"); // 18:00 in Lisbon, summer time.
  expect(countdown(c, opens - 90 * 60_000)).toEqual({ days: 0, hours: 1, minutes: 30 });
  expect([countdown(c, opens), countdown(c, 0), countdown({ ...c, start: null }, 1), countdown({ ...c, kind: "past" }, 1)]).toEqual([null, null, null, null]);
});

it("moves an event to the archive after its last day, and its tickets with it", () => {
  const c = { ...event(S, "Harbour Night").draft, end: "2027-04-11" };
  expect([stageOf(c, "2027-04-11"), stageOf(c, "2027-04-12"), stageOf(c, "")]).toEqual(["event", "past", "event"]);
  const later = listed(S, "2027-04-12").find((e) => e.c.name === "Harbour Night")!;
  expect(answerFor(factsOf(later), "company", "tickets").text).toBe("Harbour Night is over.");
});

it("puts a set after midnight under the night before", () => {
  expect(timetableOf(event(S, "Harbour Night").draft).map((x) => [x.day, x.sets.length])).toEqual([["2027-04-10", 4]]);
});

it("checks addresses, dates and links", () => {
  expect(slugOf("Šuma & Más!")).toBe("suma-mas");
  const id = event(S, "Rooftop Evening").id;
  const why = (change: Partial<EventContent>) => { const s = edit(S, id, change); const d = s.events.find((x) => x.id === id)!; return problemOf(s, "events", d, d.draft, a); };
  expect(why({})).toBe("");
  expect(why({ slug: "Harbour Night" })).toContain("small letters");
  expect(why({ slug: "harbour-night" })).toContain("already has the address");
  expect(why({ end: "2027-04-09" })).toContain("before the first day");
  expect(why({ tickets: "javascript:alert(1)" })).toContain("https://");
  expect(why({ picture: { assetId: "a2", pin: null }, alt: "A street" })).toBe("The picture belongs to another event.");
  expect(why({ picture: { assetId: "a1", pin: null } })).toContain("Describe the picture");
  expect(why({ picture: { assetId: "a5", pin: null }, alt: "Film" })).toContain("The original is not available");
  expect(why({ start: null, end: null, sets: [{ id: "s1", artist: "X", stage: "", start: "2027-04-10T10:00", end: "" }] })).toContain("Enter the date");
  expect(saveDraft(S, "events", event(S, "Harbour Night").id, { ...event(S, "Harbour Night").draft, slug: "new" }, act)).toContain("cannot change");
  expect(addEvent(S, "s2-e03", { ...emptyEvent(2), name: "Again" }, "x", act)).toBe("This event already has a page.");
});

it("fixes the version of a picture at the release, and sees a newer one only as a change", () => {
  const live = published(event(S, "Lis Be Freaks"))!;
  expect(live.picture).toEqual({ assetId: "a2", pin: 1 });
  expect(isChanged(event(S, "Lis Be Freaks"), a.media)).toBe(false);
  expect(publish(S, "events", event(S, "Lis Be Freaks").id, "x", a, act)).toBe("Nothing changed since version 1.");
});

it("takes a page offline and publishes it again", () => {
  const id = event(S, "Harbour Night").id;
  expect(takeOffline(S, "events", id, "", act)).toBe("Write why.");
  expect(takeOffline(S, "pages", "home", "x", act)).toBe("The website always needs this page.");
  const s = ok(takeOffline(S, "events", id, "The hall is closed", act));
  expect(bySlug(s, "harbour-night", today)).toBeUndefined();
  expect(published(event(ok(publish(s, "events", id, "Open again", a, act)), "Harbour Night"))!.name).toBe("Harbour Night");
});

it("sets up a page from an episode", () => {
  const c = fromEpisode({ ...SAMPLE_EPISODES[1], date: "2027-03-13" }, 2);
  expect(c).toMatchObject({ name: "Lis Be Freaks", slug: "lis-be-freaks", start: "2027-03-13", zone: "Europe/Lisbon" });
});

it("shows only checked recordings of past events that have a public page", () => {
  expect(playlist(S, today).map((r) => r.artist)).toEqual(["Mira Tal", "Dune Radio"]);
  expect(playlist(checkRecording(S, "r3", act), today)).toHaveLength(3);
  expect(playlist(ok(takeOffline(S, "events", event(S, "Salt Garden").id, "x", act)), today)).toHaveLength(1);
  expect(addRecording(S, { eventId: event(S, "Harbour Night").id, artist: "A", link: "https://example.com/a", ownerId: "x" }, today)).toBe("Only a past event has recordings.");
  expect(addRecording(S, { eventId: event(S, "Salt Garden").id, artist: "A", link: "ftp://x", ownerId: "x" }, today)).toContain("https://");
});

it("takes articles only from issued texts, and stops when a fact is corrected", () => {
  expect(articles(S).map((p) => p.c.title)).toEqual(["Why every stage has its own colour"]);
  expect(addPost(S, SAMPLE_PRESS, "r2", act)).toBe("Choose an issued blog text.");
  const change = (r: object) => ({ ...a, press: { ...SAMPLE_PRESS, releases: SAMPLE_PRESS.releases.map((x) => (x.id === "r3" ? { ...x, ...r } : x)) } });
  const wrong = change({ correction: "A fact changed" });
  expect(websiteSteps(S, wrong, SAMPLE_PRODUCTION, SAMPLE_EPISODES)[0]).toMatchObject({ text: "A public page needs you now", href: "/website-cms?view=posts&open=p1" });
  const newer = change({ issues: [...SAMPLE_PRESS.releases.find((x) => x.id === "r3")!.issues, { n: 2, title: "Colours", text: "Better", facts: [], ...act }] });
  expect(websiteSteps(S, newer, SAMPLE_PRODUCTION, SAMPLE_EPISODES)[0].text).toBe("A public page is out of date");
  const s = ok(takeText(S, newer.press, "p1", act));
  expect(s.posts[0].draft).toMatchObject({ title: "Colours", issue: 2, slug: S.posts[0].draft.slug });
});

it("hands a refund to a person and keeps the page the visitor was reading", () => {
  const s = ask(EMPTY_SERVICE, factsOf(bySlug(S, "harbour-night", today)!), { id: "", scope: "company", guest: "", inbox: "Website live chat", text: "I want a refund", page: "Harbour Night, version 2" }, act);
  if (typeof s === "string") throw new Error(s);
  expect(s.conversations[0]).toMatchObject({ people: true, topic: "Refund", page: "Harbour Night, version 2" });
  expect(s.conversations[0].lines[1].text).not.toMatch(/will (get|be) refund/i);
});

it("answers only when the public facts cover the question, and never guesses from one word", () => {
  const say = (slug: string, text: string) => answer(S, slug, text);
  expect(say("harbour-night", "Where is Harbour Night?").text).toContain("Old Harbour Hall");
  expect(say("harbour-night", "Is there an entrance without steps?").text).toContain("no steps");
  expect(say("lis-be-freaks", "Where can I buy tickets?").text).toContain("no tickets for Lis Be Freaks");
  for (const [slug, text] of [["lis-be-freaks", "Is there a step-free entrance?"], ["harbour-night", "May I bring my dog?"], ["harbour-night", "How much is parking?"]]) expect(say(slug, text)).toMatchObject({ source: null, topic: "Question without an answer" });
});

it("tells visitors that an event is sold out, postponed or cancelled", () => {
  const id = event(S, "Harbour Night").id, now = Date.parse("2027-04-01T12:00:00Z");
  const told = (news: EventContent["news"]) => ok(publish(edit(S, id, { news }), "events", id, "News", a, act));
  const say = (s: Website, q: string) => answer(s, "harbour-night", q).text;
  const out = told("sold-out"), later = told("postponed"), off = told("cancelled");
  expect(say(out, "tickets")).toBe("Harbour Night is sold out.");
  expect(countdown(event(out, "Harbour Night").draft, now)).not.toBeNull();
  expect(say(off, "tickets")).toMatch(/is cancelled/);
  expect(say(later, "What time are the doors?")).toMatch(/postponed/);
  for (const s of [later, off]) { expect(countdown(event(s, "Harbour Night").draft, now)).toBeNull(); expect(say(s, "tickets")).not.toContain("https://"); }
  // The day after: a cancelled event never happened, a postponed one is still to come.
  const c = (s: Website) => stageOf({ ...event(s, "Harbour Night").draft, end: "2027-04-11" }, "2027-04-12");
  expect([c(out), c(later), c(off)]).toEqual(["past", "event", "concept"]);
  // Taking it away again is a change too.
  expect(isChanged(event(edit(out, id, { news: undefined }), "Harbour Night"), SAMPLE_MEDIA)).toBe(true);
});
