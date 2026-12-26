import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FigmaView } from "@/components/setup/documents-view";
import { Embed } from "@/components/shared/embed";
import { PagesScreen } from "@/components/shared/pages";
import { WorkspaceProvider } from "@/components/workspace";
import { embedOf, linkCaption } from "@/data/embed";
import { SAMPLE_MEDIA as M } from "@/data/media-sample";
import { isBehind, makeLink, readLink } from "@/data/page-share";
import { SAMPLE_SHARED as S, type Block, type Page, type Shared } from "@/data/shared";
import { FIGMA_TEMPLATES } from "@/data/setup";
import { resetSetup, updateSetup } from "@/data/setup-store";
import { resetShared } from "@/data/shared-store";

let search = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/pages", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));

const KEY = "aBcDeF1234567890";
const DESIGN = `https://www.figma.com/design/${KEY}/Poster-for-Lisbon?node-id=12-34&t=secretToken-1`;

describe("what can be shown", () => {
  it("turns a Figma address into its frame, and leaves the rest out", () => {
    const e = embedOf(DESIGN)!;
    expect(e).toMatchObject({ from: "Figma", kind: "Figma design", name: "Poster for Lisbon", ask: false, state: expect.stringMatching(/^Live/) });
    expect(e.src).toBe(`https://embed.figma.com/design/${KEY}?node-id=12-34&embed-host=fon-portal`);
    expect(embedOf(`https://www.figma.com/file/${KEY}/Old`)!.src).toContain(`/design/${KEY}?`);
    expect(["board", "proto", "slides", "deck"].map((k) => embedOf(`https://figma.com/${k}/${KEY}`)!.kind)).toEqual(["FigJam board", "Figma prototype", "Figma slides", "Figma slides"]);
  });
  it("promises a fixed version only where Figma does", () => {
    expect(embedOf(`https://www.figma.com/proto/${KEY}/A?version-id=77`)).toMatchObject({ state: "Fixed to version 77", src: expect.stringContaining("version-id=77") });
    expect(embedOf(`https://www.figma.com/design/${KEY}/A?version-id=77`)!.state).toMatch(/may show a newer state/);
  });
  it("shows files from Drive, and asks before a PDF from any site", () => {
    const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz";
    expect(embedOf(`https://drive.google.com/file/d/${id}/view?usp=sharing`)!.src).toBe(`https://drive.google.com/file/d/${id}/preview`);
    expect(embedOf(`https://docs.google.com/document/u/0/d/${id}/edit#x`)!.src).toBe(`https://docs.google.com/document/d/${id}/preview`);
    expect(embedOf("https://example.com/files/Stage-plan.PDF")).toMatchObject({ ask: true, name: "Stage plan" });
  });
  it("shows nothing else", () => {
    for (const no of ["", "http://www.figma.com/design/" + KEY, "https://www.figma.com/make/" + KEY, "https://www.figma.com/design/short", "https://www.figma.com/@someone", `https://evil-figma.com/design/${KEY}`, `https://figma.com.example.com/design/${KEY}`, "https://example.com/", "javascript:alert(1)"]) expect(embedOf(no), no).toBeNull();
  });
  it("says on paper which state it was", () => {
    expect(linkCaption(DESIGN, "")).toMatch(/^Poster for Lisbon\. Figma design, not printed here\. Live file.*\(https/);
    expect(linkCaption("https://example.com/", "Venue")).toBe("Venue (https://example.com/)");
  });
});

describe("shared outside", () => {
  const link: Block = { id: "l", type: "link", text: "Poster", url: DESIGN };
  const page: Page = { ...S.pages[0], blocks: [link] };
  const made = makeLink([], page, { audience: "Venue", channel: "", download: false, until: null }, "2026-12-26", { by: "creative-lead", at: "2026-12-26T10:00:00.000Z" });
  if (typeof made === "string") throw new Error(made);
  it("passes the link on, not the frame", () => {
    const seen = readLink(M, made[0], page, "2026-12-26");
    expect(seen.open && seen.parts[0]).toMatchObject({ link: DESIGN });
    expect(JSON.stringify(seen)).not.toContain("embed.figma.com");
  });
  it("does not call the copy old because staff made the preview larger", () => {
    expect(isBehind(made[0], { ...page, blocks: [{ ...link, preview: "large" }] })).toBe(false);
    expect(isBehind(made[0], { ...page, blocks: [{ ...link, text: "New poster" }] })).toBe(true);
  });
});

describe("the frame", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("always keeps the name and the way to open the file, and says when nothing arrives", () => {
    render(<Embed url={DESIGN} name="Poster" />);
    const frame = screen.getByTitle("Figma design: Poster");
    expect(frame.getAttribute("sandbox")).not.toContain("top-navigation");
    expect(screen.getByRole("link", { name: /Open in Figma/ }).getAttribute("href")).toBe(DESIGN);
    act(() => void vi.advanceTimersByTime(15_001));
    expect(screen.getByRole("status").textContent).toMatch(/has not arrived/);
    fireEvent.click(screen.getByRole("button", { name: /Load again/ }));
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.load(screen.getByTitle("Figma design: Poster"));
    act(() => void vi.advanceTimersByTime(20_000));
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText(/may not be shared with you/)).toBeTruthy();
  });
  it("waits until typing stops", () => {
    const view = render(<Embed url="https://" name="" />);
    view.rerender(<Embed url={DESIGN} name="" />);
    expect(document.querySelector("iframe")).toBeNull();
    act(() => void vi.advanceTimersByTime(601));
    expect(document.querySelector("iframe")).toBeTruthy();
  });
  it("loads a PDF only after a click, and nothing for a link alone", () => {
    const view = render(<Embed url="https://example.com/a.pdf" name="Plan" />);
    expect(document.querySelector("iframe")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Show the PDF here/ }));
    expect(screen.getByTitle("PDF: Plan")).toBeTruthy();
    view.unmount();
    render(<Embed url={DESIGN} name="" size="off" />);
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.getByText("Poster for Lisbon", { selector: "b" })).toBeTruthy();
  });
});

