import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SiteChat } from "@/components/website/chat";
import { WebsiteCms } from "@/components/website/cms";
import { JobPage, Jobs } from "@/components/website/jobs";
import { NewsPage } from "@/components/website/news";
import { About, Blog, EventPage, Events, Home } from "@/components/website/pages";
import { SiteData } from "@/components/website/site-data";
import { SiteShell } from "@/components/website/site-shell";
import { WorkspaceProvider } from "@/components/workspace";
import { forgetBusiness, syncBusiness } from "@/data/business-sync";
import { shownNow } from "@/data/growth-store";
import { resetMarketing } from "@/data/marketing-store";
import { EMPTY_MEDIA } from "@/data/media";
import { signInAs, type Me } from "@/data/me";
import { answerVisitor, toJobs, toWebsite, type PublicSite } from "@/data/public-site";
import { isBusinessInput, whyNotSaved, type BusinessInput, type SavedBusiness } from "@/data/shared-business";
import { addEvent, emptyEvent, emptyPage, publish, saveDraft, saveSeason, type Around, type Website } from "@/data/website";
import { changeWebsite, resetWebsite } from "@/data/website-store";

let path = "/website", search = "";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
const ANA = "00000000-0000-4000-8000-00000000000a", TODAY = "2026-12-30";
const me: Me = { id: ANA, name: "Ana", title: "", isAdmin: true, events: [{ id: "s2-e03", name: "Lis Be Freaks", role: "full" }, { id: "company", name: "Company", role: "full" }], colleagues: [{ id: ANA, name: "Ana" }] };
const around: Around = { media: EMPTY_MEDIA, press: { releases: [] } as unknown as Around["press"], names: { bookings: [], cases: [] }, today: TODAY };
const night = { ...emptyEvent(7), name: "Pier Night", slug: "pier-night", summary: "By the water.", start: "2027-06-01", venue: "Pier", city: "Porto", tickets: "https://tickets.example/pier" };
const site = (more: Partial<PublicSite> = {}): PublicSite => ({
  started: true, hiring: true, pages: [], events: [{ id: "eabcdef", scope: "s2-e03", n: 2, at: "2026-12-01T10:00:00.000Z", content: night }], posts: [], seasons: [{ n: 7, title: "Tides" }], recordings: [], files: [],
  jobs: [{ code: "J-ABCDEF", title: "Rigger", description: "Hang things.", requirements: "", location: "Porto", contract: "Freelance", start: null, end: null, closes: null, fee: null, per: "day", questions: ["Can you climb?"] }], hours: { from: 9, to: 17 }, ...more,
});
let db: Map<string, SavedBusiness>, puts: BusinessInput[][], stop: () => void;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const web = () => shownNow().website;
const change = (f: Parameters<typeof changeWebsite>[0]) => expect(changeWebsite(f)).toBe("");
const visit = (element: React.ReactNode, data: PublicSite | null = site(), at = "/website") => { cleanup(); path = at; return render(<WorkspaceProvider><SiteData site={data}><SiteShell>{element}</SiteShell></SiteData></WorkspaceProvider>); };

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null })); signInAs(null); resetWebsite(); resetMarketing();
  path = "/website"; search = ""; db = new Map(); puts = []; stop = () => {};
  globalThis.fetch = async (to, init) => {
    if (String(to) === "/api/me") return Response.json(me);
    if (init?.method !== "PUT") return Response.json([...db.values()].filter((x) => !("removed" in x.record)));
    const all = JSON.parse(String(init.body)) as BusinessInput[], versions: Record<string, number> = {};
    puts.push(all);
    for (const e of all) {
      const id = `${e.kind}:${e.record.id as string}`, old = db.get(id);
      expect(isBusinessInput(e), JSON.stringify(e)).toBe(true);
      expect(whyNotSaved(e.kind, old?.record ?? null, e.record, ANA)).toBe("");
      versions[id] = (old?.version ?? 0) + 1;
      db.set(id, { id, kind: e.kind, version: versions[id], record: e.record } as unknown as SavedBusiness);
    }
    return Response.json({ versions });
  };
});
afterEach(() => { cleanup(); stop(); signInAs(null); vi.useRealTimers(); });
const begin = async () => { stop(); signInAs(me); stop = syncBusiness(ANA); await tick(); };

