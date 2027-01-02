import { describe, expect, it } from "vitest";
import { BUILT_SCREENS, directoryTiles, homeEpisodes, menuFor, searchItems, workspaceTiles } from "@/data/dashboard";
import { newEpisode, SAMPLE_EPISODES as E } from "@/data/setup";

const titles = (items: { title: string }[]) => items.map((i) => i.title);

describe("menu", () => {
  it("hides Setup and Settings from Creative", () => {
    expect(menuFor("full").map((i) => i.label)).toEqual(["Company Home", "Janus", "My Work", "Workspaces", "Website CMS", "Projects & Tasks", "Chat", "Setup", "Settings", "AI employees"]);
    expect(menuFor("creative").map((i) => i.label)).toEqual(["Company Home", "Janus", "My Work", "Workspaces", "Website CMS", "Projects & Tasks", "Chat", "AI employees"]);
  });
});

describe("tiles", () => {
  it("adds Last episode only when one episode is picked", () => {
    expect(titles(workspaceTiles(E, "all"))).not.toContain("Last episode");
    expect(titles(workspaceTiles(E, "global"))).not.toContain("Last episode");
    expect(workspaceTiles(E, "s2-demo")[0]).toMatchObject({ title: "Last episode", note: "Club Takeover" });
  });

  it("shows what was open last, and lets the picked episode win", () => {
    const last = { episodeId: "s2-e03", record: { title: "Opening guide", scopeName: "Lis Be Freaks", href: "/pages?page=p-guide" } };
    expect(workspaceTiles(E, "all", last).slice(0, 2)).toMatchObject([
      { title: "Last episode", note: "Lis Be Freaks", episodeId: "s2-e03" },
      { title: "Last working record", note: "Lis Be Freaks · Opening guide", href: "/pages?page=p-guide" },
    ]);
    expect(workspaceTiles(E, "s2-demo", last)[0].note).toBe("Club Takeover");
    expect(titles(workspaceTiles(E, "all", { episodeId: "gone", record: null }))).not.toContain("Last episode");
  });

  it("names the picked episode, or Lis Be Freaks by default", () => {
    expect(directoryTiles(E, "all")[3].note).toBe("Creative studio · Lis Be Freaks");
    expect(directoryTiles(E, "s2-demo")[3].note).toBe("Creative studio · Club Takeover");
  });

  it("only links to addresses that exist", () => {
    const links = [...menuFor("full"), ...workspaceTiles(E, "s2-e03"), ...directoryTiles(E, "all"), ...searchItems("full", E, "all", "")];
    for (const { href } of links) expect(BUILT_SCREENS).toContain(href.slice(1).split("?")[0]);
  });
});

describe("search", () => {
  it("ignores case and extra spaces", () => {
    expect(titles(searchItems("full", E, "all", "  MEDIA   lib "))).toEqual(["Media Library"]);
  });
  it("returns nothing when nothing matches", () => {
    expect(searchItems("full", E, "all", "zebra")).toEqual([]);
  });
  it("lists each place once, and finds every episode", () => {
    const added = { ...newEpisode("x"), status: "active" as const, name: "Second Freak" };
    const found = titles(searchItems("full", [...E, added], "s2-e03", ""));
    expect(new Set(found).size).toBe(found.length);
    expect(found).toContain("Second Freak");
  });
  it("does not offer Creative what its menu hides", () => {
    expect(titles(searchItems("full", E, "all", "settin"))).toEqual(["Settings"]);
    expect(searchItems("creative", E, "all", "settin")).toEqual([]);
  });
});

it("shows real episodes on the front page: dated in order, past ones left out", () => {
  const episode = (name: string, date: string | null) => ({ ...newEpisode(name), status: "active" as const, name, date });
  const home = homeEpisodes([...E, episode("Late", "2027-09-01"), episode("Early", "2027-05-01"), episode("Past", "2026-01-01"), newEpisode("draft")], "2026-12-23");
  expect(home.dated.map((e) => e.name)).toEqual(["Early", "Late"]);
  expect(home.undated.map((e) => e.name)).toEqual(["Lis Be Freaks"]);
});
