import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
// Loaded ahead, so the first click does not wait for the file.
import "@/components/assistant/panel";
import { DnaScreen } from "@/components/creative/dna";
import { Frame } from "@/components/frame";
import { KnowledgeView } from "@/components/settings/knowledge-view";
import { WorkspaceProvider } from "@/components/workspace";
import type { Assistant } from "@/data/assistant";
import { resetAssistant } from "@/data/assistant-store";
import type { Creative } from "@/data/creative";
import { resetCreative } from "@/data/creative-store";
import { resetSettings, saveRecord, updateSettings } from "@/data/settings-store";
import { SAMPLE_SETTINGS } from "@/data/settings";
import type { WorkItem } from "@/data/work";
import { resetWork } from "@/data/work-store";

let search = "";
let path = "/bookings";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  search = ""; path = "/bookings";
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  localStorage.clear();
  resetAssistant(); resetWork(); resetSettings(); resetCreative();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const show = (element: React.ReactNode, query = "", at = "/bookings") => { cleanup(); search = query; path = at; return render(<WorkspaceProvider><Frame>{element}</Frame></WorkspaceProvider>); };
const saved = <T,>(key: string) => JSON.parse(localStorage.getItem(`fon-${key}-v1`)!) as T;
const panel = async () => within(await screen.findByRole("complementary", { name: "Assistant" }));
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
// The panel loads later and takes the focus once it is connected to the saved state.
const open = async () => { await click("Assistant"); const p = await panel(); await waitFor(() => expect(document.activeElement).toBe(p.getByLabelText("Ask about this workspace…"))); return p; };
const say = async (text: string) => { const box = screen.getByLabelText("Ask about this workspace…"); fireEvent.change(box, { target: { value: text } }); fireEvent.keyDown(box, { key: "Enter" }); return panel(); };

it("renders on the server, and stays away from people outside", async () => {
  expect(renderToString(<WorkspaceProvider><Frame><p>Page</p></Frame></WorkspaceProvider>)).toContain("Assistant");
  path = "/episode-dna";
  expect(renderToString(<WorkspaceProvider><DnaScreen /></WorkspaceProvider>)).toContain("Episode outputs");
  show(<p>Page</p>);
  fireEvent.change(screen.getByLabelText("Preview as role"), { target: { value: "vendor" } });
  expect(screen.queryByRole("button", { name: "Assistant" })).toBeNull();
});

it("explains what blocks the open offer, and closes with Escape", async () => {
  show(<p>Page</p>, "booking=b3");
  const p = await open();
  expect(p.getByText("Ask about Dasha Lune")).toBeTruthy();
  await say("What is blocking the artist offer?");
  expect(p.getByRole("link", { name: "Prepare the offer first" }).getAttribute("href")).toBe("/bookings?booking=b3&tab=offer");
  expect(p.getByText(/Dasha Lune, offer · Artist liaison/)).toBeTruthy();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("complementary", { name: "Assistant" })).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Assistant" }));
});

it("adds a task only after it is confirmed, and once", async () => {
  show(<p>Page</p>);
  fireEvent.change(screen.getByLabelText("Episode"), { target: { value: "s2-e03" } });
  const p = await open();
  const tasks = () => (JSON.parse(localStorage.getItem("fon-work-v1") ?? "[]") as WorkItem[]).filter((x) => /venue about/.test(x.title));
  await say("Create a task to call the venue about parking by 12 January");
  expect(p.getByText("Waiting for you")).toBeTruthy();
  expect(tasks()).toEqual([]);
  fireEvent.change(p.getByLabelText("Title"), { target: { value: "Call the venue about bikes" } });
  await userEvent.click(p.getByRole("button", { name: "Add the task" }));
  expect(tasks()).toMatchObject([{ title: "Call the venue about bikes", due: "2027-01-12", scope: "s2-e03" }]);
  expect(p.getByText("Applied")).toBeTruthy();
  await say("Create a task to call the venue about bikes");
  await userEvent.click(p.getByRole("button", { name: "Add the task" }));
  expect(p.getByRole("alert").textContent).toMatch(/^Nothing was changed. There is already an open task/);
  expect(tasks().length).toBe(1);
  await userEvent.click(p.getByRole("button", { name: "Do not use it" }));
  expect(p.getByText("Not used. Nothing was changed.")).toBeTruthy();
});

