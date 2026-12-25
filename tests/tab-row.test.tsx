import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TabRow } from "@/components/tab-row";

const row = (current: string) => (
  <TabRow label="Area">{["a", "b", "c"].map((x) => <a key={x} href={`/${x}`} aria-current={x === current ? "page" : undefined}>{x}</a>)}</TabRow>
);

describe("the row of tabs on a phone", () => {
  afterEach(() => vi.restoreAllMocks());

  it("brings the current tab into the middle, and leaves the row alone until it changes", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) { return this.textContent === "c" ? 500 : 200; });
    const { getByRole, rerender } = render(row("c"));
    const nav = getByRole("navigation", { name: "Area" });
    expect(nav.scrollLeft).toBe(400);
    nav.scrollLeft = 20;
    rerender(row("c"));
    expect(nav.scrollLeft).toBe(20);
    rerender(row("b"));
    expect(nav.scrollLeft).toBe(100);
  });
});
