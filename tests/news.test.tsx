import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Frame } from "@/components/frame";
import { SiteShell } from "@/components/website/site-shell";
import { CookiesPage } from "@/components/website/cookies";
import { NewsPage } from "@/components/website/news";
import { EventPage, Home } from "@/components/website/pages";
import { WorkspaceProvider } from "@/components/workspace";
import { EMPTY_AUDIENCE, peopleOf, wants } from "@/data/audience";
import { resetCommercial } from "@/data/commercial-store";
import { mayReceive, SAMPLE_CONSENT as K, saveWording, type Consent } from "@/data/consent";
import { allows, choose, DAYS, LIST, mustAsk } from "@/data/cookies";
import { resetCookies } from "@/data/cookies-store";
import { askForNews, choiceOf, confirmNews, contactByKey, openPage, saveChoice, stopNews, waiting } from "@/data/news";

const day = (n: number) => ({ by: "party", at: new Date(Date.UTC(2026, 11, n, 10)).toISOString() });
const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const form = { email: " New.Fan@example.com ", market: "Lisbon", scope: "s2-e03", agreed: true };
const asked = ok(askForNews(K, form, "Website, home page", "key1", day(20)));
const joined = ok(confirmNews(asked, "key1", day(21)));
const fan = (s: Consent) => s.contacts.find((c) => c.email === "new.fan@example.com")!;

describe("cookies", () => {
  const now = Date.parse("2026-12-25T12:00:00Z");
  it("reads no answer as no", () => {
    expect([mustAsk(null, now), allows(null, "stats", now), allows(null, "ads", now)]).toEqual([true, false, false]);
  });
  it("keeps each answer apart, and asks again when it is old or the list changed", () => {
    const c = choose({ stats: true, ads: false }, now);
    expect([allows(c, "stats", now), allows(c, "ads", now), mustAsk(c, now)]).toEqual([true, false, false]);
    expect(allows(c, "stats", now + (DAYS + 1) * 86_400_000)).toBe(false);
    expect(allows({ ...c, list: LIST + 1 }, "stats", now)).toBe(false);
  });
});

describe("news", () => {
  it("does not make a contact before the confirmation", () => {
    expect(fan(asked)).toBeUndefined();
    expect(waiting(asked, day(21).at)).toHaveLength(1);
    expect(mayReceive(fan(joined), "email")).toBe(true);
    expect(fan(joined)).toMatchObject({ market: "Lisbon", key: "key1", interests: [{ scope: "s2-e03", source: "Website, home page, confirmed by email" }] });
    expect(waiting(joined, day(21).at)).toHaveLength(0);
  });
  it("needs a full address and the tick", () => {
    expect(askForNews(K, { ...form, email: "fan" }, "x", "k", day(20))).toMatch(/full email/);
    expect(askForNews(K, { ...form, agreed: false }, "x", "k", day(20))).toMatch(/Tick the box/);
  });
  it("ends a link after a week, and forgets the address", () => {
    expect(confirmNews(asked, "key1", day(28))).toMatch(/too old/);
    expect(confirmNews(asked, "other", day(21))).toMatch(/too old/);
    expect(ok(askForNews(asked, { ...form, email: "b@example.com" }, "x", "key2", day(29))).asks).toHaveLength(1);
  });
  it("cannot bring back a permission with an old link", () => {
    const left = ok(stopNews(joined, fan(joined).id, day(22)));
    expect(confirmNews(left, "key1", day(23))).toMatch(/already confirmed/);
    expect(mayReceive(fan(left), "email")).toBe(false);
  });
  it("keeps the sentence the person saw", () => {
    const changed = ok(saveWording(asked, "email", "A new sentence.", day(20)));
    expect(fan(ok(confirmNews(changed, "key1", day(21)))).records[0].wording).toBe(1);
  });
  it("adds to a known contact and keeps their first key", () => {
    const open = ok(openPage(K, "MIRA.FAN@example.com", "own"));
    const again = ok(confirmNews(ok(askForNews(open, { ...form, email: "mira.fan@example.com", scope: "company" }, "x", "key3", day(20))), "key3", day(20)));
    expect(again.contacts).toHaveLength(2);
    expect([contactByKey(again, "own")?.id, contactByKey(again, "key3")?.id, contactByKey(again, "")]).toEqual(["k1", "k1", undefined]);
  });
  it("changes channels and events, and keeps every older record", () => {
    const id = fan(joined).id;
    const base = choiceOf(fan(joined));
    expect(saveChoice(joined, id, base, day(22))).toBe("Nothing changed.");
    expect(saveChoice(joined, id, { ...base, channels: ["email", "sms"] }, day(22))).toMatch(/phone number/);
    expect(saveChoice(joined, id, { ...base, scopes: [] }, day(22))).toMatch(/what the news/);
    const s = ok(saveChoice(joined, id, { phone: "+351910000009", channels: ["sms"], scopes: ["company"] }, day(22)));
    expect([mayReceive(fan(s), "email"), mayReceive(fan(s), "sms"), fan(s).records.length]).toEqual([false, true, 3]);
    // The same tick for another number is a new permission.
    const moved = ok(saveChoice(s, id, { ...choiceOf(fan(s)), phone: "+351910000008" }, day(23)));
    expect(fan(moved).records.at(-1)).toMatchObject({ channel: "sms", granted: true });
    expect(moved.contacts[0]).toBe(K.contacts[0]);
  });
  it("stops every kind of news but leaves the photo permission", () => {
    const s = ok(stopNews(K, "k2", day(22)));
    expect([mayReceive(s.contacts[1], "email"), mayReceive(s.contacts[1], "photo")]).toEqual([false, true]);
    expect(stopNews(s, "k2", day(22))).toMatch(/already/);
  });
  it("counts someone who wants all news in every event", () => {
    const all = ok(confirmNews(ok(askForNews(K, { ...form, scope: "company" }, "x", "key4", day(20))), "key4", day(20)));
    const p = peopleOf(EMPTY_AUDIENCE, all, []).find((x) => x.contacts[0].email === "new.fan@example.com")!;
    expect([wants(p, "s2-demo"), wants(p, "s2-e03"), p.market]).toEqual([true, true, "Lisbon"]);
  });
});

