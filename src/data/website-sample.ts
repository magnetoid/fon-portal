/** A sample website with invented events and words, built with the same rules as a real one. */
import type { Act } from "./cases";
import { SAMPLE_PRESS } from "./marketing-sample";
import { SAMPLE_MEDIA } from "./media-sample";
import { addEvent, addPost, addRecording, checkRecording, EMPTY_WEBSITE, emptyEvent, emptyPage, MENU, PAGES, publish, saveDraft, saveSeason, type Around, type EventContent, type PageContent, type R, type SetTime, type Website } from "./website";

function sample(): Website {
  let s: Website = { ...EMPTY_WEBSITE, pages: PAGES.map(([id]) => ({ id, scope: "company", ownerId: "marketing-lead", draft: emptyPage(), releases: [], live: null, log: [] })) };
  const ok = (r: R) => { if (typeof r === "string") throw new Error(r); s = r; };
  const day = (d: number, by = "marketing-lead"): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z` });
  const around: Around = { media: SAMPLE_MEDIA, press: SAMPLE_PRESS, names: { bookings: [], cases: [] }, today: "2026-12-22" };
  const page = (id: string, change: Partial<PageContent>) => { ok(saveDraft(s, "pages", id, { ...emptyPage(), ...change }, day(10))); ok(publish(s, "pages", id, "", around, day(11))); };
  page("home", { kicker: "Freaks of Nature", title: "Come as you are.", text: "Electronic music, art and a street full of friendly faces. We move from one city to the next and build a small world in each.", picture: { assetId: "a4", pin: null }, alt: "A crowd under pink light" });
  page("about", { kicker: "Music, art and people", title: "A place to be yourself.", text: "Every event starts with a place. We look at its streets, its colours and its stories, and build a night around them.\n\nThe music is electronic. The art is made by hand. The rest is made by the people who come.", picture: { assetId: "a1", pin: null }, alt: "A round smiling face, our sample mark" });
  page("relive", { kicker: "Recordings", title: "Relive", text: "Full sets from past seasons." });
  page("site", { title: "Freaks of Nature", text: "Electronic music, art and people.", menu: MENU });

  ok(saveSeason(s, 1, "Where it began"));
  ok(saveSeason(s, 2, "The Europe chapter"));
  const event = (scope: string, content: Partial<EventContent>, live = true) => {
    ok(addEvent(s, scope, { ...emptyEvent(2), ...content }, "marketing-lead", day(12)));
    const id = s.events.at(-1)!.id;
    if (live) ok(publish(s, "events", id, "", around, day(13)));
    return id;
  };
  const set = (n: number, artist: string, stage: string, start: string, end: string): SetTime => ({ id: `s${n}`, artist, stage, start, end });
  event("s2-e03", { name: "Lis Be Freaks", city: "Lisbon, Portugal", summary: "A painted street, two stages and one long night by the river.", picture: { assetId: "a2", pin: null }, alt: "Drawing of a street with painted houses", faq: [{ id: "q1", q: "How old do I have to be?", a: "You have to be 18 or older. Bring an identity card." }] });
  const harbour: Partial<EventContent> = {
    name: "Harbour Night", city: "Sample City", venue: "Old Harbour Hall", start: "2027-04-10", doors: "18:00", tickets: "https://example.com/harbour-night", summary: "One evening between the cranes, with music until two.",
    access: "The entrance on the water side has no steps. Tell a person at the door if you need help.",
    sets: [set(1, "Mira Tal", "Crane stage", "2027-04-10T19:00", "2027-04-10T20:30"), set(2, "Dune Radio", "Crane stage", "2027-04-10T21:00", "2027-04-10T23:00"), set(3, "Pavel & Io", "Boat stage", "2027-04-10T20:00", "2027-04-10T22:00"), set(4, "Dune Radio", "Boat stage", "2027-04-11T00:30", "2027-04-11T02:00")],
    faq: [{ id: "q1", q: "May I bring a bag?", a: "A small bag is fine. Larger bags stay at the cloakroom." }, { id: "q2", q: "Is there food?", a: "Yes, six stands with hot food, also without meat." }],
  };
  const night = event("", harbour);
  const later = s.events.find((d) => d.id === night)!.draft;
  ok(saveDraft(s, "events", night, { ...later, sets: later.sets.map((x) => (x.id === "s1" ? { ...x, start: "2027-04-10T19:30" } : x)) }, day(16)));
  ok(publish(s, "events", night, "Mira Tal starts half an hour later", around, day(16)));
  event("", { name: "Rooftop Evening", city: "Sample City", start: "2027-04-10", end: "2027-04-11", summary: "Two slow evenings above the city." }, false);
  const past = (name: string, when: string, summary: string, more: Partial<EventContent> = {}) => event("", { season: 1, kind: "past", name, when, city: "Sample City", summary, ...more });
  const moon = past("Paper Moon", "December 2021", "The first night: one stage, one moon made of paper.", { picture: { assetId: "a4", pin: null }, alt: "A crowd under pink light" });
  const salt = past("Salt Garden", "May 2022", "A garden by the sea, open until sunrise.");
  past("Tin Parade", "October 2023", "A parade of tin animals through the old town.");
  past("Glass Yard", "", "A world made of glass, designed but never opened.", { kind: "concept" });
  for (const [eventId, artist, link] of [[moon, "Mira Tal", "moon-mira"], [salt, "Dune Radio", "salt-dune"], [salt, "Pavel & Io", "salt-pavel"]]) ok(addRecording(s, { eventId, artist, link: `https://example.com/watch/${link}`, ownerId: "marketing-lead" }, "2026-12-22"));
  s = checkRecording(checkRecording(s, "r1", day(14)), "r2", day(14));

  ok(addPost(s, SAMPLE_PRESS, "r3", day(19)));
  ok(saveDraft(s, "posts", "p1", { ...s.posts[0].draft, summary: "How we help you find your way at midnight.", picture: { assetId: "a3", pin: null }, alt: "A yellow circle on a dark poster" }, day(19)));
  ok(publish(s, "posts", "p1", "", around, day(20)));
  return s;
}
export const SAMPLE_WEBSITE: Website = sample();