it("shares a page from its first draft, without the sample's history and pictures", async () => {
  await begin();
  change((s, act) => saveDraft(s, "pages", "home", { ...s.pages[0].draft, title: "By the sea" }, act));
  await tick(2000);
  const home = db.get("sitepage:home")!.record as unknown as Website["pages"][number];
  expect([home.draft.title, home.draft.picture, home.releases, home.log.length, home.ownerId]).toEqual(["By the sea", null, [], 1, ANA]);
  expect([...db.keys()]).toEqual(["sitepage:home"]);
  // The other shared pages are still the samples of this browser.
  expect(web().pages.map((d) => d.id)).toEqual(["home", "about", "relive", "site"]);
});

it("needs a real season before a real event is public, and then the samples step aside", async () => {
  await begin();
  const samples = web().events.length, n = web().seasons[0].n;
  change((s, act) => addEvent(s, "s2-e03", { ...night, season: n }, ANA, act));
  const own = () => web().events.find((d) => d.draft.name === "Pier Night")!;
  expect([samples > 1, web().events.length]).toEqual([true, 1]);
  expect(changeWebsite((s, act) => publish(s, "events", own().id, "", around, act))).toBe(`Season ${n} is only a sample. Give it its title in Archive first.`);
  change((s, act) => saveSeason(s, n, "Tides", act));
  change((s, act) => publish(s, "events", own().id, "", around, act));
  await tick(2000);
  expect([...db.keys()].sort()).toEqual([`season:n-${n}`, `siteevent:${own().id}`]);
  expect(web().seasons.map((x) => x.title)).toEqual(["Tides"]);
  // Another browser gets the same page.
  forgetBusiness(); resetWebsite(); await begin(); await tick(2000);
  expect(own().releases.map((r) => [r.n, r.content.name, r.by])).toEqual([[1, "Pier Night", ANA]]);
  // Reading it back changes nothing, in whatever order the database gives the fields.
  const before = puts.length; await tick(2000); expect(puts.length).toBe(before);
});

it("offers the files of the library in the form of a shared page", async () => {
  await begin();
  path = "/website-cms"; search = "view=pages";
  render(<WorkspaceProvider><WebsiteCms /></WorkspaceProvider>);
  await act(() => tick(50));
  fireEvent.click(screen.getByRole("button", { name: /^Edit\s*Home/ }));
  const form = within([...document.querySelectorAll<HTMLElement>("dialog.modal")].at(-1)!);
  expect(form.getByRole("button", { name: "Choose a picture" })).toBeTruthy();
});

it("shows visitors the real website and nothing of the sample", () => {
  visit(<Events />);
  expect([!!screen.getByText("Pier Night"), screen.queryByText("Harbour Night"), screen.queryByText(/Sample website/)]).toEqual([true, null, null]);
  visit(<EventPage slug="pier-night" />, site(), "/website/events/pier-night");
  expect(screen.getByRole("link", { name: /Buy tickets/ }).getAttribute("href")).toBe("https://tickets.example/pier");
  visit(<EventPage slug="harbour-night" />);
  expect(screen.getByRole("heading", { name: "Page not found" })).toBeTruthy();
  // Pages without a release have no sample words, and nobody is asked for an address that gets no letter.
  visit(<Home />); expect([screen.queryByText("Come as you are."), screen.queryByLabelText(/email/i)]).toEqual([null, null]);
  visit(<About />); expect(screen.queryByText("A place to be yourself.")).toBeNull();
  visit(<Blog />); expect(screen.getByText("No articles yet.")).toBeTruthy();
  visit(<NewsPage />, site(), "/website/news"); expect(screen.getByRole("heading", { name: "No news by email yet" })).toBeTruthy();
  visit(<Home />, site({ pages: [{ id: "home", n: 1, content: { ...emptyPage(), title: "By the sea" } }] })); expect(screen.getByRole("heading", { name: "By the sea" })).toBeTruthy();
});

