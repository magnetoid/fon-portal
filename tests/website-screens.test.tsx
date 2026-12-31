import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Frame } from "@/components/frame";
import { SiteShell } from "@/components/website/site-shell";
import { Backdrop } from "@/components/website/parts";
import { WebsiteCms } from "@/components/website/cms";
import { About, Blog, EventPage, Events, Home, PostPage, Relive, SeasonPage } from "@/components/website/pages";
import { WorkspaceProvider } from "@/components/workspace";
import { resetMarketing } from "@/data/marketing-store";
import { addAsset, block, emptyFile, emptyUse, review } from "@/data/media";
import { changeMedia, resetMedia } from "@/data/media-store";
import type { Service } from "@/data/service";
import type { Website } from "@/data/website";
import { resetWebsite } from "@/data/website-store";

let search = "";
let path = "/website";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
/** As app/website/layout.tsx: only the website has this frame. */
const Shell = ({ children }: { children: React.ReactNode }) => (path.startsWith("/website") && path !== "/website-cms" ? <SiteShell>{children}</SiteShell> : children);
beforeEach(() => {
  search = ""; path = "/website";
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  HTMLMediaElement.prototype.pause = vi.fn();
  localStorage.clear();
  resetWebsite(); resetMarketing(); resetMedia();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const show = (element: React.ReactNode, at = "/website") => { cleanup(); path = at; return render(<WorkspaceProvider><Frame><Shell>{element}</Shell></Frame></WorkspaceProvider>); };
const saved = <T,>(key: string) => JSON.parse(localStorage.getItem(`fon-${key}-v1`)!) as T;
const region = (name: string | RegExp) => within(screen.getByRole("region", { name }));
const dialog = () => within([...document.querySelectorAll<HTMLElement>("dialog.modal")].at(-1)!);
const type = (label: string | RegExp, value: string) => fireEvent.change(dialog().getByLabelText(label), { target: { value } });

it("renders every page on the server", () => {
  for (const [element, text] of [[<Home key="1" />, "Come as you are."], [<Events key="2" />, "Coming up"], [<EventPage key="3" slug="harbour-night" />, "Harbour Night"], [<Relive key="4" />, "Playlist"], [<About key="5" />, "A place to be yourself."], [<Blog key="6" />, "own colour"], [<PostPage key="7" slug="why-every-stage-has-its-own-colour" />, "midnight"], [<SeasonPage key="8" slug="season-1" />, "Paper Moon"]] as const) expect(renderToString(<WorkspaceProvider><Frame><Shell>{element}</Shell></Frame></WorkspaceProvider>)).toContain(text);
  path = "/website-cms";
  expect(renderToString(<WorkspaceProvider><Frame><WebsiteCms /></Frame></WorkspaceProvider>)).toContain("Website CMS");
});

it("gives visitors a frame without anything of the portal", () => {
  show(<Home />);
  expect(screen.queryByText("My Work")).toBeNull();
  expect(screen.queryByLabelText("Preview as role")).toBeNull();
  expect(within(screen.getByRole("navigation", { name: "Main" })).getAllByRole("link").map((x) => x.textContent)).toEqual(["Home", "Events", "Relive", "About us", "Blog"]);
  expect(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Home" }).getAttribute("aria-current")).toBe("page");
  show(<WebsiteCms />, "/website-cms");
  expect(screen.getByLabelText("Preview as role")).toBeTruthy();
});

it("counts down to a dated event and sells its own tickets", () => {
  show(<EventPage slug="harbour-night" />, "/website/events/harbour-night");
  expect(screen.getByRole("group", { name: "Time until the doors open" }).textContent).toContain("106");
  expect(screen.getByRole("link", { name: /Buy tickets/ }).getAttribute("href")).toBe("https://example.com/harbour-night");
  expect(region("Timetable").getByText("19:30 to 20:30")).toBeTruthy();
  show(<EventPage slug="lis-be-freaks" />, "/website/events/lis-be-freaks");
  expect(screen.queryByRole("group", { name: "Time until the doors open" })).toBeNull();
  expect(screen.queryByRole("link", { name: /Buy tickets/ })).toBeNull();
  expect(within(screen.getByRole("main")).getByRole("link", { name: "Explore events" })).toBeTruthy();
});

it("shows no draft and no unknown page to a visitor", () => {
  for (const slug of ["rooftop-evening", "nothing"]) { show(<EventPage slug={slug} />); expect(screen.getByRole("heading", { name: "Page not found" })).toBeTruthy(); }
  show(<Events />);
  expect(screen.queryByText("Rooftop Evening")).toBeNull();
});

it("shows a drawing instead of a picture that was withdrawn", () => {
  show(<EventPage slug="paper-moon" />);
  expect(document.querySelector(".site-backdrop img")).toBeTruthy();
  cleanup();
  changeMedia((m, act) => block(m, "a4", "withdrawn", "The photographer asked", act));
  show(<EventPage slug="paper-moon" />);
  expect(document.querySelector(".site-backdrop img")).toBeNull();
  expect(document.querySelector(".site-backdrop svg")).toBeTruthy();
});

it("plays a film over the picture, keeps still for people who want that, and drops a film that does not load", async () => {
  changeMedia((m, act) => addAsset(m, { name: "Loop", kind: "video", folderId: "f1", scope: "company", ownerId: "creative-lead", credit: "FoN", description: "", tags: [] }, { ...emptyFile(), link: "https://example.com/loop.mp4", use: { ...emptyUse(), channels: ["Website"] } }, act));
  const id = saved<{ assets: { id: string }[] }>("media").assets.at(-1)!.id;
  expect(changeMedia((m, act) => review(m, id, 1, "approved", "", act))).toBe("");
  const film = <Backdrop picture={{ assetId: "a1", pin: 1 }} film={{ assetId: id, pin: 1 }} />;
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  render(film);
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Play film" }));
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
  fireEvent.error(document.querySelector("video")!);
  expect(document.querySelector("video")).toBeNull();
  expect(screen.queryByRole("button", { name: /film/ })).toBeNull();
  expect(document.querySelector("img")).toBeTruthy();
});

it("finds a recording by artist or event", async () => {
  show(<Relive />);
  await userEvent.type(screen.getByLabelText("Find an artist or event"), "salt");
  expect(region("Playlist").getAllByRole("button").map((b) => b.textContent)).toEqual(["Dune Radio"]);
  expect(screen.getByRole("link", { name: /Watch the recording/ }).getAttribute("href")).toBe("https://example.com/watch/salt-dune");
});

it("asks which event a question on a shared page is about, and gives each event its own thread", async () => {
  show(<Home />);
  await userEvent.click(screen.getByRole("button", { name: "Ask us" }));
  const chat = () => region("Ask us");
  await userEvent.type(chat().getByLabelText("Your question"), "When do the doors open?{Enter}");
  expect(chat().getByRole("alert").textContent).toContain("Choose the event first");
  await userEvent.selectOptions(chat().getByLabelText("What is it about?"), "Harbour Night");
  await userEvent.click(chat().getByRole("button", { name: "Send" }));
  expect(chat().getByText(/Doors open at 18:00/)).toBeTruthy();
  await userEvent.selectOptions(chat().getByLabelText("What is it about?"), "Lis Be Freaks");
  expect(chat().queryByText(/Doors open at 18:00/)).toBeNull();
  await userEvent.click(chat().getByRole("button", { name: "Tickets" }));
  expect(chat().getByText(/no tickets for Lis Be Freaks/)).toBeTruthy();
  const talks = saved<Service>("service").conversations.slice(-2);
  expect(talks.map((c) => [c.scope, c.page])).toEqual([["company", "Harbour Night, version 2"], ["s2-e03", "Lis Be Freaks, version 1"]]);
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("region", { name: "Ask us" })).toBeNull();
});

it("edits a draft, publishes it with a note, and puts the old version back", async () => {
  show(<WebsiteCms />, "/website-cms");
  await userEvent.click(screen.getByRole("button", { name: /^Edit ?Harbour/ }));
  type("Venue", "Boat House");
  await userEvent.click(dialog().getByRole("button", { name: "Save the draft" }));
  expect(region("Harbour Night").getByText("Not public yet: Venue.")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: /^Publish ?Harbour/ }));
  await userEvent.click(dialog().getByRole("button", { name: "Publish" }));
  expect(dialog().getByRole("alert").textContent).toBe("Write what changed.");
  type("What changed", "New hall");
  await userEvent.click(dialog().getByRole("button", { name: "Publish" }));
  expect(region("Harbour Night").getByText("Public, version 3")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: /^History ?of Harbour/ }));
  await userEvent.click(dialog().getByRole("button", { name: "Put back version 2" }));
  const d = saved<Website>("website").events.find((x) => x.draft.name === "Harbour Night")!;
  expect(d.live).toBe(4);
  expect(d.releases.at(-1)!.content.venue).toBe("Old Harbour Hall");
});

