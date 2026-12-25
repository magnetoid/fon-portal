/** Sample marketing with invented names, built with the same rules as real work. */
import { addPause, approveJourney, askApproval, emptyJourney, emptyMessage, emptySegment, EMPTY_AUDIENCE, linkOrder, makeList, markTested, peopleOf, reviewMessage, saveJourney, saveMessage, saveProfile, saveSegment, type Audience, type Orders } from "./audience";
import type { Act } from "./cases";
import { SAMPLE_CONSENT } from "./consent";
import { addDeal, decide, EMPTY_MARKETING, emptyCampaign, emptyPlacement, importAds, importTiers, importTouches, issueLink, saveCampaign, savePage, savePlacement, savePromoter, saveStage, saveTier, saveTouchpoint, schedule, stagesOf, startMap, recordOutcome, type Kind, type Marketing, type Placement } from "./marketing";
import { SAMPLE_MEDIA } from "./media-sample";
import { addCoverage, addFact, addPitch, askReview, confirmFact, editCoverage, EMPTY_PRESS, emptyRelease, issue, reviewRelease, saveJournalist, saveOutlet, saveRelease, type Press } from "./press";
import { ask, EMPTY_SERVICE, saveExample, saveHours, type Service } from "./service";
import { SAMPLE_SETTINGS } from "./settings";

