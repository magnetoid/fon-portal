// @vitest-environment node
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ PRIVATE: {}, say: () => null }));
vi.mock("@/lib/files", () => ({ folder: () => process.env.FILES_DIR ?? null, sizeOf: async () => 0, readFile: () => null }));
import { exportPage, keepLogs, sendExport } from "@/lib/personal";

let dir = "";
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "fon-")); process.env.FILES_DIR = dir; });
afterEach(async () => { await rm(dir, { recursive: true }); delete process.env.FILES_DIR; });

it("keeps each deletion beside the files, and never changes one that is there", async () => {
  const key = "22222222-2222-4222-8222-222222222222";
  await keepLogs([{ key, id: 1 } as { key: string }]); await keepLogs([{ key, id: 2 } as { key: string }, { key: "../../etc/x" }]);
  expect(await readdir(join(dir, "erasures"))).toEqual([`${key}.json`]);
  expect(JSON.parse(await readFile(join(dir, "erasures", `${key}.json`), "utf8"))).toEqual({ key, id: 1 });
});
it("writes a page that a person can read, and no code from a record runs in it", async () => {
  const all = { hidden: 2, rows: [{ place: "business", id: "booking:b", kind: "booking", title: "<script>x</script>", at: "2026-12-01T10:00:00Z", size: null, body: { loadIn: "10:00", notes: [{ text: "<img src=x onerror=y>" }], empty: "" } }] };
  const page = exportPage(all, "2027-01-02");
  expect(page).toContain("Load In"); expect(page).toContain("2 private messages between colleagues are not included");
  expect(page).not.toContain("<script>x"); expect(page).not.toContain("<img src=x");
  const r = await sendExport({ ...all, rows: [...all.rows, { place: "file", id: "1", kind: "file", title: "a/b.pdf", at: null, size: 9, body: "a/b.pdf" }] }, "2027-01-02"), zip = Buffer.from(await r.arrayBuffer());
  expect(zip.length).toBe(Number(r.headers.get("content-length")));
  for (const name of ["Personal data.html", "Personal data.json", "files/1 a-b.pdf.txt"]) expect(zip.includes(name)).toBe(true);
});
