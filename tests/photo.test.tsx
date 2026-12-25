import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DirectoryScreen } from "@/components/people/directory";
import { ProfileScreen } from "@/components/people/profile";
import { TopBar } from "@/components/top-bar";
import { Person as Chip } from "@/components/work/fields";
import { WorkspaceProvider } from "@/components/workspace";
import { SAMPLE_PEOPLE as P, type People } from "@/data/people";
import { changePeople, resetPeople } from "@/data/people-store";
import { fileProblem, maxZoom, move, removePhoto, setPhoto, squareOf, START, tooSmall, zoomTo } from "@/data/photo";
import { resetSettings } from "@/data/settings-store";

const JPEG = "data:image/jpeg;base64,AAAA";
const wide = { w: 800, h: 400 };

describe("photo rules", () => {
  it("accepts only pictures of a sensible size", () => {
    expect(fileProblem({ type: "application/pdf", size: 10 })).toMatch(/JPEG, PNG or WebP/);
    expect(fileProblem({ type: "image/gif", size: 10 })).toMatch(/JPEG, PNG or WebP/);
    expect(fileProblem({ type: "image/png", size: 21 * 1024 * 1024 })).toMatch(/larger than 20 MB/);
    expect(fileProblem({ type: "image/webp", size: 5000 })).toBe("");
    expect(tooSmall({ w: 500, h: 100 })).toMatch(/at least 128 pixels/);
    expect(tooSmall({ w: 128, h: 128 })).toBe("");
  });
  it("starts with the largest square in the middle", () => {
    expect(squareOf(wide, START)).toEqual({ side: 400, x: 200, y: 0 });
    expect(squareOf({ w: 300, h: 900 }, START)).toEqual({ side: 300, x: 0, y: 300 });
  });
  it("never lets the square leave the picture", () => {
    const far = move(wide, START, 5, 5);
    expect(squareOf(wide, far)).toEqual({ side: 400, x: 0, y: 0 });
    // The next move starts from what is on screen, not from where the finger went.
    expect(squareOf(wide, move(wide, far, -0.25, 0)).x).toBe(100);
    expect(squareOf(wide, move(wide, START, -9, 0)).x).toBe(400);
  });
  it("zooms around the middle and stops before the square gets blurry", () => {
    expect(squareOf(wide, zoomTo(wide, START, 2))).toEqual({ side: 200, x: 300, y: 100 });
    expect(maxZoom(wide)).toBe(400 / 128);
    expect(maxZoom({ w: 4000, h: 3000 })).toBe(4);
    expect(maxZoom({ w: 128, h: 128 })).toBe(1);
    expect(zoomTo(wide, START, 99).zoom).toBe(400 / 128);
    expect(zoomTo(wide, START, 0.2).zoom).toBe(1);
  });
  it("keeps only a small JPEG, for one person", () => {
    expect(setPhoto(P, "creative-lead", "data:image/svg+xml;base64,AAAA")).toMatch(/could not be saved/);
    expect(setPhoto(P, "creative-lead", JPEG + "A".repeat(200_000))).toMatch(/could not be saved/);
    const next = setPhoto(P, "creative-lead", JPEG) as People;
    expect(next.filter((p) => p.photo).map((p) => p.id)).toEqual(["creative-lead"]);
    expect("photo" in (removePhoto(next, "creative-lead") as People).find((p) => p.id === "creative-lead")!).toBe(false);
    expect(removePhoto(P, "creative-lead")).toMatch(/no photo/);
  });
});

let search = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/profile", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
const drawn: number[][] = [];
beforeEach(() => {
  search = ""; drawn.length = 0;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  URL.createObjectURL = vi.fn(() => "blob:picture");
  URL.revokeObjectURL = vi.fn();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ fillRect: vi.fn(), drawImage: (_i: unknown, ...n: number[]) => drawn.push(n) })) as never;
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => JPEG);
  localStorage.clear(); resetPeople(); resetSettings();
});
afterEach(cleanup);
const show = (el: React.ReactNode) => render(<WorkspaceProvider><TopBar />{el}</WorkspaceProvider>);
const saved = () => (JSON.parse(localStorage.getItem("fon-people-v1")!) as People).find((p) => p.id === "creative-lead")!;
const modal = () => within(document.querySelector<HTMLElement>("dialog.modal")!);
const file = (type = "image/jpeg") => new File(["x"], "me.jpg", { type });
const choose = (f: File) => fireEvent.change(screen.getByLabelText("Photo file"), { target: { files: [f] } });
function load(w: number, h: number) {
  const img = document.querySelector<HTMLImageElement>(".crop-frame img")!;
  Object.defineProperty(img, "naturalWidth", { value: w });
  Object.defineProperty(img, "naturalHeight", { value: h });
  fireEvent.load(img);
}

it("refuses a file that is no picture, and one that is too small", () => {
  show(<ProfileScreen />);
  choose(file("application/pdf"));
  expect(screen.getByRole("alert").textContent).toMatch(/JPEG, PNG or WebP/);
  expect(document.querySelector("dialog.modal")).toBeNull();
  choose(file());
  load(90, 400);
  expect(screen.getByRole("alert").textContent).toMatch(/too small/);
  expect(document.querySelector("dialog.modal")).toBeNull();
  choose(file());
  fireEvent.error(document.querySelector(".crop-frame img")!);
  expect(screen.getByRole("alert").textContent).toMatch(/could not be read/);
});

it("cuts the chosen square, keeps unsaved details, and removes the photo again", () => {
  show(<ProfileScreen />);
  fireEvent.change(screen.getByLabelText("Away"), { target: { value: "2 to 6 January" } });
  choose(file());
  expect((modal().getByRole("button", { name: "Save photo" }) as HTMLButtonElement).disabled).toBe(true);
  load(800, 400);
  fireEvent.change(modal().getByLabelText("Zoom"), { target: { value: "2" } });
  const frame = modal().getByRole("group", { name: /^Picture/ });
  for (let i = 0; i < 40; i++) fireEvent.keyDown(frame, { key: "ArrowRight" });
  fireEvent.click(modal().getByRole("button", { name: "Save photo" }));
  // Zoom 2 on 800 by 400 keeps 200 pixels, pushed to the left edge, drawn at 256.
  expect(drawn).toEqual([[0, 100, 200, 200, 0, 0, 256, 256]]);
  expect(saved().photo).toBe(JPEG);
  expect(document.querySelector("dialog.modal")).toBeNull();
  expect((screen.getByLabelText("Away") as HTMLInputElement).value).toBe("2 to 6 January");
  expect(document.querySelectorAll(".team-card .avatar img, .photo-field .avatar img")).toHaveLength(2);
  expect(screen.getByRole("button", { name: "Change photo" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
  expect(saved().photo).toBeUndefined();
  expect(document.querySelector(".avatar img")).toBeNull();
  expect((screen.getByLabelText("Away") as HTMLInputElement).value).toBe("2 to 6 January");
});

it("shows the photo in the chart and next to a name elsewhere", () => {
  changePeople((all) => setPhoto(all, "creative-lead", JPEG));
  show(<><DirectoryScreen /><Chip id="creative-lead" /><Chip id={null} /></>);
  expect(document.querySelectorAll(".node .avatar img")).toHaveLength(1);
  const chips = [...document.querySelectorAll(".person .avatar")];
  expect([chips[0].querySelector("img")?.getAttribute("src"), chips[1].textContent]).toEqual([JPEG, "–"]);
});