const scope = "s2-e03";
const zone = "Europe/Lisbon";
const today = "2026-12-22";
const day = (d: number, by = "marketing-lead", hour = 10): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00.000Z` });
const NOBODY = { bookings: [], cases: [] };
/** Builds a state step by step, and stops when a rule refuses the sample. */
function builder<T extends object>(start: T) {
  let s = start;
  return { get: () => s, ok: (next: (s: T) => T | string) => { const r = next(s); if (typeof r === "string") throw new Error(r); s = r; } };
}

function marketing(): Marketing {
  const { get, ok } = builder(EMPTY_MARKETING);
  ok((s) => startMap(s, scope));
  const [discover, , book, arrive] = stagesOf(get(), scope);
  ok((s) => saveStage(s, { ...discover, goal: "Feel curious about the night", feeling: 4, ownerId: "creative-lead" }));
  ok((s) => saveStage(s, { ...book, goal: "Buy without doubt", friction: "People ask for the final price with fees", proof: "checked", feeling: 3, ownerId: "marketing-lead" }));
  ok((s) => saveTouchpoint(s, { id: "", stageId: discover.id, title: "Sees the first post", channel: "Instagram", ownerId: "marketing-lead", link: "" }));
  ok((s) => saveTouchpoint(s, { id: "", stageId: book.id, title: "Buys a ticket", channel: "Website", ownerId: "digital-team", link: "https://example.com/lisbon/tickets" }));
  ok((s) => saveTouchpoint(s, { id: "", stageId: arrive.id, title: "Reads how to get there", channel: "Email", ownerId: "production-lead", link: "" }));
  ok((s) => savePage(s, scope, "https://example.com/lisbon"));
  ok((s) => savePage(s, "s2-demo", "https://example.com/club"));
  ok((s) => saveCampaign(s, { ...emptyCampaign(scope, "marketing-lead"), name: "Lisbon announcement", market: "Portugal", objective: "Sell the first 200 tickets", hypothesis: "The painted street brings more clicks than a crowd photo", audience: "People in Lisbon who like small festivals", from: "2026-12-14", to: "2027-01-31", ceiling: 600, fee: 150 }));
  ok((s) => saveCampaign(s, { ...emptyCampaign("s2-demo", "marketing-lead"), name: "Club warm-up", objective: "Fill the first night" }));
  const add = (kind: Kind, more: Partial<Placement>, d: number, where = scope, campaignId = "c1") => ok((s) => savePlacement(s, { ...emptyPlacement(where, zone, kind, campaignId), landing: "https://example.com/lisbon/tickets", ...more }, day(d)));
  const street = { ref: { assetId: "a2", pin: null }, alt: "A painted street at night with one lit door" };
  add("post", { ...street, title: "The street opens", account: "@fon.sample", caption: "One door is lit. Tickets are out." }, 14);
  ok((s) => schedule(s, SAMPLE_MEDIA, "p1", "2026-12-16T18:00", NOBODY, day(15).at, day(15)));
  ok((s) => recordOutcome(s, "p1", { outcome: "live", link: "https://example.com/social/1", reason: "" }, day(16, "digital-team", 18).at, day(16, "digital-team", 18)));
  add("ad", { ...street, title: "Painted street, Lisbon", channel: "Instagram", account: "Sample ad account", adIds: ["AD-501", "AD-502"] }, 15);
  ok((s) => issueLink(s, SAMPLE_MEDIA, "p2", NOBODY, "2026-12-16", day(16)));
  add("ad", { ref: { assetId: "a2", pin: null }, alt: "One lit door", title: "Lit door, search", channel: "Google", account: "Sample search account", adIds: ["AD-700"] }, 15);
  ok((s) => issueLink(s, SAMPLE_MEDIA, "p3", NOBODY, "2026-12-16", day(16)));
  ok((s) => savePromoter(s, { id: "", scope, name: "Casa Amarela", kind: "Promoter", email: "casa@example.com" }));
  ok((s) => addDeal(s, "m1", { agreement: "https://example.com/agreements/casa", revision: "1", rate: 10, from: "2026-12-10", to: "2027-04-30" }, day(10)));
  add("partner", { title: "Casa Amarela newsletter", channel: "Email", promoterId: "m1", code: "CASA10" }, 16);
  ok((s) => issueLink(s, SAMPLE_MEDIA, "p4", NOBODY, "2026-12-17", day(17)));
  add("post", { ...street, title: "Behind the lit door", account: "@fon.sample", caption: "Who painted all this?" }, 20);
  ok((s) => schedule(s, SAMPLE_MEDIA, "p5", "2027-01-08T18:00", NOBODY, day(20).at, day(20)));
  add("post", { ref: { assetId: "a4", pin: null }, alt: "Dancing people under pink light", title: "Club teaser", account: "@fon.sample", caption: "A small night before the big one.", landing: "https://example.com/club" }, 20, "s2-demo", "c2");
  ok((s) => schedule(s, SAMPLE_MEDIA, "p6", "2027-01-08T18:15", NOBODY, day(20).at, day(20)));
  add("post", { title: "First name on the poster", account: "@fon.sample" }, 21);
  ok((s) => importAds(s, scope, "Sample ad reports", ["placement,date,spend,seen,clicks,results,currency", "AD-501,2026-12-17,40,5200,88,3,EUR", "AD-502,2026-12-17,25,3100,41,0,EUR", "AD-501,2026-12-18,60,7900,130,6,EUR", "p3,2026-12-18,35,1200,54,,EUR"].join("\n"), today, day(19)));
  ok((s) => importTouches(s, scope, "Sample Tickets", ["order,placement,date,via", "T-1001,p2,2026-12-17,link", "T-1001,p1,2026-12-18,link", "T-1002,p2,2026-12-18,link", "T-1002,CASA10,2026-12-19,code"].join("\n"), ["T-1001", "T-1002", "T-1003"], day(20)));
  ok((s) => decide(s, { placementId: "p3", choice: "change", reason: "Many clicks, but the report has no results", next: "Try the crowd photo once its permission covers ads", ownerId: "marketing-lead", due: "2027-01-05" }, day(21)));
  ok((s) => saveTier(s, { id: "", scope, name: "Early ticket", type: "EARLY", allocation: 100, from: "2026-12-16", to: "2027-01-10" }));
  ok((s) => saveTier(s, { id: "", scope, name: "Standard ticket", type: "STD", allocation: 400, from: "2027-01-11", to: null }));
  ok((s) => importTiers(s, scope, "Sample Tickets", "type,paid,free,held,voided,refunded\nEARLY,40,4,10,0,0\nSTD,0,0,40,0,0", day(18)));
  ok((s) => importTiers(s, scope, "Sample Tickets", "type,paid,free,held,voided,refunded\nEARLY,65,4,10,0,2\nSTD,0,0,40,0,0", day(22)));
  return get();
}
export const SAMPLE_MARKETING: Marketing = marketing();

const SAMPLE_ORDERS: Orders = [{ scope, ref: "T-1002", provider: "Sample Tickets", date: "2026-12-19", currency: "EUR", tickets: 25, sold: 750, refunded: 0, value: 750 }];
function audience(): Audience {
  const { get, ok } = builder(EMPTY_AUDIENCE);
  ok((s) => saveProfile(s, { id: "k1", name: "Mira Fan", market: "Portugal" }));
  ok((s) => saveProfile(s, { id: "k2", name: "Jonas Reis", market: "Germany" }));
  ok((s) => linkOrder(s, SAMPLE_ORDERS, { scope, order: "T-1002", contactId: "k2", holders: "Ana Reis, Tom Reis", proof: "He wrote from this address with the order number" }, day(20)));
  ok((s) => saveSegment(s, { ...emptySegment(scope), name: "Interested in Lisbon", interest: scope }));
  ok((s) => saveSegment(s, { ...emptySegment(scope), name: "Has a Lisbon ticket", bought: "event", event: scope }));
  ok((s) => saveSegment(s, { ...emptySegment("company"), name: "Quiet for three months", quietDays: 90 }));
  ok((s) => addPause(s, { contactId: "k1", scope: "s2-demo", until: "2027-01-31", reason: "Asked for news about Lisbon only" }, today, day(20)));
  const text = { ...emptyMessage(scope, "marketing-lead"), campaignId: "c1", segmentId: "s1", link: "https://example.com/lisbon/tickets" };
  ok((s) => saveMessage(s, { ...text, name: "Tickets are out", subject: "One door is lit", text: "Hello {{name}},\n\nTickets for {{event}} are out: {{link}}" }));
  ok((s) => markTested(s, "l1", day(16)));
  ok((s) => askApproval(s, "l1"));
  ok((s) => reviewMessage(s, "l1", 1, true, "", day(17)));
  ok((s) => makeList(s, peopleOf(s, SAMPLE_CONSENT, SAMPLE_ORDERS), "l1", today, day(21)));
  ok((s) => saveMessage(s, { ...text, name: "Prices go up", subject: "Early tickets end on 10 January", text: "Hello {{name}},\n\nEarly tickets end on 10 January: {{link}}" }));
  ok((s) => markTested(s, "l2", day(21)));
  ok((s) => askApproval(s, "l2"));
  const step = emptyJourney(scope, "marketing-lead").steps[0];
  ok((s) => saveJourney(s, { ...emptyJourney(scope, "marketing-lead"), name: "From sign-up to ticket", segmentId: "s1", goal: "The person buys a ticket", steps: [
    { ...step, text: "Welcome. Here is what the night is about." },
    { ...step, id: "e2", wait: 48, channel: "whatsapp", template: true, fallback: "email", text: "Tickets are out." },
    { ...step, id: "e3", wait: 72, only: "buyers", text: "How to get there and when the doors open." },
  ] }, day(18)));
  ok((s) => approveJourney(s, "y1", 1, day(19)));
  return get();
}
export const SAMPLE_AUDIENCE: Audience = audience();

function press(): Press {
  const { get, ok } = builder(EMPTY_PRESS);
  ok((s) => saveOutlet(s, { id: "", name: "Sample City Weekly", site: "https://example.com/weekly", country: "Portugal" }));
  ok((s) => saveOutlet(s, { id: "", name: "Night Notes", site: "https://example.com/night", country: "Portugal" }));
  ok((s) => saveJournalist(s, { id: "", outletId: "o1", name: "Rita Prado", beat: "Culture", route: "culture@example.com", market: "Portugal", ownerId: "marketing-lead", prefers: "Short emails in the morning", declined: null }));
  ok((s) => saveJournalist(s, { id: "", outletId: "o2", name: "Leo Marsh", beat: "Music", route: "leo@example.com", market: "Portugal", ownerId: "marketing-lead", prefers: "", declined: { scope: "company", reason: "Writes only about concerts he visits himself" } }));
  ok((s) => saveRelease(s, { id: "", scope, kind: "press", title: "A painted street comes to Lisbon", text: "Freaks of Nature opens a painted street in Lisbon. Tickets are on sale now.", ownerId: "marketing-lead", embargo: null }));
  ok((s) => addFact(s, "r1", "Tickets are on sale since 16 December", "Ticket shop"));
  ok((s) => confirmFact(s, "r1", "f1", day(16)));
  ok((s) => askReview(s, "r1", NOBODY, today));
  ok((s) => reviewRelease(s, "r1", true, ""));
  ok((s) => issue(s, "r1", NOBODY, today, day(17)));
  ok((s) => addPitch(s, "j1", "r1", false, today, day(17)));
  ok((s) => saveRelease(s, { id: "", scope, kind: "blog", title: "How we paint a street", text: "Before the first door opens, somebody paints every stone.", ownerId: "creative-lead", embargo: "2027-01-15" }));
  ok((s) => addFact(s, "r2", "The street is painted by hand", "Creative lead"));
  ok((s) => saveRelease(s, { id: "", scope, kind: "blog", title: "Why every stage has its own colour", text: "You meet a friend in the crowd and ask where to go next. Nobody remembers the name of a stage at midnight, but everybody remembers a colour.\n\nSo each stage gets one, and it follows you everywhere: on the map, on the signs and on the shirts of the crew.\n\nIf you are lost, look up. The lights will tell you where you are.", ownerId: "marketing-lead", embargo: null }));
  ok((s) => addFact(s, "r3", "Each stage has one colour on the map and the signs", "Creative lead"));
  ok((s) => confirmFact(s, "r3", "f1", day(18)));
  ok((s) => askReview(s, "r3", NOBODY, today));
  ok((s) => reviewRelease(s, "r3", true, ""));
  ok((s) => issue(s, "r3", NOBODY, today, day(19)));
  const article = { scope, title: "A street made of paint", summary: "Announces the event and the start of ticket sales.", originId: "" };
  ok((s) => addCoverage(s, { ...article, outlet: "Sample City Weekly", url: "https://example.com/weekly/painted-street?utm_source=mail", date: "2026-12-19" }, today, day(19)));
  ok((s) => editCoverage(s, "c1", { state: "ours", inReport: true }));
  ok((s) => addCoverage(s, { ...article, outlet: "Night Notes", url: "https://example.com/night/street", date: "2026-12-20", originId: "c1" }, today, day(20)));
  return get();
}
export const SAMPLE_PRESS: Press = press();

function service(): Service {
  const { get, ok } = builder(EMPTY_SERVICE);
  ok((s) => saveHours(s, { from: 10, to: 18, contact: "Help desk at the entrance" }));
  ok((s) => saveExample(s, { id: "", question: "Where should I go when I arrive?", reply: "Thanks for checking. Please follow the signs at the entrance. If you need a way without stairs, our team at the door will help you." }));
  ok((s) => ask(s, SAMPLE_SETTINGS.knowledge, { id: "", scope, guest: "Jonas", inbox: "Email", text: "I cannot come. Can I get a refund?" }, day(22, "party", 9)));
  return get();
}
export const SAMPLE_SERVICE: Service = service();