let path = "/website";
let search = "";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
/** As app/website/layout.tsx: only the website has this frame. */
const Shell = ({ children }: { children: React.ReactNode }) => (path.startsWith("/website") && path !== "/website-cms" ? <SiteShell>{children}</SiteShell> : children);
beforeEach(() => { path = "/website"; search = ""; vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00Z") }); localStorage.clear(); resetCommercial(); resetCookies(); });
afterEach(() => { cleanup(); vi.useRealTimers(); window.history.replaceState(null, "", "/"); });
const show = (el: React.ReactNode) => { cleanup(); return render(<WorkspaceProvider><Frame><Shell>{el}</Shell></Frame></WorkspaceProvider>); };
const region = (name: string) => within(screen.getByRole("region", { name }));
const consent = () => JSON.parse(localStorage.getItem("fon-consent-v1")!) as Consent;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

it("asks about cookies once, and lets the visitor change the answer", () => {
  expect(renderToString(<WorkspaceProvider><Frame><Shell><Home /></Shell></Frame></WorkspaceProvider>)).not.toContain("May we count");
  show(<Home />);
  fireEvent.click(region("Cookies").getByRole("button", { name: "Only necessary" }));
  expect(screen.queryByRole("region", { name: "Cookies" })).toBeNull();
  expect(JSON.parse(localStorage.getItem("fon-cookies-v1")!)).toMatchObject({ stats: false, ads: false });
  resetCookies();
  path = "/website/cookies";
  show(<CookiesPage />);
  expect(screen.queryByRole("region", { name: "Cookies" })).toBeNull();
  fireEvent.click(screen.getByLabelText(/^Statistics/));
  press("Save my choice");
  expect(JSON.parse(localStorage.getItem("fon-cookies-v1")!)).toMatchObject({ stats: true, ads: false });
  expect((screen.getByLabelText(/^Statistics/) as HTMLInputElement).checked).toBe(true);
});

it("goes from the form of an event to the confirmation and to stopping", () => {
  path = "/website/events/lis-be-freaks";
  window.history.replaceState(null, "", "/website/events/lis-be-freaks?fon=p1");
  show(<EventPage slug="lis-be-freaks" />);
  const news = () => region("Get our news");
  fireEvent.change(news().getByLabelText("Email"), { target: { value: "fan@example.com" } });
  fireEvent.click(news().getByRole("button", { name: "Sign me up" }));
  expect(news().getByRole("alert").textContent).toMatch(/Tick the box/);
  fireEvent.click(news().getByRole("checkbox"));
  fireEvent.click(news().getByRole("button", { name: "Sign me up" }));
  expect(news().getByRole("status").textContent).toMatch(/Check your email/);
  expect(consent().asks![0].source).toMatch(/^Website, Lis Be Freaks page, came from .+\(p1\)$/);
  search = news().getByRole("link", { name: "Confirm that you want our news" }).getAttribute("href")!.split("?")[1];
  path = "/website/news";
  show(<NewsPage />);
  expect(consent().contacts).toHaveLength(2);
  press("Yes, send me news");
  expect(screen.getByText("You get our news.")).toBeTruthy();
  press("Stop all news");
  expect(screen.getByText("You get no news from us.")).toBeTruthy();
  expect((screen.getByLabelText(/^Email/) as HTMLInputElement).checked).toBe(false);
  expect(consent().contacts.at(-1)!.records.map((r) => r.granted)).toEqual([true, false]);
});

it("says the same to a known and an unknown address", () => {
  path = "/website/news";
  const say = (email: string) => {
    show(<NewsPage />);
    const box = region("Change what you get");
    fireEvent.change(box.getByLabelText("Your email"), { target: { value: email } });
    fireEvent.click(box.getByRole("button", { name: "Send me the link" }));
    const all = box.getByRole("status");
    return [[...all.children].filter((x) => !x.classList.contains("site-letter")).map((x) => x.textContent).join(), within(all).queryByRole("link")] as const;
  };
  const [known, link] = say("mira.fan@example.com");
  const [unknown, none] = say("nobody@example.com");
  expect(known).toBe(unknown);
  expect([!!link, !!none]).toEqual([true, false]);
});

it("does not open anything with a wrong key", () => {
  path = "/website/news"; search = "me=guess";
  show(<NewsPage />);
  expect(screen.getByRole("alert").textContent).toMatch(/does not work any more/);
  expect(region("Get our news")).toBeTruthy();
});