it("keeps the sample until something is published", () => {
  for (const data of [null, site({ started: false, hiring: false, events: [], jobs: [] })]) { visit(<Events />, data); expect([!!screen.getByText("Harbour Night"), !!screen.getByText(/Sample website/)]).toEqual([true, true]); }
});

it("sends an application to the team, and keeps the form when that fails", async () => {
  const sent: { job: string; form: Record<string, unknown> }[] = [];
  let answer = Response.json({ error: "This role does not take applications now." }, { status: 422 });
  globalThis.fetch = async (to, init) => { expect(to).toBe("/api/website/apply"); sent.push(JSON.parse(String(init!.body))); return answer; };
  visit(<Jobs />, site(), "/website/jobs");
  expect(screen.getByText("Rigger")).toBeTruthy();
  visit(<JobPage code="j-abcdef" />, site(), "/website/jobs/j-abcdef");
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type("Your name", "Lee"); type("Email", "lee@guest.test"); type("When can you work?", "June"); type("Can you climb?", "Yes");
  const press = async () => { fireEvent.click(screen.getByRole("button", { name: "Send application" })); await vi.waitFor(() => expect(screen.queryByText("Sending")).toBeNull()); await tick(); };
  await press();
  expect([screen.getByRole("alert").textContent, (screen.getByLabelText("Your name") as HTMLInputElement).value]).toEqual(["This role does not take applications now.", "Lee"]);
  answer = Response.json({ code: "A-XYZABC" });
  await press();
  expect(screen.getByText("A-XYZABC")).toBeTruthy();
  expect(sent[1]).toEqual({ job: "J-ABCDEF", form: { name: "Lee", email: "lee@guest.test", phone: "", availability: "June", experience: "", portfolio: "", answers: ["Yes"] } });
});

