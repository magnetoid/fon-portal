import { crc32 } from "node:zlib";
import { expect, it } from "vitest";
import { contentsCsv, kindOfFile, planOf, planProblem, sizeText, type Info, type PackItem } from "@/data/package";
import { zip, zipSize, type Entry } from "@/lib/zip";

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", C = "33333333-3333-4333-8333-333333333333", D = "44444444-4444-4444-8444-444444444444";
const at = (id: string, name: string) => `https://fon.test/files/${id}/${name}`, info = (name: string, size = 5, here = size): Info => ({ name, type: "image/png", size, here });
const item = (name: string, link: string, more: Partial<PackItem> = {}): PackItem => ({ name, n: 1, filename: "x.png", link, kind: "image", ...more });
const entry = (path: string, text: string): Entry => ({ path, size: Buffer.byteLength(text), open: async function* () { yield Buffer.from(text); } });
const all = async (list: Entry[]) => { const parts: Uint8Array[] = []; for await (const x of zip(list, new Date("2027-01-01T10:20:30Z"))) parts.push(x); return Buffer.concat(parts); };

it("says for every file whether it is in the package, and never takes a small picture instead", () => {
  const infos = new Map([[A, info("door.png")], [B, info("Door.png")], [C, info("lost.png", 9, 0)]]);
  const plan = planOf([item("Door", at(A, "door.png")), item("Other door", at(B, "Door.png"), { note: "Draft" }), item("Lost", at(C, "lost.png")), item("Far", "https://drive.test/x"), item("Closed", at(A, "door.png"), { why: "It was withdrawn." }), item("Secret", at(D, "x.png"))], infos, []);
  expect(plan.files.map((f) => [f.name, f.path, f.size, f.note])).toEqual([["Door", "Files/door.png", 5, ""], ["Other door", "Files/Door (2).png", 5, "Draft"]]);
  expect(plan.left.map((f) => [f.name, f.why])).toEqual([["Lost", "The original is missing. Tell an administrator."], ["Far", "It is somewhere else: https://drive.test/x"], ["Closed", "It was withdrawn."], ["Secret", "It is not in the portal, or you do not have access to it."]]);
  expect([plan.bytes, planProblem(plan)]).toEqual([10, ""]);
  const text = contentsCsv(plan);
  expect(["door.png", "Lost", "It was withdrawn."].every((x) => text.includes(x))).toBe(true);
});
it("takes only the chosen kinds, and stops at two gigabytes", () => {
  const infos = new Map([[A, info("a.png", 1.5e9)], [B, info("b.mp4", 1.5e9)]]), items = [item("A", at(A, "a.png")), item("B", at(B, "b.mp4"), { kind: "video" })];
  expect(planProblem(planOf(items, infos, []))).toMatch(/more than 2 GB/);
  expect(planOf(items, infos, ["video"]).files.map((f) => f.name)).toEqual(["B"]);
  expect([kindOfFile({ filename: "a.PSD", link: "" }), kindOfFile({ filename: "", link: "https://x.test/a.mp4?x=1" }), sizeText(999), sizeText(2_400_000)]).toEqual(["design", "video", "999 bytes", "2.4 MB"]);
});
it("keeps names safe for every computer", () => {
  const path = planOf([item("A", at(A, "x"))], new Map([[A, info("../../etc: a|b?.png")]]), []).files[0].path;
  expect(path).toMatch(/^Files\/[^\\/:*?"<>|]+\.png$/);
  expect(path).not.toMatch(/Files\/\./);
});
it("writes a ZIP whose length, check numbers and names are right", async () => {
  const list = [entry("Guide.html", "<h1>Hi</h1>"), entry("Files/Praça.txt", "água"), entry("Files/empty.txt", "")], made = await all(list);
  expect(made.length).toBe(zipSize(list));
  const end = made.length - 22, count = made.readUInt16LE(end + 10), read: [string, string][] = [];
  let p = made.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    expect(made.readUInt32LE(p)).toBe(0x02014b50);
    const size = made.readUInt32LE(p + 24), long = made.readUInt16LE(p + 28), from = made.readUInt32LE(p + 42), name = made.toString("utf8", p + 46, p + 46 + long);
    expect([made.readUInt32LE(from), made.toString("utf8", from + 30, from + 30 + long)]).toEqual([0x04034b50, name]);
    const body = made.subarray(from + 30 + long, from + 30 + long + size);
    expect([made.readUInt32LE(p + 16), made.readUInt32LE(from + 14)]).toEqual([crc32(body), crc32(body)]);
    read.push([name, body.toString("utf8")]); p += 46 + long;
  }
  expect([read, p]).toEqual([[["Guide.html", "<h1>Hi</h1>"], ["Files/Praça.txt", "água"], ["Files/empty.txt", ""]], end]);
});
it("never finishes a package when a file changed on the way", async () => {
  await expect(all([{ ...entry("a.txt", "hello"), size: 9 }])).rejects.toThrow(/changed/);
  await expect(all([{ ...entry("a.txt", "hello"), size: 2 }])).rejects.toThrow(/changed/);
});