describe("in its places", () => {
  beforeEach(() => { resetShared(); resetSetup(); });
  afterEach(cleanup);
  const saved = () => (JSON.parse(localStorage.getItem("fon-shared-v1")!) as Shared).pages.find((p) => p.id === "p-start")!.blocks;

  it("goes into a page, keeps its size and its block, and prints a caption", async () => {
    search = "page=p-start";
    render(<WorkspaceProvider><PagesScreen /></WorkspaceProvider>);
    await userEvent.click(screen.getByRole("button", { name: "Add a line" }));
    await userEvent.type(screen.getAllByLabelText("Text").at(-1)!, "/figma{Enter}");
    const id = saved()[1].id;
    expect(screen.queryByLabelText("Preview")).toBeNull();
    fireEvent.change(screen.getByLabelText("Address"), { target: { value: DESIGN } });
    expect(await screen.findByTitle("Figma design: Poster for Lisbon", undefined, { timeout: 3000 })).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText("Preview"), "Large");
    expect(saved()[1]).toMatchObject({ id, type: "link", url: DESIGN, preview: "large" });
    expect(document.querySelector(".embed-frame.large")).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText("Preview"), "Link only");
    expect(document.querySelector("iframe")).toBeNull();
    expect(document.querySelector(".print-copy")!.textContent).toMatch(/Poster for Lisbon\. Figma design, not printed here/);
  });
  it("sits on the card of a Figma template", () => {
    updateSetup({ figma: { [FIGMA_TEMPLATES[0].id]: DESIGN } });
    render(<WorkspaceProvider><FigmaView /></WorkspaceProvider>);
    const card = screen.getByText(FIGMA_TEMPLATES[0].name).closest("li")!;
    expect(within(card).getByTitle("Figma design: Poster for Lisbon")).toBeTruthy();
    expect(within(card).getByRole("link", { name: /Open in Figma/ })).toBeTruthy();
    expect(document.querySelectorAll("iframe")).toHaveLength(1);
  });
});
