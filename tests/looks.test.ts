import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOOKS } from "@/data/theme-script";

const css = (f: string) => readFileSync(`src/app/${f}.css`, "utf8");
const names = (text: string) => Object.fromEntries([...text.matchAll(/(--[\w-]+): ([^;]+);/g)].map((m) => [m[1], m[2]]));
const part = (text: string, start: string) => { const at = text.indexOf(`${start} {`); if (at < 0) throw new Error(`No rule for ${start}`); return names(text.slice(at, text.indexOf("}", at))); };
const base = part(css("globals"), ":root, .site, .look-sample"), dark = part(css("globals"), '[data-theme="dark"]');
const light = (hex: string) => {
  const full = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join("") : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4));
  return .2126 * r + .7152 * g + .0722 * b;
};
const PAIRS: [text: string, on: string[]][] = [
  ["--ink", ["--page", "--paper", "--wash", "--wash-strong", "--brand-tint"]], ["--ink-soft", ["--page", "--paper", "--wash", "--brand-tint"]], ["--muted", ["--page", "--paper"]], ["--menu-text", ["--menu", "--menu-hover"]], ["--menu-ink", ["--page", "--paper"]],
  ["--brand", ["--page", "--paper", "--brand-tint"]], ["--brand-ink", ["--brand-tint"]], ["--menu-on", ["--menu", "--menu-on-tint"]], ["--on-solid", ["--solid"]], ["--danger", ["--page", "--paper"]],
];

describe.each(LOOKS.flatMap((l) => (["light", "dark"] as const).map((mode) => [l.id, mode] as const)))("%s, %s", (id, mode) => {
  const own = id === "fon" ? {} : part(css("themes"), `[data-look="${id}"]${mode === "dark" ? '[data-theme="dark"]' : ':not([data-theme="dark"])'}`);
  const all: Record<string, string> = { ...base, ...(mode === "dark" ? dark : {}), ...own };
  const value = (name: string): string => { const v = all[name], to = /^var\((.+)\)$/.exec(v); return to ? value(to[1]) : v; };
  it("keeps every text readable", () => {
    const bad = PAIRS.flatMap(([text, on]) => on.flatMap((under) => {
      const [a, b] = [light(value(text)), light(value(under))].sort((x, y) => y - x), ratio = (a + .05) / (b + .05);
      return ratio < 4.5 ? [`${text} on ${under}: ${ratio.toFixed(2)}`] : [];
    }));
    const [a, b] = [1.05, light(value("--brand-solid")) + .05];
    expect([...bad, ...(a / b < 4.5 ? [`white on --brand-solid: ${(a / b).toFixed(2)}`] : [])]).toEqual([]);
  });
});
it("keeps the dark bar of Storefront readable", () => {
  const ratio = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  for (const [text, under] of [["#b8b8b8", "#1a1a1a"], ["#f1f1f1", "#303030"], ["#c9c9c9", "#303030"]]) expect(ratio(text, under)).toBeGreaterThan(4.5);
});
it("sets the same names for light and dark", () => {
  for (const { id } of LOOKS.slice(1)) expect(Object.keys(part(css("themes"), `[data-look="${id}"][data-theme="dark"]`)).sort(), id).toEqual(Object.keys(part(css("themes"), `[data-look="${id}"]:not([data-theme="dark"])`)).sort());
});
