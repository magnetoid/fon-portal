import { expect, it } from "vitest";
import { blocked, failed, passed } from "@/lib/attempts";
import { pageAfter, settings } from "@/lib/supabase";

it("goes only to a page of the portal after signing in", () => {
  expect(pageAfter("/budget?episode=lisbon")).toBe("/budget?episode=lisbon");
  for (const bad of ["//evil.example", "/.//evil.example", "/a/..//evil.example", "/\\evil.example", "/\t/evil.example", "https://evil.example", "javascript:alert(1)", "/login?next=/x", null, undefined]) expect(pageAfter(bad), String(bad)).toBe("/");
});

it("blocks after ten wrong tries, for 15 minutes, and forgets them after a right one", () => {
  for (let i = 0; i < 9; i++) failed("a", 0);
  expect(blocked("a", 10, 1)).toBe(false);
  failed("a", 0);
  expect([blocked("a", 10, 1), blocked("b", 10, 1), blocked("a", 10, 16 * 60_000)]).toEqual([true, false, false]);
  passed("a");
  expect(blocked("a", 10, 1)).toBe(false);
});

it("refuses half a setup instead of opening the portal", () => {
  expect(settings()).toBeNull();
  process.env.SUPABASE_URL = "http://x";
  expect(() => settings()).toThrow(/both/);
  delete process.env.SUPABASE_URL;
});