it("sets up a page for an event of the portal, and previews it without publishing", async () => {
  show(<WebsiteCms />, "/website-cms");
  await userEvent.click(screen.getByRole("button", { name: /^Set up the page ?of Club/ }));
  expect((dialog().getByLabelText(/Address/) as HTMLInputElement).value).toBe("club-takeover");
  await userEvent.click(dialog().getByRole("button", { name: "Save the draft" }));
  const card = region("Club Takeover");
  expect(card.getByText("Draft, not public")).toBeTruthy();
  expect(card.getByText("Before publishing: Write a short summary.")).toBeTruthy();
  await userEvent.click(card.getByRole("button", { name: "Preview the draft" }));
  expect(within(screen.getByRole("group", { name: "Preview of Club Takeover" })).getByRole("heading", { name: "Club Takeover" })).toBeTruthy();
  expect(card.queryByRole("link", { name: "Open the public page" })).toBeNull();
});

it("shows the other views, and only reading to a role without the rights", async () => {
  search = "view=pages";
  show(<WebsiteCms />, "/website-cms");
  await userEvent.click(screen.getByRole("button", { name: /^Edit ?Home/ }));
  type("Title", "Hello.");
  await userEvent.click(dialog().getByRole("button", { name: "Save the draft" }));
  expect(region("Home").getByText("Not public yet: Title.")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Archive" }));
  await userEvent.click(screen.getByRole("button", { name: /^It is right ?, Pavel/ }));
  expect(saved<Website>("website").recordings.every((r) => r.verified)).toBe(true);
  await userEvent.click(screen.getByRole("button", { name: "Blog" }));
  expect(screen.getByRole("region", { name: /Why every stage/ })).toBeTruthy();
  await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "Creative");
  expect(screen.queryByRole("button", { name: /^(Edit|Publish)/ })).toBeNull();
});
