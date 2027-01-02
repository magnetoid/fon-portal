import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { FileTextNote } from "@/components/file-hits";
import { excerpt, hrefOf } from "@/data/file-search";
import { signInAs } from "@/data/me";
import { textOf } from "@/lib/file-text";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
const dir = mkdtempSync(join(tmpdir(), "fon-text-")), OFFICE = "application/vnd.openxmlformats-officedocument.";
afterAll(() => rmSync(dir, { recursive: true }));
/** A real ZIP with pressed parts. */
function box(parts: Record<string, string | Buffer>): Buffer {
  const all: Buffer[] = [], table: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(parts)) {
    const raw = deflateRawSync(text), n = Buffer.from(name), head = Buffer.alloc(30), row = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt16LE(n.length, 26);
    row.writeUInt32LE(0x02014b50, 0); row.writeUInt16LE(8, 10); row.writeUInt32LE(raw.length, 20); row.writeUInt16LE(n.length, 28); row.writeUInt32LE(at, 42);
    all.push(head, n, raw); table.push(row, n); at += 30 + n.length + raw.length;
  }
  const end = Buffer.alloc(22), t = Buffer.concat(table);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt32LE(t.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...all, t, end]);
}
const read = (bytes: Buffer | string, type: string) => { const p = join(dir, crypto.randomUUID()); writeFileSync(p, bytes); return textOf(p, type); };
const rels = (o: Record<string, string>) => `<Relationships>${Object.entries(o).map(([id, to]) => `<Relationship Id="${id}" Type="x" Target="${to}"/>`).join("")}</Relationships>`;

it("reads Word without deleted text and field codes", async () => {
  const xml = `<w:document><w:body><w:p><w:r><w:t>Fee &amp; </w:t></w:r><w:r><w:t xml:space="preserve">travel &#8364;900</w:t></w:r></w:p><w:p><w:del><w:delText>secret</w:delText></w:del><w:instrText>HYPERLINK</w:instrText><w:r><w:t>Door</w:t><w:tab/><w:t>18:30</w:t></w:r></w:p></w:body></w:document>`;
  expect(await read(box({ "word/document.xml": xml, "word/footnotes.xml": "<w:p><w:t>Note</w:t></w:p>" }), `${OFFICE}wordprocessingml.document`)).toEqual({ passages: [{ label: "", text: "Fee & travel €900\nDoor 18:30" }, { label: "", text: "Note" }], cut: false });
});

it("reads slides and sheets in the order people see them", async () => {
  const slide = (t: string) => `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`;
  const deck = box({ "ppt/presentation.xml": `<p:sldIdLst><p:sldId id="256" r:id="rId9"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst>`, "ppt/_rels/presentation.xml.rels": rels({ rId2: "slides/slide1.xml", rId9: "/ppt/slides/slide2.xml" }), "ppt/slides/slide1.xml": slide("Second"), "ppt/slides/slide2.xml": slide("First") });
  expect((await read(deck, `${OFFICE}presentationml.presentation`)).passages).toEqual([{ label: "Slide 1", text: "First" }, { label: "Slide 2", text: "Second" }]);
  const book = box({
    "xl/workbook.xml": `<sheets><sheet name="Costs &amp; fees" sheetId="1" r:id="rId1"/><sheet name="Empty" sheetId="2" r:id="rId2"/></sheets>`, "xl/_rels/workbook.xml.rels": rels({ rId1: "worksheets/sheet1.xml", rId2: "worksheets/sheet2.xml" }),
    "xl/sharedStrings.xml": `<sst><si><t>Stage</t></si><si><r><t>Li</t></r><r><t>ght</t></r></si></sst>`,
    "xl/worksheets/sheet1.xml": `<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" s="3"><v>1200</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"/><c r="C2" t="inlineStr"><is><t>here</t></is></c></row></sheetData>`, "xl/worksheets/sheet2.xml": "<sheetData/>",
  });
  expect((await read(book, `${OFFICE}spreadsheetml.sheet`)).passages).toEqual([{ label: "Costs & fees", text: "Stage 1200\nLight here" }]);
});