it("keeps what is typed, and does not mix episodes", async () => {
  show(<p>Page</p>);
  let p = await open();
  await say("What is waiting?");
  fireEvent.change(p.getByLabelText("Ask about this workspace…"), { target: { value: "half a question" } });
  fireEvent.change(p.getByLabelText("Model"), { target: { value: "detailed" } });
  expect(p.getByText("What is waiting?")).toBeTruthy();
  show(<p>Page</p>, "", "/finance");
  p = await open();
  expect((p.getByLabelText("Ask about this workspace…") as HTMLTextAreaElement).value).toBe("half a question");
  fireEvent.change(screen.getByLabelText("Episode"), { target: { value: "s2-e03" } });
  expect(p.queryByText("What is waiting?")).toBeNull();
});

it("hides an old answer when its source is withdrawn", async () => {
  show(<p>Page</p>);
  const p = await open();
  await say("What is our tone of voice?");
  expect(p.getByText(/short, warm sentences/)).toBeTruthy();
  const { act } = await import("@testing-library/react");
  act(() => saveRecord("knowledge", { ...SAMPLE_SETTINGS.knowledge[0], rights: "hold" }));
  expect(p.queryByText(/short, warm sentences/)).toBeNull();
  expect(p.getByText(/can no longer open/)).toBeTruthy();
});

it("puts dictated words in the box, and keeps typing when the microphone is refused", async () => {
  type L = { onresult: (e: unknown) => void; onerror: (e: unknown) => void; onend: () => void };
  let last: L;
  vi.stubGlobal("webkitSpeechRecognition", class { start() { last = this as unknown as L; } stop() {} abort() {} });
  show(<p>Page</p>);
  const p = await open();
  const { act } = await import("@testing-library/react");
  await userEvent.click(p.getByRole("button", { name: "Dictate" }));
  act(() => { last.onresult({ results: [[{ transcript: "what is waiting" }]] }); last.onend(); });
  expect((p.getByLabelText("Ask about this workspace…") as HTMLTextAreaElement).value).toBe("what is waiting");
  expect(localStorage.getItem("fon-assistant-v1")).not.toContain('"reply"');
  await userEvent.click(p.getByRole("button", { name: "Dictate" }));
  act(() => { last.onerror({ error: "not-allowed" }); last.onend(); });
  expect(p.getByText(/not allowed. You can keep typing/)).toBeTruthy();
});

it("talks in the studio, and saves a draft as an idea nobody has chosen", async () => {
  show(<DnaScreen />, "episode=s2-e03", "/episode-dna");
  const talk = within(screen.getByRole("region", { name: "Conversation" }));
  const box = () => talk.getByRole("textbox", { name: /^About/ });
  const before = saved<Creative | null>("creative")?.decisions.length;
  fireEvent.change(box(), { target: { value: "The hall has a green door." } });
  await userEvent.click(talk.getByRole("button", { name: "Send" }));
  expect(saved<Creative>("creative").remarks.at(-1)!.text).toBe("The hall has a green door.");
  expect((box() as HTMLTextAreaElement).value).toBe("");
  fireEvent.change(talk.getByLabelText("Tool"), { target: { value: "image" } });
  fireEvent.change(box(), { target: { value: "A lantern on a boat" } });
  await userEvent.click(talk.getByRole("button", { name: "Send" }));
  expect(talk.getByText(/No picture was made/)).toBeTruthy();
  await userEvent.click(talk.getByRole("button", { name: "Save as an idea" }));
  expect(saved<Creative>("creative").ideas.at(-1)).toMatchObject({ title: "A lantern on a boat", scope: "s2-e03" });
  expect(saved<Creative>("creative").decisions.length).toBe(before ?? 3);
  expect(saved<Assistant>("assistant").threads["full|dna:s2-e03"].length).toBe(1);
  fireEvent.change(talk.getByLabelText("How many: Artist card"), { target: { value: "6" } });
  expect(saved<Creative>("creative").outputs[1].quantity).toBe(6);
  await click(/^Illustrated look/);
  await click("Compare side by side");
  expect(document.querySelectorAll(".rows.compare > li").length).toBe(2);
});

it("shows earlier versions and records that disagree", async () => {
  const [tone] = SAMPLE_SETTINGS.knowledge;
  updateSettings({ knowledge: [{ ...tone, text: "Write short.", version: 2 }, { ...tone, id: "k2", owner: "People lead", released: { ...tone.released!, text: "Write long." } }] });
  show(<KnowledgeView />, "", "/settings");
  expect(screen.getByText(/from People lead says something else/)).toBeTruthy();
  await userEvent.click(screen.getAllByRole("button", { name: "Release Tone of voice" })[0]);
  expect(screen.getByText(/^Version 1: Write short, warm/)).toBeTruthy();
});
