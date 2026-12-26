/** Sample production records, built with the same rules as real ones. */
import { SAMPLE_ARTISTS } from "./artists";
import { SAMPLE_CASES, type Act } from "./cases";
import { handOver, openIncident, release, saveBlock, savePlan, timetable, type Block, type Production, type R } from "./production";
import { addUsual, reviewEvidence, sendEvidence, waive } from "./readiness";
import { place, register, reshape } from "./sitemap";
import { decidePass, emptyDeal, emptyPlot, emptyZone, exportBatch, holdPlot, nominate, recordAnswer, saveCategory, saveDeal, saveOrganisation, savePlot, saveZone } from "./site";

export const EMPTY_PRODUCTION: Production = { blocks: [], plans: [], releases: [], incidents: [], handovers: [], requirements: [], decisions: [], plots: [], deals: [], zones: [], categories: [], organisations: [], nominations: [], batches: [] };

function sample(): Production {
  let s = EMPTY_PRODUCTION;
  const ok = (r: R) => { if (typeof r === "string") throw new Error(r); s = r; };
  const scope = "s2-e03";
  const today = "2026-12-18";
  const day = (d: number, by = "production-lead", hour = "10"): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T${hour}:00:00.000Z` });
  const block = (kind: Block["kind"], stage: string, title: string, start: string, end = start, ownerId = "production-lead", id = "") => ok(saveBlock(s, { id, scope, kind, stage, title, start, end, zone: "Europe/Lisbon", ownerId, equipment: "" }));
  block("build", "Main stage", "Main stage build", "2027-03-12T08:00", "2027-03-12T16:00");
  block("doors", "", "Doors open", "2027-03-13T17:30");
  block("soundcheck", "Main stage", "Soundcheck, Nova Prado", "2027-03-13T15:00", "2027-03-13T16:00", "creative-lead");
  block("other", "Garden stage", "Screen test", "2027-03-13T15:30", "2027-03-13T16:15", "creative-lead");
  block("curfew", "", "Curfew", "2027-03-14T02:00");
  block("strike", "Main stage", "Main stage load-out", "2027-03-14T02:30", "2027-03-14T08:30");
  ok(savePlan(s, { bookingId: "b1", ownerId: "production-lead", equipment: "Monitor mixer", changeover: 30 }));
  ok(release(s, scope, timetable(s, SAMPLE_ARTISTS, SAMPLE_CASES, today, scope), 0, "First timetable for planning", day(18)));
  block("doors", "", "Doors open", "2027-03-13T18:00", undefined, undefined, "k2");

  ok(addUsual(s, scope));
  const need = (title: string) => s.requirements.find((r) => r.title === title)!.id;
  s = { ...s, requirements: s.requirements.map((r) => ({ ...r, place: r.gate === "close" ? "" : "Venue", needed: r.gate === "close" ? null : "2027-03-14", due: { build: "2027-02-26", doors: "2027-03-05", show: "2027-03-10", close: "2027-03-31" }[r.gate] })) };
  const send = (title: string, until: string | null, d: number, by: string) => ok(sendEvidence(s, need(title), s.requirements.find((r) => r.title === title)!.evidence.length, { link: "https://example.com/document", until }, day(d, by)));
  send("Public liability insurance", "2027-12-31", 15, "finance-lead");
  ok(reviewEvidence(s, need("Public liability insurance"), 1, true, "", today, day(16)));
  send("Stage build and load plan", null, 17, "production-lead");
  ok(reviewEvidence(s, need("Stage build and load plan"), 1, false, "Add the weight of the screen.", today, day(18)));
  send("Accessible routes checked", null, 20, "production-lead");
  ok(waive(s, need("Rented equipment returned"), "Nothing is rented for this episode yet.", day(20)));

  for (const [label, location, size, needs] of [["F1", "Food court, by the entrance", "3 × 3 m", "Power 32 A, water"], ["F2", "Food court, garden side", "3 × 3 m", "Power 16 A"], ["M1", "Next to the box office", "4 × 2 m", "Power 16 A"]]) ok(savePlot(s, { ...emptyPlot(scope), label, location, size, needs }));
  ok(saveDeal(s, { ...emptyDeal(scope, "v4"), sells: "T-shirts and posters", share: 10, minimum: 500, agreed: true, basis: "Sales without tax, from the till report" }));
  ok(holdPlot(s, "d1", { plotId: "p3", from: "2027-03-12", to: "2027-03-14" }, () => ""));

  for (const [name, gate] of [["Backstage", "Gate B"], ["Main stage", "Stage door"], ["Production office", "Gate B"]]) ok(saveZone(s, { ...emptyZone(scope), name, gate, date: "2027-03-13", collection: "Box office", hours: "10:00 to 20:00", contact: "Production lead" }));
  ok(saveCategory(s, { id: "", scope, name: "Crew", zoneIds: ["z1", "z2"] }));
  ok(saveCategory(s, { id: "", scope, name: "Artist party", zoneIds: ["z1"] }));
  ok(saveOrganisation(s, { id: "", scope, name: "FoN crew", contact: "People lead", categoryId: "c1", quota: 12 }));
  ok(saveOrganisation(s, { id: "", scope, name: "Northline Agency", contact: "Booking agent", categoryId: "c2", quota: 1 }));
  ok(nominate(s, "o1", "Ana Vale\nLeo Marsh", "Stage hand"));
  ok(nominate(s, "o2", "Nova Prado\nSam Reyes", "Artist party"));
  ok(decidePass(s, "n1", 1, "approved", ""));
  ok(decidePass(s, "n3", 1, "approved", ""));
  ok(exportBatch(s, scope, day(20)));
  ok(recordAnswer(s, "b1", ["n1-z1", "n3-z1"], "accepted", ""));
  ok(recordAnswer(s, "b1", ["n1-z2"], "rejected", "The surname does not match the ID list."));

  for (const [key, x, y, w, h] of [["zone:z1", 58, 4, 38, 24], ["zone:z2", 30, 30, 40, 26], ["zone:z3", 78, 32, 18, 14], ["plot:p1", 4, 6, 10, 8], ["plot:p2", 16, 6, 10, 8], ["plot:p3", 4, 40, 12, 6]] as const) {
    ok(place(s, scope, key.split(":")[0] as "plot" | "zone", key.slice(5)));
    ok(reshape(s, scope, key, { x, y, w, h }));
  }
  ok(register(s, scope, "First plan from the venue walk.", day(17)));
  ok(reshape(s, scope, "plot:p2", { x: 16, y: 16, w: 10, h: 8 }));

  ok(handOver(s, scope, "production-lead", "", day(18)));
  ok(openIncident(s, { scope, title: "The loading bay is shared on 12 March", stage: "", ownerId: "production-lead", seen: "2026-12-21T15:00", zone: "Europe/Lisbon" }, day(21, "production-lead", "16")));
  ok(handOver(s, scope, "creative-lead", "The venue answers about the loading bay on Monday.", day(22)));
  return s;
}
export const SAMPLE_PRODUCTION: Production = sample();