it("reads OpenDocument and plain text", async () => {
  const odt = box({ "content.xml": `<office:document-content><office:body><text:tracked-changes><text:p>old</text:p></text:tracked-changes><text:h>Title</text:h><text:p>A<text:s/>b <text:span>c</text:span></text:p></office:body></office:document-content>` });
  expect((await read(odt, "application/vnd.oasis.opendocument.text")).passages).toEqual([{ label: "", text: "Title\nA b c" }]);
  const ods = box({ "content.xml": `<office:body><table:table table:name="May"><table:table-row><table:table-cell><text:p>Tent</text:p></table:table-cell></table:table-row></table:table></office:body>` });
  expect((await read(ods, "application/vnd.oasis.opendocument.spreadsheet")).passages).toEqual([{ label: "May", text: "Tent" }]);
  expect((await read("naïve\u0001;š", "text/csv; charset=utf-8")).passages[0].text).toBe("naïve ;š");
  expect((await read(Buffer.from("caf\xe9", "latin1"), "text/plain; charset=utf-8")).passages[0].text).toBe("café");
});

it("stops at broken, endless and very long files, quickly", async () => {
  const docx = `${OFFICE}wordprocessingml.document`, began = Date.now();
  await expect(read("PK not really", docx)).rejects.toThrow();
  await expect(read(box({ "other.xml": "x" }), docx)).rejects.toThrow(/no document/);
  await expect(read(box({ "word/document.xml": Buffer.alloc(40 * 1024 * 1024) }), docx)).rejects.toThrow();
  // Tags that never end must not make a pattern search again and again.
  for (const x of ["<w:t ", "<w:t", "<w:br ", "&#", "<a:"]) await read(box({ "word/document.xml": x.repeat(1_500_000) }), docx);
  const long = await read("word ".repeat(900_000), "text/plain; charset=utf-8");
  expect([long.cut, long.passages.every((p) => p.text.length <= 3000), long.passages.length > 600]).toEqual([true, true, true]);
  expect(await read("x", "image/png")).toEqual({ passages: [], cut: false });
  expect(Date.now() - began).toBeLessThan(15_000);
}, 30_000);

it("shows the place that fits, with its own accents", () => {
  const text = `${"Before that. ".repeat(12)}Dr. Conceição brings the ﬁlm and more. ${"After that. ".repeat(20)}`;
  const e = excerpt(text, "conceicao");
  expect([e.hit, e.before.startsWith("…"), e.before.endsWith("Dr. "), e.after.startsWith(" brings the"), e.after.endsWith("…")]).toEqual(["Conceição", true, true, true, true]);
  expect([excerpt("a film", "fil"), excerpt("the ﬁlm", "film").hit, excerpt("mishap hap", "hap").before, excerpt("nothing", "zz").hit]).toEqual([{ before: "a ", hit: "fil", after: "m" }, "ﬁlm", "mishap ", ""]);
  expect([hrefOf("i", "a b.pdf", "application/pdf", "Page 4"), hrefOf("i", "a.docx", "x", "")]).toEqual(["/files/i/a%20b.pdf#page=4", "/files/i/a.docx"]);
});

const FILE = "11111111-1111-4111-8111-111111111111";
beforeEach(() => signInAs({ id: FILE, name: "Ana", title: "", isAdmin: true, events: [], colleagues: [] }));
afterEach(() => { cleanup(); signInAs(null); });
it("says when a file cannot be searched, and tries again", async () => {
  const sent: unknown[] = [];
  globalThis.fetch = async (_to, init) => { sent.push(JSON.parse(String(init!.body))); return Response.json({ state: sent.length === 1 ? "failed" : "ready" }); };
  render(<FileTextNote link={`https://fon.test/files/${FILE}/a.pdf`} />);
  await screen.findByText(/could not be read/);
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  await vi.waitFor(() => expect(screen.queryByText(/could not be read/)).toBeNull());
  expect(sent).toEqual([{ file: FILE, again: false }, { file: FILE, again: true }]);
});