it("sends the CV first, and then only says which one it is", async () => {
  const calls: { to: string; init: RequestInit }[] = [], file = "11111111-2222-4333-8444-555555555555";
  globalThis.fetch = async (to, init) => {
    calls.push({ to: String(to), init: init! });
    return Response.json(String(to) === "/api/website/apply" ? { code: "A-WITHCV" } : init!.method === "PUT" ? { have: 9 } : { id: file });
  };
  visit(<JobPage code="j-abcdef" />, site(), "/website/jobs/j-abcdef");
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type("Your name", "Kim"); type("Email", "kim@guest.test"); type("When can you work?", "June"); type("Can you climb?", "Yes");
  const choose = (name: string) => fireEvent.change(screen.getByLabelText("Choose your CV"), { target: { files: [new File(["%PDF-work"], name)] } });
  choose("me.exe"); await tick();
  expect([screen.getByRole("alert").textContent, calls.length]).toEqual(["Choose a PDF, a Word file or a picture.", 0]);
  vi.useRealTimers();
  choose("Kim Vale.pdf");
  await vi.waitFor(() => expect(screen.getByText("Kim Vale.pdf")).toBeTruthy());
  const ticket = new Headers(calls[0].init.headers).get("x-fon-link")!;
  expect(ticket).toMatch(/^cv\.J-ABCDEF\.[A-Za-z0-9_-]{43}$/);
  // Somebody who comes back later finds the file still chosen.
  visit(<JobPage code="j-abcdef" />, site(), "/website/jobs/j-abcdef");
  expect(screen.getByText("Kim Vale.pdf")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Send application" }));
  await vi.waitFor(() => expect(screen.getByText("A-WITHCV")).toBeTruthy());
  const { form } = JSON.parse(String(calls.at(-1)!.init.body));
  expect([form.cv, "file" in form]).toEqual([{ id: file, key: ticket.split(".")[2] }, false]);
});

it("keeps one conversation for each event, and shows what the team answers", async () => {
  type Talk = { scope: string; people: boolean; lines: { from: string; text: string; at: string }[] };
  const talks = new Map<string, Talk>();
  globalThis.fetch = async (to, init) => {
    expect(String(to)).toBe("/api/website/questions");
    if (init?.method !== "POST") { const t = talks.get((init!.headers as Record<string, string>)["X-Talk"]); return t ? Response.json(t) : Response.json({ error: "" }, { status: 404 }); }
    const q = JSON.parse(String(init.body)) as { key: string; about: string; text: string };
    expect(q.key).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const t = { scope: "s2-e03", people: false, lines: [...(talks.get(q.key)?.lines ?? []), { from: "guest", text: q.text, at: "" }, { from: "assistant", text: `About ${q.about}`, at: "" }] };
    talks.set(q.key, t);
    return Response.json(t);
  };
  visit(<EventPage slug="pier-night" />, site(), "/website/events/pier-night");
  fireEvent.click(screen.getByRole("button", { name: "Ask us" }));
  fireEvent.change(screen.getByLabelText("Your question"), { target: { value: "Is there parking?" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await tick(50);
  expect([!!screen.getByText("Is there parking?"), !!screen.getByText("About eabcdef")]).toEqual([true, true]);
  // The team answers while the visitor waits, and the key survives a reload.
  const [key] = talks.keys();
  talks.get(key)!.lines.push({ from: "staff", text: "Yes, behind the pier.", at: "" });
  await tick(21_000);
  expect(screen.getByText("Yes, behind the pier.")).toBeTruthy();
  visit(<EventPage slug="pier-night" />, site(), "/website/events/pier-night");
  fireEvent.click(screen.getByRole("button", { name: "Ask us" })); await tick(50);
  expect(screen.getByText("Yes, behind the pier.")).toBeTruthy();
  // One that is gone is forgotten.
  talks.clear(); await tick(21_000);
  expect([screen.queryByText("Yes, behind the pier."), localStorage.getItem("fon-visitor-talks-v1")]).toEqual([null, "{}"]);
  cleanup(); render(<WorkspaceProvider><SiteData site={null}><SiteChat /></SiteData></WorkspaceProvider>);
  expect(screen.getByRole("button", { name: "Ask us" })).toBeTruthy();
});

it("answers from the page that is public, and hands over what it does not know", () => {
  const ask = (text: string, about = "eabcdef") => answerVisitor(site(), [], { key: "", about, text }, TODAY);
  expect(ask("When is it, what date?")).toMatchObject({ place: "s2-e03", page: "Pier Night, version 2", answer: { topic: "", text: expect.stringContaining("1 June 2027") } });
  expect(ask("Is the moon made of cheese?")).toMatchObject({ answer: { topic: "Question without an answer", source: null } });
  expect(ask("I was hurt", "")).toMatchObject({ place: "", answer: { topic: "Safety" } });
  expect(toWebsite(site()).events[0].live).toBe(2);
  expect(toJobs(site())[0]).toMatchObject({ state: "open", ownerId: "" });
});

it("shows visitors only the pictures that the server lets out", () => {
  const ref = { assetId: "aabcdef", pin: 2 }, picture = "/website/files/0f8fad5b-d9cb-469f-a165-708677289501/door.jpg", home = { ...emptyPage(), title: "By the sea", picture: ref, alt: "A blue door" };
  visit(<Home />, site({ pages: [{ id: "home", n: 1, content: home }], files: [{ assetId: "aabcdef", n: 2, picture, film: "" }] }));
  expect(document.body.innerHTML).toContain(picture);
  // Withdrawn, or another version: the page stays, and the picture is gone.
  for (const files of [[], [{ assetId: "aabcdef", n: 1, picture, film: "" }]]) { visit(<Home />, site({ pages: [{ id: "home", n: 1, content: home }], files })); expect([document.body.innerHTML.includes(picture), !!screen.getByRole("heading", { name: "By the sea" })]).toEqual([false, true]); }
});
