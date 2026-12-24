import { describe, expect, it } from "vitest";
import { SAMPLE_CASES } from "@/data/cases";
import { SAMPLE_HIRING } from "@/data/hiring";
import { SAMPLE_PEOPLE } from "@/data/people";
import { functionsFor, FUNCTION_SCREENS, MODULE_DEPARTMENT, modulesFor } from "@/data/modules";
import { SAMPLE_ARTISTS } from "@/data/artists";
import { SAMPLE_COMMERCIAL } from "@/data/commercial-sample";
import { SAMPLE_FINANCE } from "@/data/finance-sample";
import { SAMPLE_MEDIA } from "@/data/media-sample";
import { SAMPLE_MARKETING, SAMPLE_PRESS } from "@/data/marketing-sample";
import { SAMPLE_MERCHANDISE } from "@/data/merchandise-sample";
import { SAMPLE_PRODUCTION } from "@/data/production-sample";
import { SAMPLE_PURCHASING } from "@/data/purchases";
import { searchRecords } from "@/data/search";
import { FUNCTIONS, MODULE_NAMES, SAMPLE_SETTINGS } from "@/data/settings";
import { COMPANY_SCOPE, SAMPLE_EPISODES, scopesOf } from "@/data/setup";
import { blockMenu, channelName, findPages, linkKind, mentions, moveBlock, newBlock, openMention, roomsFor, SAMPLE_SHARED as S, toggleReaction, unreadIn, withMentions } from "@/data/shared";
import { addMonths, monthGrid, SAMPLE_WORK } from "@/data/work";

describe("calendar", () => {
  it("covers whole weeks, also when the month starts on Monday or ends on Sunday", () => {
    const december = monthGrid("2026-12-23");
    expect([december[0], december.at(-1), december.length]).toEqual(["2026-11-30", "2027-01-03", 35]);
    expect(monthGrid("2027-02-01")).toHaveLength(28);
  });
  it("moves by whole months, over a year end and from the 31st", () => {
    expect([addMonths("2026-12-31", 1), addMonths("2026-01-31", 1), addMonths("2026-01-05", -1)]).toEqual(["2027-01-01", "2026-02-01", "2025-12-01"]);
  });
});

describe("pages", () => {
  it("keeps every block's id when it moves, and stops at the ends", () => {
    const blocks = [newBlock("text", "a"), newBlock("text", "b")];
    expect(moveBlock(blocks, blocks[1].id, -1)).toEqual([blocks[1], blocks[0]]);
    expect(moveBlock(blocks, blocks[0].id, -1)).toBe(blocks);
  });
  it("opens the insert menu on a slash and narrows it", () => {
    expect(blockMenu("/")).toHaveLength(8);
    expect(blockMenu("/figma").map((b) => b.id)).toEqual(["link"]);
    expect(blockMenu("and/or")).toEqual([]);
  });
  it("finds text inside a page, within the picked episode", () => {
    const find = (episodeId: string, query: string) => findPages(S.pages, { episodeId, module: "", query }).map((p) => p.id);
    expect(find("all", "RADIOS spare")).toEqual(["p-handover"]);
    expect([find("s2-e03", "radios"), find("s2-e03", "")]).toEqual([[], ["p-guide"]]);
    expect(find("global", "")).toEqual(["p-start"]);
  });
  it("recognises Figma by its address, not by its name in a path", () => {
    expect([linkKind("https://www.figma.com/file/x"), linkKind("https://example.com/figma.com"), linkKind("https://notfigma.com/a.PDF")]).toEqual(["Figma", "Web page", "PDF"]);
  });
});

describe("chat", () => {
  it("counts other people's messages after the last one seen", () => {
    expect(unreadIn(S.messages, S.read, "production")).toBe(0);
    expect(unreadIn(S.messages, S.read, "creative")).toBe(2);
  });
  it("adds a reaction and takes it back without a trace", () => {
    const once = toggleReaction(S.messages[0], "✅", "creative-lead");
    expect(once.reactions).toEqual({ "✅": ["creative-lead"] });
    expect(toggleReaction(once, "✅", "creative-lead")).toEqual(S.messages[0]);
  });
  it("reads mentions of whole names only", () => {
    expect(withMentions("Hi @creative lead, ok?").map((p) => p.personId)).toEqual([undefined, "creative-lead", undefined]);
    expect(mentions("@Creative leaders", "creative-lead")).toBe(false);
    expect(openMention("ask @mark").people.map((p) => p.id)).toEqual(["marketing-lead"]);
    expect(openMention("a@mark").people).toEqual([]);
  });
  it("makes tidy channel names and hides other episodes' channels", () => {
    expect(channelName("  Stage & Lights! ")).toBe("stage-lights");
    const other = { id: "x", kind: "channel" as const, name: "x", scope: "s2-demo" };
    expect(roomsFor([...S.rooms, other], "s2-e03")).not.toContain(other);
  });
});

describe("modules", () => {
  it("knows a department for every module, and only real functions", () => {
    expect(Object.keys(MODULE_DEPARTMENT).sort()).toEqual([...MODULE_NAMES].sort());
    for (const name of Object.keys(FUNCTION_SCREENS)) expect(FUNCTIONS.map((f) => f.name)).toContain(name);
  });
  it("shows a role only what it may read", () => {
    const { grants } = SAMPLE_SETTINGS;
    expect(modulesFor(grants, "company", "full")).toEqual(MODULE_NAMES);
    expect(functionsFor(grants, "company", "creative").length).toBeLessThan(FUNCTIONS.length);
  });
});

describe("record search", () => {
  const records = { work: SAMPLE_WORK, cases: SAMPLE_CASES, people: SAMPLE_PEOPLE, vacancies: SAMPLE_HIRING.vacancies, bookings: SAMPLE_ARTISTS.bookings, approvals: SAMPLE_ARTISTS.approvals, purchases: SAMPLE_PURCHASING.purchases, vendors: SAMPLE_PURCHASING.vendors, requirements: SAMPLE_PRODUCTION.requirements, incidents: SAMPLE_PRODUCTION.incidents, accounts: SAMPLE_COMMERCIAL.accounts, opportunities: SAMPLE_COMMERCIAL.opportunities, expenses: SAMPLE_FINANCE.expenses, products: SAMPLE_MERCHANDISE.products, assets: SAMPLE_MEDIA.assets, campaigns: SAMPLE_MARKETING.campaigns, placements: SAMPLE_MARKETING.placements, releases: SAMPLE_PRESS.releases, coverage: SAMPLE_PRESS.coverage, pages: S.pages, users: SAMPLE_SETTINGS.users, documents: [], scopes: [COMPANY_SCOPE, ...scopesOf(SAMPLE_EPISODES)] };
  it("finds work and text inside pages, title matches first", () => {
    expect(searchRecords("full", records, "technical rider")[0]).toMatchObject({ title: expect.stringMatching(/technical rider/i), href: expect.stringContaining("/projects-tasks?record=") });
    expect(searchRecords("full", records, "spare batteries").map((r) => r.href)).toEqual(["/pages?page=p-handover"]);
    expect(searchRecords("full", records, "  ")).toEqual([]);
  });
  it("offers people only to those who may open Settings", () => {
    const { name } = SAMPLE_SETTINGS.users[0];
    expect(searchRecords("full", records, name).some((r) => r.note === "User account")).toBe(true);
    expect(searchRecords("creative", records, name).some((r) => r.note === "User account")).toBe(false);
  });
});
