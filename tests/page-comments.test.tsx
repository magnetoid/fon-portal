import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatScreen } from "@/components/shared/chat";
import { PagesScreen } from "@/components/shared/pages";
import { WorkspaceProvider } from "@/components/workspace";
import { addPageComment, commentsFor, moveBlock, resolvePageComment, SAMPLE_SHARED as S, threadsOf, type PageComment } from "@/data/shared";
import { resetShared } from "@/data/shared-store";

let search = "page=p-handover";
vi.mock("next/navigation", () => ({ usePathname: () => "/pages", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => { search = "page=p-handover"; localStorage.clear(); resetShared(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const show = (element: React.ReactNode) => { cleanup(); return render(<WorkspaceProvider>{element}</WorkspaceProvider>); };
const comments = () => within(screen.getByRole("region", { name: "Comments" }));
const page = S.pages[0];
const at = "2026-12-25T12:00:00.000Z";
const ok = (r: PageComment[] | string) => { if (typeof r === "string") throw new Error(r); return r; };
const add = (all: PageComment[], blockId: string | null, id: string, by = "creative-lead", parentId: string | null = null, text = "Hm") => ok(addPageComment(all, page, { blockId, parentId, text }, id, by, at));

describe("rules", () => {
  it("keeps a comment on its part after a move, and in the order of the page", () => {
    const all = add(add(add([], "b2", "x"), "b5", "y"), null, "z");
    expect(threadsOf(all, page).map((t) => t.root.id)).toEqual(["z", "x", "y"]);
    const moved = { ...page, blocks: moveBlock(moveBlock(moveBlock(moveBlock(page.blocks, "b2", 1), "b2", 1), "b2", 1), "b2", 1) };
    expect(threadsOf(all, moved).map((t) => [t.root.id, t.about])).toEqual([["z", "The whole page"], ["y", "Stage times: Production lead"], ["x", "Walk the site with the venue"]]);
  });
  it("keeps the words of a deleted part", () => {
    const [t] = threadsOf(add([], "b2", "x"), { ...page, blocks: page.blocks.filter((b) => b.id !== "b2") });
    expect(t).toMatchObject({ gone: true, about: "Walk the site with the venue" });
  });
  it("opens a resolved thread again when somebody answers", () => {
    const done = resolvePageComment(add([], "b2", "x"), "x", true, "creative-lead", at);
    expect(done[0].resolved).not.toBeNull();
    expect(add(done, null, "r", "people-lead", "x")[0].resolved).toBeNull();
  });
  it("refuses an empty text, a deleted part and a missing thread", () => {
    for (const input of [{ blockId: null, parentId: null, text: " " }, { blockId: "gone", parentId: null, text: "a" }, { blockId: null, parentId: "gone", text: "a" }]) expect(typeof addPageComment([], page, input, "n", "creative-lead", at)).toBe("string");
  });
  it("tells a person about their name and about answers, not about their own words", () => {
    const all = add(add(add([], "b2", "x"), null, "r", "people-lead", "x"), "b3", "other", "people-lead");
    expect(commentsFor(all, "creative-lead").map((c) => c.id)).toEqual(["r"]);
    expect(commentsFor(S.comments!, "creative-lead").map((c) => c.id)).toEqual(["pc1"]);
  });
});

it("comments on a line, answers and resolves", async () => {
  show(<PagesScreen />);
  const line = document.querySelector<HTMLElement>('[data-block="b5"]')!;
  await userEvent.click(within(line).getByRole("button", { name: "Comment" }));
  const box = comments().getByLabelText("Comment on this part");
  expect(document.activeElement).toBe(box);
  fireEvent.change(box, { target: { value: "Is this still right?" } });
  await userEvent.click(comments().getByRole("button", { name: "Post comment" }));
  expect(within(line).getByRole("button", { name: "Comment, 1 open" })).toBeTruthy();
  const thread = within(comments().getByRole("article", { name: "About Stage times: Production lead" }));
  await userEvent.click(thread.getByRole("button", { name: "Reply" }));
  fireEvent.change(thread.getByLabelText("Write a reply"), { target: { value: "Yes" } });
  await userEvent.click(thread.getByRole("button", { name: "Reply" }));
  expect(thread.getByText("Yes")).toBeTruthy();
  await userEvent.click(thread.getByRole("button", { name: "Resolve" }));
  expect(comments().getByText("Resolved (1)")).toBeTruthy();
  expect(within(line).getByRole("button", { name: "Comment" })).toBeTruthy();
});

it("removes the comments with the page", async () => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
  show(<PagesScreen />);
  await userEvent.click(screen.getByRole("button", { name: "Delete page" }));
  expect(JSON.parse(localStorage.getItem("fon-shared-v1")!).comments.map((c: PageComment) => c.pageId)).toEqual(["p-guide"]);
});

it("opens what a browser saved before comments existed", () => {
  const { comments: _none, ...old } = S;
  localStorage.setItem("fon-shared-v1", JSON.stringify({ ...old, pages: [{ ...page, title: "My own page" }] }));
  show(<PagesScreen />);
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key: "fon-shared-v1" })); });
  expect(screen.getByRole("heading", { level: 1, name: "My own page" })).toBeTruthy();
  expect(comments().getByText(/Nothing open/)).toBeTruthy();
});

it("lists a comment that names me in Activity", () => {
  search = "tab=activity";
  show(<ChatScreen />);
  expect(screen.getByRole("link", { name: "Show day handover" }).getAttribute("href")).toContain("comment-pc1");
});
