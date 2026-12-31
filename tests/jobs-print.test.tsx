import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OutsidePreview } from "@/components/cases/outside-preview";
import { Frame } from "@/components/frame";
import { SiteShell } from "@/components/website/site-shell";
import { PrintButton } from "@/components/print-button";
import { About } from "@/components/website/pages";
import { JobPage, Jobs } from "@/components/website/jobs";
import { WorkspaceProvider } from "@/components/workspace";
import { flagBlock, nextSteps, outsideView, PARTY, SAMPLE_CASES, submit, type Case } from "@/data/cases";
import { getCases, resetCases, useCases } from "@/data/cases-store";
import { applyInPublic, openJobs, SAMPLE_HIRING, type Hiring } from "@/data/hiring";
import { changeHiring, clearJobDraft, resetPeople } from "@/data/people-store";

let path = "/website/jobs";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
/** As app/website/layout.tsx: only the website has this frame. */
const Shell = ({ children }: { children: React.ReactNode }) => (path.startsWith("/website") && path !== "/website-cms" ? <SiteShell>{children}</SiteShell> : children);
beforeEach(() => {
  path = "/website/jobs";
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00Z") });
  localStorage.clear();
  resetPeople(); resetCases(); clearJobDraft("v1"); clearJobDraft("v2");
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const show = (element: React.ReactNode) => { cleanup(); return render(<WorkspaceProvider><Frame><Shell>{element}</Shell></Frame></WorkspaceProvider>); };
const saved = <T,>(key: string) => JSON.parse(localStorage.getItem(`fon-${key}-v1`)!) as T;
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const send = () => userEvent.click(screen.getByRole("button", { name: "Send application" }));

describe("jobs on the website", () => {
  it("lists open roles only, the first to close on top", () => {
    show(<Jobs />);
    expect(screen.getAllByRole("heading", { level: 3 }).map((x) => x.textContent)).toEqual(["Illustrator", "Stage hand"]);
    expect(openJobs(SAMPLE_HIRING, "2027-01-11").map((v) => v.id)).toEqual(["v2"]);
    expect(openJobs(SAMPLE_HIRING, "2027-02-02")).toEqual([]);
  });
  it("can be reached from the footer and the About page, and renders on the server", () => {
    show(<About />);
    expect(screen.getAllByRole("link", { name: /^(Jobs|Work with us)$/ })).toHaveLength(2);
    expect(renderToString(<WorkspaceProvider><Frame><Shell><JobPage code="j-002" /></Shell></Frame></WorkspaceProvider>)).toContain("Stage hand");
  });
  it("says the same for a draft, a closed role and one that does not exist", () => {
    const texts = ["j-003", "j-999"].map((code) => { show(<JobPage code={code} />); expect(screen.queryByLabelText("Your name")).toBeNull(); return document.querySelector("main")!.textContent; });
    changeHiring((h) => ({ ...h, vacancies: h.vacancies.map((v) => (v.id === "v2" ? { ...v, state: "closed" as const } : v)) }));
    show(<JobPage code="j-002" />);
    expect(new Set([...texts, document.querySelector("main")!.textContent]).size).toBe(1);
  });
  it("never shows who decides or who applied", () => {
    show(<JobPage code="j-001" />);
    const text = document.querySelector("main")!.textContent!;
    for (const secret of ["Mira Sol", "Tomas Reed", "creative-lead", "A-001"]) expect(text).not.toContain(secret);
    expect(text).toContain("crew@example.com");
  });
  it("keeps what was typed, sends it once and gives a number", async () => {
    show(<JobPage code="j-001" />);
    fill("Your name", "Nina Park"); fill("Email", "nina@example.com"); fill("When can you work?", "All of January");
    show(<JobPage code="j-001" />);
    expect((screen.getByLabelText("Your name") as HTMLInputElement).value).toBe("Nina Park");
    await send();
    expect(screen.getByRole("alert").textContent).toBe("Answer every question.");
    fill("Which tools do you use?", "Ink");
    await send();
    const a = saved<Hiring>("hiring").applications.at(-1)!;
    expect(a).toMatchObject({ vacancyId: "v1", stage: "received", answers: ["Ink"] });
    expect(screen.getByRole("region", { name: "Application sent" }).textContent).toContain(a.code);
    expect(saved<object>("job-drafts")).toEqual({});
  });
  it("does not tell a visitor whose application is already there", () => {
    const again = applyInPublic(SAMPLE_HIRING, { vacancyId: "v1", name: "Someone", email: " MIRA.SOL@example.com", phone: "", availability: "x", experience: "", portfolio: "", answers: ["x"] }, "2026-12-25", { by: PARTY, at: "2026-12-25T12:00:00.000Z" });
    expect(again).toBe("We already have an application for this role from this email address.");
  });
});

describe("something stops the other side", () => {
  const act = { by: PARTY, at: "2026-12-25T12:00:00.000Z" };
  const c = SAMPLE_CASES.find((x) => x.id === "c6")!;
  const plan = c.items[2];
  const ok = (r: Case | string) => { if (typeof r === "string") throw new Error(r); return r; };
  it("becomes a step of the FoN person until it is solved or sent", () => {
    const stuck = ok(flagBlock(c, plan.id, "The city closed the river gate.", act));
    expect(nextSteps(stuck).filter((s) => s.itemId === plan.id)).toEqual([expect.objectContaining({ side: "fon", personId: plan.ownerId, text: "Help with: Venue and access plan" })]);
    expect(outsideView(stuck).items.find((i) => i.id === plan.id)!.stuck).toBe("The city closed the river gate.");
    for (const next of [ok(flagBlock(stuck, plan.id, "", act)), ok(submit(stuck, plan.id, 2, { text: "New gate", link: "" }, act))]) expect(nextSteps(next).some((s) => s.text.startsWith("Help with"))).toBe(false);
  });
  it("is refused for work that is done, under review or not theirs", () => {
    for (const item of [c.items[0], c.items[1], c.items[3]]) expect(flagBlock(c, item.id, "No", act)).toBe("Nothing is waiting for this item.");
    expect(flagBlock(c, plan.id, "", act)).toBe("There is no problem to solve.");
  });
  it("is reported and withdrawn on their page", async () => {
    const Page = () => <OutsidePreview c={useCases("super-admin").find((x) => x.id === "c6")!} />;
    show(<Page />);
    fireEvent.change(screen.getByLabelText("What stops you: Venue and access plan"), { target: { value: "No survey yet" } });
    const form = screen.getByLabelText("What stops you: Venue and access plan").closest("form")!;
    fireEvent.submit(form);
    expect(getCases().find((x) => x.id === "c6")!.items[2].stuck?.text).toBe("No survey yet");
    await userEvent.click(screen.getByRole("button", { name: "It is solved" }));
    expect(getCases().find((x) => x.id === "c6")!.items[2].stuck).toBeNull();
  });
});

describe("printing", () => {
  it("marks one part, opens what is folded and puts everything back", async () => {
    let during: { note?: string; open: boolean } | undefined;
    render(<><section aria-label="Other"><p>Other</p></section><section aria-label="Report"><details><summary>Figures</summary>1</details><PrintButton about="Report 1" /></section></>);
    const part = screen.getByRole("region", { name: "Report" });
    const details = part.querySelector("details")!;
    vi.stubGlobal("print", vi.fn(() => { during = { note: part.dataset.printing, open: details.open }; }));
    await userEvent.click(within(part).getByRole("button", { name: "Print or save as PDF" }));
    expect(during).toEqual({ note: "Freaks of Nature · Report 1 · Printed 25 December 2026", open: true });
    expect(document.querySelectorAll("[data-printing]")).toHaveLength(1);
    window.dispatchEvent(new Event("afterprint"));
    expect(part.dataset.printing).toBeUndefined();
    expect(details.open).toBe(false);
  });
});
