import { describe, expect, it } from "vitest";
import { BUILT_SCREENS, directoryTiles, EPISODES_IN_DEVELOPMENT, menuFor, searchItems, UNBUILT_SCREENS, workspaceTiles } from "@/data/dashboard";

const titles = (items: { title: string }[]) => items.map((i) => i.title);

describe("menu", () => {
  it("hides Setup and Settings from Creative", () => {
    expect(menuFor("full").map((i) => i.label)).toEqual(["Company Home", "My Work", "Workspaces", "Projects & Tasks", "Chat", "Setup", "Settings", "AI employees"]);
    expect(menuFor("creative").map((i) => i.label)).toEqual(["Company Home", "My Work", "Workspaces", "Projects & Tasks", "Chat", "AI employees"]);
  });
});

describe("tiles", () => {
  it("adds Last episode only when one episode is picked", () => {
    expect(titles(workspaceTiles("all"))).not.toContain("Last episode");
    expect(titles(workspaceTiles("global"))).not.toContain("Last episode");
    expect(workspaceTiles("s2-demo")[0]).toMatchObject({ title: "Last episode", note: "Club Takeover" });
  });

  it("names the picked episode, or Lis Be Freaks by default", () => {
    expect(directoryTiles("all")[3].note).toBe("Creative studio · Lis Be Freaks");
    expect(directoryTiles("s2-demo")[3].note).toBe("Creative studio · Club Takeover");
  });

  it("only links to addresses that exist", () => {
    const links = [...menuFor("full"), ...workspaceTiles("s2-e03"), ...directoryTiles("all"), ...EPISODES_IN_DEVELOPMENT, ...searchItems("full", "all", "")];
    for (const { href } of links) expect([...BUILT_SCREENS, ...Object.keys(UNBUILT_SCREENS)]).toContain(href.slice(1));
  });
});

describe("search", () => {
  it("ignores case and extra spaces", () => {
    expect(titles(searchItems("full", "all", "  MEDIA   lib "))).toEqual(["Media Library"]);
  });
  it("returns nothing when nothing matches", () => {
    expect(searchItems("full", "all", "zebra")).toEqual([]);
  });
  it("lists each address once", () => {
    const hrefs = searchItems("full", "s2-e03", "").map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
  it("does not offer Creative what its menu hides", () => {
    expect(titles(searchItems("full", "all", "sett"))).toEqual(["Settings"]);
    expect(searchItems("creative", "all", "sett")).toEqual([]);
  });
});
