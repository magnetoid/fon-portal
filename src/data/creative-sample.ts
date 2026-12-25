/** Sample creative work with invented names, built with the same rules as real work. */
import type { Act } from "./cases";
import { addRemark, ask, choose, EMPTY_CREATIVE, saveIdea, saveLesson, saveOutput, type Creative, type LessonInput, type R, type StepId } from "./creative";
import { SAMPLE_MEDIA } from "./media-sample";

function sample(): Creative {
  let s = EMPTY_CREATIVE;
  const ok = (r: R) => { if (typeof r === "string") throw new Error(r); s = r; };
  const day = (d: number, by = "creative-lead"): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z` });
  const scope = "s2-e03";
  const idea = (stepId: StepId, title: string, text: string, d: number, assetId = "") => ok(saveIdea(s, { id: "", scope, stepId, title, text, link: "", assetId }, day(d)));
  idea("name", "The Night Workshop", "A place where strange things are repaired after dark.", 3);
  idea("name", "Rooftop Radio", "Signals from one roof to another.", 3);
  ok(choose(s, "i1", "episode", "", day(5)));
  idea("story", "The lost machine", "Guests bring the last missing part of a machine that makes the night go on.", 6);
  ok(choose(s, "i3", "episode", "", day(7)));
  idea("look", "Painted street", "Flat shapes, warm walls, blue shadows.", 8, "a2");
  idea("look", "Paper cutouts", "Layers of torn paper with visible edges.", 8);
  ok(choose(s, "i4", "episode", "", day(9)));
  idea("place", "Old print hall", "Tall windows, metal stairs, one long table.", 11);
  ok(addRemark(s, scope, "place", "The venue allows nothing on the north wall.", day(12, "production-lead")));
  ok(ask(s, { scope, text: "Which words may we use from the venue’s history?", ownerId: "creative-lead", due: "2027-01-08" }, day(12, "marketing-lead")));
  ok(saveOutput(s, { id: "", scope, title: "Announcement poster", templateId: "hero", quantity: 1, channel: "Social media", size: "1080 × 1350", format: "PNG", follows: ["name", "look"] }));
  ok(saveOutput(s, { id: "", scope, title: "Artist card", templateId: "artist", quantity: 4, channel: "Social media", size: "1080 × 1080", format: "PNG", follows: ["look"] }));
  const lesson = (title: string, assetId: string, seen: number, results: number): LessonInput => ({ id: "", scope: "s2-demo", title, assetId, channel: "Social media", market: "Lisbon", audience: "People who came before", objective: "Open the ticket page", from: "2026-11-02", to: "2026-11-08", seen, results, hypothesis: "Faces work better than drawings.", lesson: "" });
  ok(saveLesson(s, SAMPLE_MEDIA, lesson("Crowd photo", "a4", 4200, 189), day(10, "marketing-lead")));
  ok(saveLesson(s, SAMPLE_MEDIA, lesson("Face mark", "a1", 4100, 98), day(10, "marketing-lead")));
  return s;
}
export const SAMPLE_CREATIVE: Creative = sample();
